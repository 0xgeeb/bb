import { and, desc, eq, inArray } from 'drizzle-orm';
import type { ChainKey } from '@/lib/core';
import { tokens, trades, walletActivity, wallets, type Db } from '@/lib/db';
import { VENUES } from './classify';

export interface ActivityItem {
  id: string;
  /** 'bb': a trade made in bb. 'chain': found on-chain (made elsewhere, or a transfer). */
  source: 'bb' | 'chain';
  kind: 'buy' | 'sell' | 'receive' | 'send';
  underlying: string;
  symbol: string;
  issuer: string;
  /** Chain the stock token moved on. */
  chain: ChainKey;
  /** bb cross-chain trades: where the funds came from. */
  fromChain: ChainKey;
  shares: number;
  usd: number | null;
  /** True when usd is shares × the Nasdaq/NYSE price at the time, not the amount actually paid or received. */
  usdEstimated: boolean;
  /** App the trade went through (bb's route tool, or a recognized app like Uniswap). */
  venue: string | null;
  walletLabel: string | null;
  walletAddress: string;
  txHash: string | null;
  status: 'pending' | 'done' | 'failed';
  ts: string;
}

/** Trades made in bb plus on-chain activity of the profile's wallets, newest first. A bb trade isn't listed twice. */
export async function listActivity(db: Db, profileId: string, limit = 100): Promise<ActivityItem[]> {
  const ws = await db.select({ id: wallets.id, address: wallets.address, label: wallets.label }).from(wallets).where(eq(wallets.profileId, profileId));
  const walletById = new Map(ws.map((w) => [w.id, w]));
  const walletByAddress = new Map(ws.map((w) => [w.address.toLowerCase(), w]));

  const bb = await db
    .select({ t: trades, symbol: tokens.symbol, issuer: tokens.issuer })
    .from(trades)
    .innerJoin(tokens, eq(tokens.id, trades.tokenId))
    .where(eq(trades.profileId, profileId))
    .orderBy(desc(trades.createdAt))
    .limit(limit);
  const bbHashes = new Set(bb.map((r) => r.t.txHash?.toLowerCase()).filter(Boolean));

  const chain = ws.length
    ? await db
        .select({ a: walletActivity, symbol: tokens.symbol, issuer: tokens.issuer })
        .from(walletActivity)
        .innerJoin(tokens, eq(tokens.id, walletActivity.tokenId))
        .where(inArray(walletActivity.walletId, ws.map((w) => w.id)))
        .orderBy(desc(walletActivity.ts))
        .limit(limit * 2)
    : [];

  const items: ActivityItem[] = bb.map(({ t, symbol, issuer }) => ({
    id: `bb:${t.id}`,
    source: 'bb',
    kind: t.side as 'buy' | 'sell',
    underlying: t.underlying,
    symbol,
    issuer,
    chain: (t.side === 'buy' ? t.toChain : t.fromChain) as ChainKey,
    fromChain: t.fromChain as ChainKey,
    shares: t.shares,
    usd: t.usd,
    usdEstimated: false,
    venue: t.tool,
    walletLabel: walletByAddress.get((t.side === 'buy' ? t.toAddress : t.fromAddress).toLowerCase())?.label ?? null,
    walletAddress: t.side === 'buy' ? t.toAddress : t.fromAddress,
    txHash: t.txHash,
    status: t.status as ActivityItem['status'],
    ts: t.createdAt.toISOString(),
  }));

  // The same address can be on the profile twice (connected and watched): list each transaction once.
  const seen = new Set<string>();
  for (const { a, symbol, issuer } of chain) {
    const key = `${a.chain}:${a.txHash}:${a.tokenId}`;
    if (bbHashes.has(a.txHash.toLowerCase()) || seen.has(key)) continue;
    seen.add(key);
    const w = walletById.get(a.walletId);
    items.push({
      id: `chain:${a.id}`,
      source: 'chain',
      kind: a.kind as ActivityItem['kind'],
      underlying: a.underlying,
      symbol,
      issuer,
      chain: a.chain as ChainKey,
      fromChain: a.chain as ChainKey,
      shares: a.shares,
      usd: a.usd,
      usdEstimated: a.usdSource === 'reference',
      // Routers added to VENUES after a row was saved are recognized too.
      venue: a.venue ?? (a.txTo ? (VENUES[a.txTo] ?? null) : null),
      walletLabel: w?.label ?? null,
      walletAddress: w?.address ?? '',
      txHash: a.txHash,
      status: 'done',
      ts: a.ts.toISOString(),
    });
  }
  return items.sort((x, y) => y.ts.localeCompare(x.ts)).slice(0, limit);
}

/** On-chain buys and sells (not transfers) with a USD amount, for cost basis. Excludes trades already recorded by bb. */
export async function externalTrades(db: Db, profileId: string) {
  const rows = await db
    .selectDistinctOn([walletActivity.chain, walletActivity.txHash, walletActivity.tokenId], {
      underlying: walletActivity.underlying,
      kind: walletActivity.kind,
      shares: walletActivity.shares,
      usd: walletActivity.usd,
      txHash: walletActivity.txHash,
      ts: walletActivity.ts,
    })
    .from(walletActivity)
    .innerJoin(wallets, eq(wallets.id, walletActivity.walletId))
    .where(and(eq(wallets.profileId, profileId), inArray(walletActivity.kind, ['buy', 'sell'])));
  return rows.filter((r) => r.usd != null);
}
