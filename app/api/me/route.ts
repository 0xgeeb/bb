import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createResumeToken, getProfile, SESSION_COOKIE, sessionNeedsRenewal } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { clearSession, currentProfileId, setSession } from '@/lib/server/session';

/** The signed-in profile. Renews a day-old session cookie and hands the browser a fresh resume token. */
export async function GET() {
  const id = await currentProfileId();
  if (!id) return NextResponse.json({ profile: null });
  const profile = await getProfile(db(), id);
  if (!profile) {
    await clearSession();
    return NextResponse.json({ profile: null });
  }
  if (await sessionNeedsRenewal((await cookies()).get(SESSION_COOKIE)?.value)) await setSession(id);
  return NextResponse.json({ profile, resume: await createResumeToken(id) });
}
