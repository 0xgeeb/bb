import { NextResponse } from 'next/server';
import { createResumeToken, getProfile, readResumeToken } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { jsonError, readJson, setSession } from '@/lib/server/session';

/** POST /api/auth/resume { token } — signs back in with the resume token the browser kept in localStorage. */
export async function POST(req: Request) {
  const b = await readJson<{ token: string }>(req);
  const profileId = await readResumeToken(b.token);
  try {
    const profile = profileId ? await getProfile(db(), profileId) : null;
    if (!profile) return NextResponse.json({ profile: null });
    await setSession(profile.id);
    return NextResponse.json({ profile, resume: await createResumeToken(profile.id) });
  } catch (e) {
    return jsonError(e);
  }
}
