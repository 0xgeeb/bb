import { NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { listActivity, scanActivity } from '@/lib/activity';
import { activityCursors, wallets } from '@/lib/db';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, unauthorized } from '@/lib/server/session';

/** GET /api/activity — trades made in bb plus on-chain activity of the profile's wallets. */
export async function GET() {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  try {
    const d = db();
    // Wallets never scanned for activity: start their lookback now instead of waiting for the worker.
    const ws = await d.select({ id: wallets.id }).from(wallets).where(and(eq(wallets.profileId, profileId), eq(wallets.kind, 'evm')));
    const ids = ws.map((w) => w.id);
    const scanned = ids.length ? await d.selectDistinct({ id: activityCursors.walletId }).from(activityCursors).where(inArray(activityCursors.walletId, ids)) : [];
    const pending = ids.filter((id) => !scanned.some((s) => s.id === id));
    if (pending.length) scanActivity(d, pending).catch((e) => console.error('activity scan failed', e));
    return NextResponse.json({ items: await listActivity(d, profileId), scanning: pending.length > 0 });
  } catch (e) {
    return jsonError(e);
  }
}
