import { NextResponse } from 'next/server';
import { HISTORY_RANGES, portfolioHistory, type HistoryRange } from '@/lib/portfolio';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, unauthorized } from '@/lib/server/session';

export async function GET(req: Request) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  const range = (new URL(req.url).searchParams.get('range') ?? '1m') as HistoryRange;
  if (!(range in HISTORY_RANGES)) return NextResponse.json({ error: 'bad_request', message: 'range must be 1w, 1m, 1y or all' }, { status: 400 });
  try {
    return NextResponse.json({ points: await portfolioHistory(db(), profileId, range) });
  } catch (e) {
    return jsonError(e);
  }
}
