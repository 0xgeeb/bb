import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { alerts, createDb, profiles, referencePrices, underlyings } from '@/lib/db';
import { checkAlerts, createAlert, listAlerts, markAlertsSeen } from './alerts';

const url = process.env.DATABASE_URL;

describe.skipIf(!url)('alerts (db)', () => {
  const db = createDb(url);
  let profileId = '';
  afterAll(async () => {
    if (profileId) await db.delete(profiles).where(eq(profiles.id, profileId));
    await db.$client.end();
  });

  it('fires only alerts whose condition is met', async () => {
    const ref = { symbol: 'TESTALRT', price: 100, source: 'test' };
    await db.insert(underlyings).values({ symbol: ref.symbol, name: 'Alert test' }).onConflictDoNothing();
    await db.insert(referencePrices).values(ref).onConflictDoUpdate({ target: referencePrices.symbol, set: { price: ref.price } });
    const [p] = await db.insert(profiles).values({}).returning();
    profileId = p!.id;
    const hit = await createAlert(db, profileId, ref.symbol, 'above', ref.price * 0.5);
    const miss = await createAlert(db, profileId, ref.symbol, 'below', ref.price * 0.5);
    await checkAlerts(db);
    const rows = await listAlerts(db, profileId);
    expect(rows.find((a) => a.id === hit.id)!.triggeredAt).not.toBeNull();
    expect(rows.find((a) => a.id === miss.id)!.triggeredAt).toBeNull();
    await markAlertsSeen(db, profileId);
    const [seen] = await db.select().from(alerts).where(eq(alerts.id, hit.id));
    expect(seen!.seenAt).not.toBeNull();
  });
});
