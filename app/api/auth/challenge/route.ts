import { NextResponse } from 'next/server';
import { createChallenge, isWalletKind } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { jsonError, readJson } from '@/lib/server/session';

export async function POST(req: Request) {
  const body = await readJson<{ kind: string; address: string }>(req);
  if (!isWalletKind(body.kind) || typeof body.address !== 'string') {
    return NextResponse.json({ error: 'bad_request', message: 'kind and address are required' }, { status: 400 });
  }
  const url = new URL(req.url);
  try {
    const c = await createChallenge(db(), { kind: body.kind, address: body.address, domain: url.host, uri: url.origin });
    return NextResponse.json(c);
  } catch (e) {
    return jsonError(e);
  }
}
