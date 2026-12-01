import { NextResponse } from 'next/server';
import { createMergeTicket, createResumeToken, getProfile, verifyAndSignIn } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, readJson, setSession } from '@/lib/server/session';

/**
 * Verifies a signed challenge: signs in, or links the wallet if already signed in.
 * When the wallet belongs to another profile, answers with `conflict`: both profiles and a ticket for /api/auth/merge.
 */
export async function POST(req: Request) {
  const body = await readJson<{ nonce: string; signature: string }>(req);
  if (typeof body.nonce !== 'string' || typeof body.signature !== 'string') {
    return NextResponse.json({ error: 'bad_request', message: 'nonce and signature are required' }, { status: 400 });
  }
  try {
    const d = db();
    const { profileId, conflictWith } = await verifyAndSignIn(d, body.nonce, body.signature, await currentProfileId());
    await setSession(profileId);
    const profile = await getProfile(d, profileId);
    const resume = await createResumeToken(profileId);
    if (!conflictWith) return NextResponse.json({ profile, resume });
    return NextResponse.json({
      profile,
      resume,
      conflict: { ticket: await createMergeTicket(profileId, conflictWith), current: profile, other: await getProfile(d, conflictWith) },
    });
  } catch (e) {
    return jsonError(e);
  }
}
