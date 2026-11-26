import { NextResponse } from 'next/server';
import { refreshTrade, TradeError } from '@/lib/trade';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, unauthorized } from '@/lib/server/session';

/** GET /api/trade/:id — current status (checks LI.FI while pending). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  try {
    return NextResponse.json({ trade: await refreshTrade(db(), profileId, (await params).id) });
  } catch (e) {
    if (e instanceof TradeError) return NextResponse.json({ error: 'trade', message: e.message }, { status: e.status });
    return jsonError(e);
  }
}
