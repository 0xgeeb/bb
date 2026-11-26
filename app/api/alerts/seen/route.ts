import { NextResponse } from 'next/server';
import { markAlertsSeen } from '@/lib/alerts';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, unauthorized } from '@/lib/server/session';

export async function POST() {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  try {
    await markAlertsSeen(db(), profileId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
