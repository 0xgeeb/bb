import { NextResponse } from 'next/server';
import { createResumeToken, getProfile, mergeProfiles, readMergeTicket } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, readJson, setSession, unauthorized } from '@/lib/server/session';

/**
 * POST /api/auth/merge { ticket, keep: 'current' | 'other' } — after a wallet turned out to belong to two profiles,
 * keeps the one the user picked and moves everything from the other into it.
 */
export async function POST(req: Request) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  const b = await readJson<{ ticket: string; keep: string }>(req);
  const t = await readMergeTicket(b.ticket);
  if (!t || t.profileId !== profileId || (b.keep !== 'current' && b.keep !== 'other')) {
    return NextResponse.json({ error: 'bad_request', message: 'That choice expired. Sign with the wallet again.' }, { status: 400 });
  }
  try {
    const d = db();
    const [keep, drop] = b.keep === 'current' ? [t.profileId, t.otherProfileId] : [t.otherProfileId, t.profileId];
    await mergeProfiles(d, keep, drop);
    await setSession(keep);
    return NextResponse.json({ profile: await getProfile(d, keep), resume: await createResumeToken(keep) });
  } catch (e) {
    return jsonError(e);
  }
}
