import { NextResponse } from 'next/server';
import { getProfile, verifyAndSignIn } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, readJson, setSession } from '@/lib/server/session';

/** Verifies a signed challenge: signs in, or links the wallet if already signed in. */
export async function POST(req: Request) {
  const body = await readJson<{ nonce: string; signature: string }>(req);
  if (typeof body.nonce !== 'string' || typeof body.signature !== 'string') {
    return NextResponse.json({ error: 'bad_request', message: 'nonce and signature are required' }, { status: 400 });
  }
  try {
    const profileId = await verifyAndSignIn(db(), body.nonce, body.signature, await currentProfileId());
    await setSession(profileId);
    return NextResponse.json({ profile: await getProfile(db(), profileId) });
  } catch (e) {
    return jsonError(e);
  }
}
