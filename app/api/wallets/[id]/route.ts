import { NextResponse } from 'next/server';
import { removeWallet, renameWallet } from '@/lib/auth';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, readJson, unauthorized } from '@/lib/server/session';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, { params }: Ctx) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  const body = await readJson<{ label: string | null }>(req);
  try {
    await renameWallet(db(), profileId, Number((await params).id), body.label ?? null);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  try {
    await removeWallet(db(), profileId, Number((await params).id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
