import { NextResponse } from 'next/server';
import { getProfile } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { clearSession, currentProfileId } from '@/lib/server/session';

export async function GET() {
  const id = await currentProfileId();
  if (!id) return NextResponse.json({ profile: null });
  const profile = await getProfile(db(), id);
  if (!profile) await clearSession();
  return NextResponse.json({ profile });
}
