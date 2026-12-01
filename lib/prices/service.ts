import { sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { chunk, premium } from '@/lib/core';
import { QUOTES_CHANNEL } from '@/lib/events';
import { referencePriceHistory, referencePrices, tokenPriceHistory, tokenQuotes, type Db } from '@/lib/db';
import { listActiveTokens, type ActiveToken } from '@/lib/registry';
import { onchainQuotes, type OnchainQuote } from './onchain.ts';
import { defaultReferenceProvider, type ReferenceProvider, type ReferenceQuote } from './reference.ts';

export interface UnderlyingSnapshot {
  symbol: string;
  reference: ReferenceQuote | null;
  wrappers: {
    tokenId: number;
    issuer: string;
    chain: string;
    symbol: string;
    pricePerShare: number | null;
    premium: number | null;
    liquidityUsd: number | null;
    multiplier: number | null;
    quotedAt: string;
  }[];
  updatedAt: string;
}

export const REDIS_KEYS = {
  snapshot: (symbol: string) => `bb:snap:${symbol}`,
  channel: QUOTES_CHANNEL,
};

const TOKEN_LIST_TTL_MS = 5 * 60_000;
const HISTORY_EVERY_MS = 5 * 60_000;

/**
 * Keeps on-chain quotes and reference prices fresh.
 * - hot tick: only tokens that had liquidity last time (fast, every ~30s)
 * - full tick: every active token (discovers newly-liquid tokens)
 */
export class PriceService {
  private tokens: ActiveToken[] = [];
  private tokensLoadedAt = 0;
  private lastQuotes = new Map<number, OnchainQuote & { quotedAt: Date }>();
  private lastReference = new Map<string, ReferenceQuote>();
  private lastHistoryAt = 0;

  constructor(
    private db: Db,
    private redis: Redis | null = null,
    private reference: ReferenceProvider = defaultReferenceProvider(),
  ) {}

  async init() {
    const rows = await this.db.select().from(tokenQuotes);
    for (const r of rows) {
      this.lastQuotes.set(r.tokenId, { ...r, volume24hUsd: r.volume24hUsd, quotedAt: r.quotedAt });
    }
  }

  private async activeTokens(): Promise<ActiveToken[]> {
    if (Date.now() - this.tokensLoadedAt > TOKEN_LIST_TTL_MS) {
      this.tokens = await listActiveTokens(this.db);
      this.tokensLoadedAt = Date.now();
    }
    return this.tokens;
  }

  async tick({ full = false } = {}) {
    const all = await this.activeTokens();
    const targets = full ? all : all.filter((t) => (this.lastQuotes.get(t.id)?.liquidityUsd ?? 0) > 0);
    const symbols = [...new Set(targets.map((t) => t.underlying))];

    const [quotes, refs] = await Promise.all([onchainQuotes(targets), this.reference.quotes(symbols).catch(() => [])]);
    const now = new Date();
    for (const q of quotes) this.lastQuotes.set(q.tokenId, { ...q, quotedAt: now });
    for (const r of refs) this.lastReference.set(r.symbol, r);

    await this.persist(quotes, refs, now);
    await this.publish(symbols, all);
    return { tokens: targets.length, quotes: quotes.length, references: refs.length };
  }

  private async persist(quotes: OnchainQuote[], refs: ReferenceQuote[], now: Date) {
    const writeHistory = now.getTime() - this.lastHistoryAt >= HISTORY_EVERY_MS;
    await this.db.transaction(async (tx) => {
      for (const batch of chunk(quotes, 500)) {
        await tx
          .insert(tokenQuotes)
          .values(batch.map((q) => ({ ...q, quotedAt: now })))
          .onConflictDoUpdate({
            target: tokenQuotes.tokenId,
            set: {
              pricePerToken: sql`excluded.price_per_token`,
              pricePerShare: sql`excluded.price_per_share`,
              multiplier: sql`excluded.multiplier`,
              liquidityUsd: sql`excluded.liquidity_usd`,
              volume24hUsd: sql`excluded.volume_24h_usd`,
              source: sql`excluded.source`,
              quotedAt: sql`excluded.quoted_at`,
            },
          });
      }
      for (const batch of chunk(refs, 500)) {
        await tx
          .insert(referencePrices)
          .values(batch.map((r) => ({ ...r, quotedAt: now })))
          .onConflictDoUpdate({
            target: referencePrices.symbol,
            set: {
              price: sql`excluded.price`,
              regularPrice: sql`excluded.regular_price`,
              previousClose: sql`excluded.previous_close`,
              marketState: sql`excluded.market_state`,
              marketTime: sql`excluded.market_time`,
              source: sql`excluded.source`,
              quotedAt: sql`excluded.quoted_at`,
            },
          });
      }
      if (writeHistory) {
        const hist = quotes.filter((q) => q.pricePerShare != null);
        for (const batch of chunk(hist, 1000)) {
          await tx.insert(tokenPriceHistory).values(batch.map((q) => ({ tokenId: q.tokenId, pricePerShare: q.pricePerShare!, liquidityUsd: q.liquidityUsd, ts: now })));
        }
        for (const batch of chunk(refs, 1000)) {
          await tx.insert(referencePriceHistory).values(batch.map((r) => ({ symbol: r.symbol, price: r.price, ts: now })));
        }
      }
    });
    if (writeHistory) this.lastHistoryAt = now.getTime();
  }

  snapshot(symbol: string, all: ActiveToken[]): UnderlyingSnapshot {
    const ref = this.lastReference.get(symbol) ?? null;
    const wrappers = all
      .filter((t) => t.underlying === symbol)
      .flatMap((t) => {
        const q = this.lastQuotes.get(t.id);
        if (!q) return [];
        return [
          {
            tokenId: t.id,
            issuer: t.issuer,
            chain: t.chain,
            symbol: t.symbol,
            pricePerShare: q.pricePerShare,
            premium: q.pricePerShare != null && ref ? premium(q.pricePerShare, ref.price) : null,
            liquidityUsd: q.liquidityUsd,
            multiplier: q.multiplier,
            quotedAt: q.quotedAt.toISOString(),
          },
        ];
      })
      .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0));
    return { symbol, reference: ref, wrappers, updatedAt: new Date().toISOString() };
  }

  private async publish(symbols: string[], all: ActiveToken[]) {
    if (!this.redis) return;
    const pipe = this.redis.pipeline();
    for (const s of symbols) pipe.set(REDIS_KEYS.snapshot(s), JSON.stringify(this.snapshot(s, all)), 'EX', 3600);
    pipe.publish(REDIS_KEYS.channel, JSON.stringify({ symbols, at: Date.now() }));
    await pipe.exec();
  }
}
