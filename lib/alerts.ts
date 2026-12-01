import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { alerts, referencePrices, underlyings, type Db } from '@/lib/db';

export type AlertDirection = 'above' | 'below';

export async function createAlert(db: Db, profileId: string, symbol: string, direction: AlertDirection, price: number) {
  const [u] = await db.select({ symbol: underlyings.symbol }).from(underlyings).where(eq(underlyings.symbol, symbol.toUpperCase()));
  if (!u) throw new Error('Unknown stock');
  const [a] = await db.insert(alerts).values({ profileId, symbol: u.symbol, direction, price }).returning();
  return a!;
}

export async function listAlerts(db: Db, profileId: string) {
  return db.select().from(alerts).where(eq(alerts.profileId, profileId)).orderBy(desc(alerts.createdAt)).limit(100);
}

export async function deleteAlert(db: Db, profileId: string, id: number) {
  await db.delete(alerts).where(and(eq(alerts.id, id), eq(alerts.profileId, profileId)));
}

export async function markAlertsSeen(db: Db, profileId: string) {
  await db.update(alerts).set({ seenAt: new Date() }).where(and(eq(alerts.profileId, profileId), isNotNull(alerts.triggeredAt), isNull(alerts.seenAt)));
}

/** Triggers open alerts whose condition the latest reference price meets. Returns the profiles whose alerts fired (one entry per alert). */
export async function checkAlerts(db: Db): Promise<string[]> {
  const fired = await db.execute(sql`
    update ${alerts} a
       set triggered_at = now(), triggered_price = r.price
      from ${referencePrices} r
     where r.symbol = a.symbol
       and a.triggered_at is null
       and ((a.direction = 'above' and r.price >= a.price) or (a.direction = 'below' and r.price <= a.price))
    returning a.profile_id`);
  return fired.map((r) => (r as { profile_id: string }).profile_id);
}
