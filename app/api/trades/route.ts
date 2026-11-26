import { NextResponse } from 'next/server';
import { listTrades } from '@/lib/trade';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, unauthorized } from '@/lib/server/session';

export async function GET() {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  try {
    return NextResponse.json({ trades: await listTrades(db(), profileId) });
  } catch (e) {
    return jsonError(e);
  }
}
