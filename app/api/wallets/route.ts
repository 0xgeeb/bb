import { NextResponse } from 'next/server';
import { addWatchWallet, isWalletKind } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, readJson, unauthorized } from '@/lib/server/session';

/** Adds a watch-only address. */
export async function POST(req: Request) {
  const id = await currentProfileId();
  if (!id) return unauthorized();
  const body = await readJson<{ kind: string; address: string; label: string }>(req);
  if (!isWalletKind(body.kind) || typeof body.address !== 'string') {
    return NextResponse.json({ error: 'bad_request', message: 'kind and address are required' }, { status: 400 });
  }
  try {
    return NextResponse.json({ wallet: await addWatchWallet(db(), id, body.kind, body.address, body.label ?? null) });
  } catch (e) {
    return jsonError(e);
  }
}
