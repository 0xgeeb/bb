import { NextResponse } from 'next/server';
import { searchStocks } from '@/lib/market';
import { db } from '@/lib/server/db';
import { jsonError } from '@/lib/server/session';

/** GET /api/search?q=nvid — empty q returns the most liquid stocks. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').slice(0, 40);
  const limit = Math.min(Number(url.searchParams.get('limit')) || 8, 25);
  try {
    return NextResponse.json({ results: await searchStocks(db(), q, limit) });
  } catch (e) {
    return jsonError(e);
  }
}
