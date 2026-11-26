import { NextResponse } from 'next/server';
import { deleteAlert } from '@/lib/alerts';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, unauthorized } from '@/lib/server/session';

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  try {
    await deleteAlert(db(), profileId, Number((await params).id));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
