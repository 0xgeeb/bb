import { NextResponse } from 'next/server';
import { createAlert, listAlerts } from '@/lib/alerts';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, readJson, unauthorized } from '@/lib/server/session';

export async function GET() {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  try {
    return NextResponse.json({ alerts: await listAlerts(db(), profileId) });
  } catch (e) {
    return jsonError(e);
  }
}

/** POST { symbol, direction: 'above' | 'below', price } */
export async function POST(req: Request) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  const b = await readJson<{ symbol: string; direction: string; price: number }>(req);
  if (typeof b.symbol !== 'string' || (b.direction !== 'above' && b.direction !== 'below') || !(typeof b.price === 'number' && b.price > 0)) {
    return NextResponse.json({ error: 'bad_request', message: 'symbol, direction and a positive price are required' }, { status: 400 });
  }
  try {
    return NextResponse.json({ alert: await createAlert(db(), profileId, b.symbol, b.direction, b.price) });
  } catch (e) {
    return jsonError(e);
  }
}
