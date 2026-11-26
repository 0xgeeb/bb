import 'server-only';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { AuthError, createSessionToken, readSessionToken, SESSION_COOKIE, SESSION_TTL_SECONDS } from '@/lib/auth';

export async function currentProfileId(): Promise<string | null> {
  const jar = await cookies();
  return readSessionToken(jar.get(SESSION_COOKIE)?.value);
}

export async function setSession(profileId: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, await createSessionToken(profileId), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export function jsonError(e: unknown) {
  if (e instanceof AuthError) return NextResponse.json({ error: e.code, message: e.message }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: 'internal', message: 'Something went wrong' }, { status: 500 });
}

export const unauthorized = () => NextResponse.json({ error: 'unauthorized', message: 'Sign in first' }, { status: 401 });

export async function readJson<T>(req: Request): Promise<Partial<T>> {
  try {
    return (await req.json()) as Partial<T>;
  } catch {
    return {};
  }
}
