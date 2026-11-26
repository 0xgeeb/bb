import { NextResponse } from 'next/server';
import { getPortfolio } from '@/lib/portfolio';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, unauthorized } from '@/lib/server/session';

/** GET /api/portfolio[?refresh=1] — unified positions across every wallet on the profile. */
export async function GET(req: Request) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  try {
    const force = new URL(req.url).searchParams.get('refresh') === '1';
    return NextResponse.json(await getPortfolio(db(), profileId, { force }));
  } catch (e) {
    return jsonError(e);
  }
}
