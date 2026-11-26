import { and, asc, eq, gte } from 'drizzle-orm';
import { portfolioSnapshots, wallets, type Db } from '@/lib/db';
import { buildPortfolio } from './positions';
import { loadHoldingRows } from './service';

/** Records the current value of every profile that has wallets (from stored balances and quotes). */
export async function snapshotAll(db: Db): Promise<number> {
  const ws = await db.select({ id: wallets.id, profileId: wallets.profileId }).from(wallets);
  const byProfile = new Map<string, number[]>();
  for (const w of ws) byProfile.set(w.profileId, [...(byProfile.get(w.profileId) ?? []), w.id]);
  const now = new Date();
  const rows: { profileId: string; value: number; ts: Date }[] = [];
  for (const [profileId, ids] of byProfile) {
    const { value } = buildPortfolio(await loadHoldingRows(db, ids));
    rows.push({ profileId, value, ts: now });
  }
  if (rows.length) await db.insert(portfolioSnapshots).values(rows);
  return rows.length;
}

export const HISTORY_RANGES = { '1w': 7, '1m': 30, '1y': 365, all: 36500 } as const;
export type HistoryRange = keyof typeof HISTORY_RANGES;

export async function portfolioHistory(db: Db, profileId: string, range: HistoryRange) {
  const since = new Date(Date.now() - HISTORY_RANGES[range] * 86400_000);
  const rows = await db
    .select({ t: portfolioSnapshots.ts, p: portfolioSnapshots.value })
    .from(portfolioSnapshots)
    .where(and(eq(portfolioSnapshots.profileId, profileId), gte(portfolioSnapshots.ts, since)))
    .orderBy(asc(portfolioSnapshots.ts));
  return rows.map((r) => ({ t: r.t.getTime(), p: r.p }));
}

