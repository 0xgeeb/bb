import { NextResponse } from 'next/server';
import { getCorporateActions } from '@/lib/market';
import { db } from '@/lib/server/db';
import { jsonError } from '@/lib/server/session';

export async function GET(_req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  try {
    return NextResponse.json({ actions: await getCorporateActions(db(), (await params).symbol.toUpperCase()) });
  } catch (e) {
    return jsonError(e);
  }
}
