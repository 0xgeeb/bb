import { and, asc, eq } from 'drizzle-orm';
import { trades, type Db } from '@/lib/db';

export interface Basis {
  /** Shares whose cost bb knows (bought through bb, net of sells). */
  shares: number;
  /** Total cost of those shares, average-cost method. */
  cost: number;
}

/** Average-cost basis per stock from completed trades made in bb. */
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
  const rows = await db
    .select({ underlying: trades.underlying, side: trades.side, shares: trades.shares, usd: trades.usd, feesUsd: trades.feesUsd })
    .from(trades)
    .where(and(eq(trades.profileId, profileId), eq(trades.status, 'done')))
    .orderBy(asc(trades.createdAt));
  return computeBasis(rows);
}
