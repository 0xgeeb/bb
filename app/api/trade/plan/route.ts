import { NextResponse } from 'next/server';
import { planBuy, planSell } from '@/lib/trade';
import { db } from '@/lib/server/db';
import { currentProfileId, jsonError, readJson, unauthorized } from '@/lib/server/session';

const MAX_USD = 1_000_000;

/**
 * POST /api/trade/plan
 *   { side: 'buy', symbol, usd }
 *   { side: 'sell', tokenId, walletId, shares: number | 'all' }
 * Returns ranked routes with ready-to-sign transactions.
 */
export async function POST(req: Request) {
  const profileId = await currentProfileId();
  if (!profileId) return unauthorized();
  const b = await readJson<{ side: string; symbol: string; usd: number; tokenId: number; walletId: number; shares: number | 'all' }>(req);
  const bad = (message: string) => NextResponse.json({ error: 'bad_request', message }, { status: 400 });
  try {
    if (b.side === 'buy') {
      if (typeof b.symbol !== 'string' || !(typeof b.usd === 'number' && b.usd >= 1 && b.usd <= MAX_USD)) return bad('Enter an amount between $1 and $1,000,000.');
      return NextResponse.json(await planBuy(db(), profileId, b.symbol, b.usd));
    }
    if (b.side === 'sell') {
      if (!Number.isInteger(b.tokenId) || !Number.isInteger(b.walletId)) return bad('tokenId and walletId are required');
      if (!(b.shares === 'all' || (typeof b.shares === 'number' && b.shares > 0))) return bad('Enter how many shares to sell.');
      return NextResponse.json(await planSell(db(), profileId, b.tokenId!, b.walletId!, b.shares!));
    }
    return bad("side must be 'buy' or 'sell'");
  } catch (e) {
    return jsonError(e);
  }
}
