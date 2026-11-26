import { NextResponse } from 'next/server';
import { CHART_RANGES, getChart, type ChartRange } from '@/lib/market';
import { jsonError } from '@/lib/server/session';

export async function GET(req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const range = new URL(req.url).searchParams.get('range') ?? '1d';
  if (!CHART_RANGES.includes(range as ChartRange)) {
    return NextResponse.json({ error: 'bad_request', message: `range must be one of ${CHART_RANGES.join(', ')}` }, { status: 400 });
  }
  try {
    return NextResponse.json(await getChart((await params).symbol.toUpperCase(), range as ChartRange));
  } catch (e) {
    return jsonError(e);
  }
}
