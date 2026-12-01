import { and, eq } from 'drizzle-orm';
import { trades, type Db } from '@/lib/db';
import { externalTrades } from '@/lib/activity/list';

export interface Basis {
  /** Shares whose cost bb knows (bought through bb or found on-chain with a price, net of sells). */
  shares: number;
  /** Total cost of those shares, average-cost method. */
  cost: number;
}

/** Average-cost basis per stock, from trades in time order. */
export function computeBasis(rows: { underlying: string; side: string; shares: number; usd: number; feesUsd: number | null }[]): Map<string, Basis> {
  const out = new Map<string, Basis>();
  for (const t of rows) {
    const b = out.get(t.underlying) ?? { shares: 0, cost: 0 };
    if (t.side === 'buy') {
      b.shares += t.shares;
      b.cost += t.usd + (t.feesUsd ?? 0);
    } else if (b.shares > 0) {
      const sold = Math.min(t.shares, b.shares);
      b.cost -= (b.cost / b.shares) * sold;
      b.shares -= sold;
    }
    out.set(t.underlying, b);
  }
  return out;
}

export async function profileBasis(db: Db, profileId: string): Promise<Map<string, Basis>> {
  const [bb, onchain] = await Promise.all([
    db
      .select({ underlying: trades.underlying, side: trades.side, shares: trades.shares, usd: trades.usd, feesUsd: trades.feesUsd, txHash: trades.txHash, ts: trades.createdAt })
      .from(trades)
      .where(and(eq(trades.profileId, profileId), eq(trades.status, 'done'))),
    externalTrades(db, profileId),
  ]);
  // Buys and sells made outside bb count too (tracked stocks only, see README "Activity"); bb's own trades aren't counted twice.
  const bbHashes = new Set(bb.map((t) => t.txHash?.toLowerCase()).filter(Boolean));
  const rows = [
    ...bb,
    ...onchain.filter((t) => !bbHashes.has(t.txHash.toLowerCase())).map((t) => ({ underlying: t.underlying, side: t.kind, shares: t.shares, usd: t.usd!, feesUsd: null, txHash: t.txHash, ts: t.ts })),
  ].sort((a, b) => a.ts.getTime() - b.ts.getTime());
  return computeBasis(rows);
}
