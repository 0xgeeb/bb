import { NextResponse } from 'next/server';
import { activityFeed } from '@/lib/activity';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, unauthorized } from '@/lib/server/session';

/** GET /api/activity — trades made in bb plus on-chain activity of the profile's wallets. */
export async function GET() {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  try {
    return NextResponse.json(await activityFeed(db(), profileId));
  } catch (e) {
    return jsonError(e);
  }
}
