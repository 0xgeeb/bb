import { jwtVerify, SignJWT } from 'jose';

export const SESSION_COOKIE = 'bb_session';
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
/** A session older than this is re-issued on the next /api/me, so active users never hit the 30-day expiry. */
export const SESSION_RENEW_AFTER_SECONDS = 24 * 60 * 60;
/** Resume tokens live in the browser's localStorage and sign the profile back in when the cookie is gone. */
const RESUME_TTL_SECONDS = 365 * 24 * 60 * 60;
/** Merge tickets prove a wallet was just signed for, while the user picks which profile to keep. */
const MERGE_TTL_SECONDS = 10 * 60;

type TokenType = 'session' | 'resume' | 'merge';

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET must be set (32+ chars)');
  return new TextEncoder().encode(s);
}

function sign(typ: TokenType, profileId: string, ttl: number, claims: Record<string, string> = {}): Promise<string> {
  return new SignJWT({ typ, ...claims }).setProtectedHeader({ alg: 'HS256' }).setSubject(profileId).setIssuedAt().setExpirationTime(`${ttl}s`).sign(secret());
}

async function read(typ: TokenType, token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    // Session tokens issued before token types existed carry no typ.
    if ((payload.typ ?? 'session') !== typ || !payload.sub) return null;
    return payload;
  } catch {
    return null;
  }
}

export function createSessionToken(profileId: string): Promise<string> {
  return sign('session', profileId, SESSION_TTL_SECONDS);
}

/** Returns the profile id, or null if the token is missing/invalid/expired. */
export async function readSessionToken(token: string | undefined): Promise<string | null> {
  return (await read('session', token))?.sub ?? null;
}

/** Whether a valid session token is old enough to re-issue. */
export async function sessionNeedsRenewal(token: string | undefined): Promise<boolean> {
  const p = await read('session', token);
  return !!p?.iat && Date.now() / 1000 - p.iat > SESSION_RENEW_AFTER_SECONDS;
}

export function createResumeToken(profileId: string): Promise<string> {
  return sign('resume', profileId, RESUME_TTL_SECONDS);
}

export async function readResumeToken(token: string | undefined): Promise<string | null> {
  return (await read('resume', token))?.sub ?? null;
}

/** Issued to `profileId` after it signed for a wallet that belongs to `otherProfileId`. */
export function createMergeTicket(profileId: string, otherProfileId: string): Promise<string> {
  return sign('merge', profileId, MERGE_TTL_SECONDS, { other: otherProfileId });
}

export async function readMergeTicket(token: string | undefined): Promise<{ profileId: string; otherProfileId: string } | null> {
  const p = await read('merge', token);
  return p && typeof p.other === 'string' ? { profileId: p.sub!, otherProfileId: p.other } : null;
}
