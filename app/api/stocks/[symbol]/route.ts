import { NextResponse } from 'next/server';
import { getStock } from '@/lib/market';
import { db } from '@/lib/server/db';
import { jsonError } from '@/lib/server/session';

export async function GET(_req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  try {
    const stock = await getStock(db(), (await params).symbol);
    if (!stock) return NextResponse.json({ error: 'not_found', message: 'No tokenized version of that stock' }, { status: 404 });
    return NextResponse.json(stock);
  } catch (e) {
    return jsonError(e);
  }
}
