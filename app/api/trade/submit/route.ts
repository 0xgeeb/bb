import { NextResponse } from 'next/server';
import { recordTrade, TradeError, type Route } from '@/lib/trade';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, readJson, unauthorized } from '@/lib/server/session';

/** POST /api/trade/submit { route, txHash } — records a signed and sent trade. */
export async function POST(req: Request) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  const b = await readJson<{ route: Route; txHash: string }>(req);
  if (!b.route || typeof b.txHash !== 'string') return NextResponse.json({ error: 'bad_request', message: 'route and txHash are required' }, { status: 400 });
  try {
    return NextResponse.json({ id: await recordTrade(db(), profileId, b.route, b.txHash) });
  } catch (e) {
    if (e instanceof TradeError) return NextResponse.json({ error: 'trade', message: e.message }, { status: e.status });
    return jsonError(e);
  }
}
