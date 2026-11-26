import { and, desc, eq } from 'drizzle-orm';
import { trades, wallets, type Db } from '@/lib/db';
import type { ChainKey } from '@/lib/core';
import { getStatus } from './lifi';
import type { Route } from './router';

export class TradeError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

/** Records a route the user just signed and sent. */
export async function recordTrade(db: Db, profileId: string, route: Route, txHash: string) {
  if (!/^(0x[0-9a-fA-F]{64}|[1-9A-HJ-NP-Za-km-z]{64,90})$/.test(txHash)) throw new TradeError('Invalid transaction hash');
  const [owner] = await db
    .select({ id: wallets.id })
    .from(wallets)
    .where(and(eq(wallets.profileId, profileId), eq(wallets.verified, true), eq(wallets.address, route.from.owner)));
  if (!owner) throw new TradeError('That wallet isn’t connected to your account', 403);
  const [row] = await db
    .insert(trades)
    .values({
      profileId,
      side: route.side,
      underlying: route.underlying,
      tokenId: route.tokenId,
      fromChain: route.from.chain,
      toChain: route.to.chain,
      fromAddress: route.from.owner,
      toAddress: route.to.owner,
      fromToken: route.from.token,
      toToken: route.to.token,
      fromAmount: route.from.amount,
      toAmountEst: route.to.amount,
      shares: route.shares,
      usd: route.usd,
      feesUsd: route.feesUsd + route.gasUsd,
      tool: route.tool,
      txHash,
    })
    .returning({ id: trades.id });
  return row!.id;
}

/** Re-checks a pending trade with LI.FI and stores the result. */
export async function refreshTrade(db: Db, profileId: string, id: string) {
  const [t] = await db.select().from(trades).where(and(eq(trades.id, id), eq(trades.profileId, profileId)));
  if (!t) throw new TradeError('Trade not found', 404);
  if (t.status !== 'pending' || !t.txHash) return t;
  const s = await getStatus(t.txHash, t.fromChain as ChainKey, t.toChain as ChainKey).catch(() => null);
  if (!s || s.status === 'PENDING' || s.status === 'NOT_FOUND') return t;
  const status = s.status === 'DONE' ? (s.substatus === 'PARTIAL' || s.substatus === 'REFUNDED' ? 'failed' : 'done') : 'failed';
  const [updated] = await db.update(trades).set({ status, statusDetail: s, updatedAt: new Date() }).where(eq(trades.id, id)).returning();
  return updated!;
}

export async function listTrades(db: Db, profileId: string, limit = 50) {
  return db.select().from(trades).where(eq(trades.profileId, profileId)).orderBy(desc(trades.createdAt)).limit(limit);
}
