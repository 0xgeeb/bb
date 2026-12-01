import { and, eq, inArray } from 'drizzle-orm';
import { activityCursors, wallets, type Db } from '@/lib/db';
import { listActivity, type ActivityItem } from './list';
import { scanActivity } from './scan';

/** The activity page's data. Wallets never scanned for activity start their lookback now instead of waiting for the worker. */
export async function activityFeed(db: Db, profileId: string): Promise<{ items: ActivityItem[]; scanning: boolean }> {
  const ws = await db.select({ id: wallets.id }).from(wallets).where(and(eq(wallets.profileId, profileId), eq(wallets.kind, 'evm')));
  const ids = ws.map((w) => w.id);
  const scanned = ids.length ? await db.selectDistinct({ id: activityCursors.walletId }).from(activityCursors).where(inArray(activityCursors.walletId, ids)) : [];
  const pending = ids.filter((id) => !scanned.some((s) => s.id === id));
  if (pending.length) scanActivity(db, pending).catch((e) => console.error('activity scan failed', e));
  return { items: await listActivity(db, profileId), scanning: pending.length > 0 };
}
