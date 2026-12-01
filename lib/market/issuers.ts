import { and, desc, eq, max, sql } from 'drizzle-orm';
import { CHAINS, chunk, dexscreenerLimit, fetchJson, ISSUER_KEYS, ISSUERS, throttled, type ChainKey, type Issuer, type IssuerKey } from '@/lib/core';
import { tokenPools, tokens, underlyings, type Db } from '@/lib/db';

/** Pools refresh once a day: liquidity and venues move slowly, and a full pass is ~500 DexScreener calls. */
export const POOLS_MAX_AGE_MS = 24 * 3600_000;

interface DexPair {
  pairAddress: string;
  dexId: string;
  baseToken: { address: string; symbol: string };
  quoteToken: { address: string; symbol: string };
  liquidity?: { usd?: number };
  volume?: { h24?: number };
}

const DEX_NAMES: Record<string, string> = {
  uniswap: 'Uniswap',
  pancakeswap: 'PancakeSwap',
  aerodrome: 'Aerodrome',
  aero: 'Aerodrome Slipstream',
  raydium: 'Raydium',
  orca: 'Orca',
  meteora: 'Meteora',
  pumpswap: 'PumpSwap',
  balancer: 'Balancer',
  curve: 'Curve',
  sushiswap: 'SushiSwap',
  fluid: 'Fluid',
  camelot: 'Camelot',
  velodrome: 'Velodrome',
  thena: 'Thena',
  hyperswap: 'HyperSwap',
  ramses: 'Ramses',
  merchantmoe: 'Merchant Moe',
  metric: 'Metric',
};

/** Display name for a DexScreener dex id. Pools DexScreener can't name come through as a contract address. */
export function dexName(id: string): string {
  return DEX_NAMES[id] ?? (id.startsWith('0x') ? 'Unlabeled pool' : id);
}

/** When the pools were last refreshed, or null if never. */
export async function poolsUpdatedAt(db: Db): Promise<Date | null> {
  const [r] = await db.select({ at: max(tokenPools.updatedAt) }).from(tokenPools);
  return r?.at ?? null;
}

/** Re-reads every active token's DEX pools from DexScreener and replaces the table. */
export async function refreshPools(db: Db, log: (m: string) => void = () => {}): Promise<{ tokens: number; pools: number }> {
  const all = await db.select({ id: tokens.id, chain: tokens.chain, address: tokens.address }).from(tokens).where(eq(tokens.active, true));
  const byChain = new Map<ChainKey, typeof all>();
  for (const t of all) byChain.set(t.chain as ChainKey, [...(byChain.get(t.chain as ChainKey) ?? []), t]);

  const now = new Date();
  const rows: (typeof tokenPools.$inferInsert)[] = [];
  for (const [chain, list] of byChain) {
    const slug = CHAINS[chain].dexscreener;
    // Solana addresses are case-sensitive; EVM ones aren't.
    const norm = (a: string) => (CHAINS[chain].kind === 'solana' ? a : a.toLowerCase());
    const idByAddr = new Map(list.map((t) => [norm(t.address), t.id]));
    // Low concurrency so the worker's price ticks, which share the DexScreener limiter, keep getting turns.
    await throttled(
      chunk(list, 30),
      async (batch) => {
        let pairs: DexPair[];
        try {
          pairs = await dexscreenerLimit(() => fetchJson<DexPair[]>(`https://api.dexscreener.com/tokens/v1/${slug}/${batch.map((t) => t.address).join(',')}`));
        } catch {
          return;
        }
        for (const p of pairs) {
          // A pool can pair two stock tokens: it counts for both.
          for (const [side, other] of [
            [p.baseToken, p.quoteToken],
            [p.quoteToken, p.baseToken],
          ] as const) {
            const tokenId = idByAddr.get(norm(side.address));
            if (tokenId == null) continue;
            rows.push({ tokenId, pairAddress: p.pairAddress, dex: p.dexId, quoteSymbol: other.symbol, liquidityUsd: p.liquidity?.usd ?? null, volume24hUsd: p.volume?.h24 ?? null, updatedAt: now });
          }
        }
      },
      { concurrency: 2 },
    );
    log(`${chain}: ${list.length} tokens`);
  }

  await db.transaction(async (tx) => {
    await tx.delete(tokenPools);
    for (const batch of chunk(rows, 1000)) await tx.insert(tokenPools).values(batch).onConflictDoNothing();
  });
  return { tokens: all.length, pools: rows.length };
}

export interface IssuerOverview {
  key: IssuerKey;
  info: Issuer;
  stocks: number;
  deployments: number;
  chains: { chain: ChainKey; tokens: number; liquidityUsd: number }[];
  liquidityUsd: number;
  volume24hUsd: number;
  /** Tokens with at least $10K of pool liquidity. */
  liquidTokens: number;
  pooledTokens: number;
  topStocks: { symbol: string; liquidityUsd: number }[];
  venues: { dex: string; chain: ChainKey; liquidityUsd: number }[];
  pairedWith: { symbol: string; liquidityUsd: number }[];
}

/** Every issuer with its standardized facts and live registry/pool numbers, biggest first (issuers with no tokens last). */
export async function issuerOverview(db: Db): Promise<IssuerOverview[]> {
  const perToken = await db
    .select({
      issuer: tokens.issuer,
      chain: tokens.chain,
      underlying: tokens.underlying,
      liquidity: sql<number>`coalesce(sum(${tokenPools.liquidityUsd}), 0)`.mapWith(Number),
      volume: sql<number>`coalesce(sum(${tokenPools.volume24hUsd}), 0)`.mapWith(Number),
    })
    .from(tokens)
    .leftJoin(tokenPools, eq(tokenPools.tokenId, tokens.id))
    .where(eq(tokens.active, true))
    .groupBy(tokens.id);
  const venueRows = await db
    .select({ issuer: tokens.issuer, chain: tokens.chain, dex: tokenPools.dex, liquidity: sql<number>`sum(${tokenPools.liquidityUsd})`.mapWith(Number) })
    .from(tokenPools)
    .innerJoin(tokens, eq(tokens.id, tokenPools.tokenId))
    .where(eq(tokens.active, true))
    .groupBy(tokens.issuer, tokens.chain, tokenPools.dex);
  const quoteRows = await db
    .select({ issuer: tokens.issuer, symbol: tokenPools.quoteSymbol, liquidity: sql<number>`sum(${tokenPools.liquidityUsd})`.mapWith(Number) })
    .from(tokenPools)
    .innerJoin(tokens, eq(tokens.id, tokenPools.tokenId))
    .where(eq(tokens.active, true))
    .groupBy(tokens.issuer, tokenPools.quoteSymbol);

  const out = ISSUER_KEYS.map((key): IssuerOverview => {
    const rs = perToken.filter((r) => r.issuer === key);
    const chains = new Map<ChainKey, { tokens: number; liquidityUsd: number }>();
    const stockLiq = new Map<string, number>();
    for (const r of rs) {
      const c = chains.get(r.chain as ChainKey) ?? { tokens: 0, liquidityUsd: 0 };
      c.tokens++;
      c.liquidityUsd += r.liquidity;
      chains.set(r.chain as ChainKey, c);
      stockLiq.set(r.underlying, (stockLiq.get(r.underlying) ?? 0) + r.liquidity);
    }
    // Venues: same dex on one chain merged (DexScreener reports one row per pool).
    const venues = venueRows
      .filter((v) => v.issuer === key && v.liquidity >= 1000)
      .map((v) => ({ dex: dexName(v.dex), chain: v.chain as ChainKey, liquidityUsd: v.liquidity }))
      .reduce<{ dex: string; chain: ChainKey; liquidityUsd: number }[]>((acc, v) => {
        const same = acc.find((a) => a.dex === v.dex && a.chain === v.chain);
        if (same) same.liquidityUsd += v.liquidityUsd;
        else acc.push(v);
        return acc;
      }, [])
      .sort((a, b) => b.liquidityUsd - a.liquidityUsd);
    return {
      key,
      info: ISSUERS[key],
      stocks: stockLiq.size,
      deployments: rs.length,
      chains: [...chains].map(([chain, c]) => ({ chain, ...c })).sort((a, b) => b.tokens - a.tokens || b.liquidityUsd - a.liquidityUsd),
      liquidityUsd: rs.reduce((a, r) => a + r.liquidity, 0),
      volume24hUsd: rs.reduce((a, r) => a + r.volume, 0),
      liquidTokens: rs.filter((r) => r.liquidity >= 10_000).length,
      pooledTokens: rs.filter((r) => r.liquidity > 0).length,
      topStocks: [...stockLiq]
        .filter(([, v]) => v > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([symbol, liquidityUsd]) => ({ symbol, liquidityUsd })),
      venues,
      pairedWith: quoteRows
        .filter((q) => q.issuer === key && q.liquidity >= 1000)
        .sort((a, b) => b.liquidity - a.liquidity)
        .slice(0, 6)
        .map((q) => ({ symbol: q.symbol, liquidityUsd: q.liquidity })),
    };
  });
  return out.sort((a, b) => Number(b.deployments > 0) - Number(a.deployments > 0) || b.deployments - a.deployments);
}

export interface IssuerTicker {
  underlying: string;
  name: string | null;
  symbol: string;
  liquidityUsd: number;
  /** One entry per address; an address deployed on several chains lists them all. */
  addresses: { address: string; chains: ChainKey[] }[];
}

/** Every stock one issuer has a token for, with its addresses and pool liquidity, A–Z. */
export async function issuerTickers(db: Db, issuer: IssuerKey): Promise<IssuerTicker[]> {
  const rows = await db
    .select({
      underlying: tokens.underlying,
      name: underlyings.name,
      symbol: tokens.symbol,
      chain: tokens.chain,
      address: tokens.address,
      liquidity: sql<number>`coalesce(sum(${tokenPools.liquidityUsd}), 0)`.mapWith(Number),
    })
    .from(tokens)
    .innerJoin(underlyings, eq(underlyings.symbol, tokens.underlying))
    .leftJoin(tokenPools, eq(tokenPools.tokenId, tokens.id))
    .where(and(eq(tokens.issuer, issuer), eq(tokens.active, true)))
    .groupBy(tokens.id, underlyings.name)
    .orderBy(tokens.underlying, desc(tokens.chain));
  const byStock = new Map<string, IssuerTicker>();
  for (const r of rows) {
    let t = byStock.get(r.underlying);
    if (!t) {
      t = { underlying: r.underlying, name: r.name, symbol: r.symbol, liquidityUsd: 0, addresses: [] };
      byStock.set(r.underlying, t);
    }
    // Prefer the plain symbol when an issuer uses a variant on one chain.
    if (r.symbol.length < t.symbol.length) t.symbol = r.symbol;
    t.liquidityUsd += r.liquidity;
    const key = CHAINS[r.chain as ChainKey].kind === 'solana' ? r.address : r.address.toLowerCase();
    const same = t.addresses.find((a) => a.address === key);
    if (same) same.chains.push(r.chain as ChainKey);
    else t.addresses.push({ address: key, chains: [r.chain as ChainKey] });
  }
  return [...byStock.values()];
}
