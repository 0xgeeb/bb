import { fetchJson } from '@/lib/core';

export const CHART_RANGES = ['1d', '5d', '1mo', '6mo', '1y'] as const;
export type ChartRange = (typeof CHART_RANGES)[number];

const INTERVAL: Record<ChartRange, string> = { '1d': '5m', '5d': '30m', '1mo': '1d', '6mo': '1d', '1y': '1d' };
const TTL_MS: Record<ChartRange, number> = { '1d': 60_000, '5d': 5 * 60_000, '1mo': 30 * 60_000, '6mo': 60 * 60_000, '1y': 60 * 60_000 };

export interface ChartPoint {
  t: number;
  p: number;
}

export interface Chart {
  symbol: string;
  range: ChartRange;
  points: ChartPoint[];
  /** Close before the first point; the baseline for change over the range. */
  previousClose: number | null;
}

const cache = new Map<string, { at: number; chart: Chart }>();

interface YahooChart {
  chart: {
    result: { meta: { chartPreviousClose?: number; previousClose?: number }; timestamp?: number[]; indicators: { quote: { close: (number | null)[] }[] } }[] | null;
  };
}

/** Reference (Nasdaq/NYSE) price history from Yahoo's chart endpoint, cached per range. */
export async function getChart(symbol: string, range: ChartRange): Promise<Chart> {
  const key = `${symbol}:${range}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS[range]) return hit.chart;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${INTERVAL[range]}&includePrePost=${range === '1d'}`;
  const res = await fetchJson<YahooChart>(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
  const r = res.chart.result?.[0];
  const closes = r?.indicators.quote[0]?.close ?? [];
  const points: ChartPoint[] = [];
  (r?.timestamp ?? []).forEach((t, i) => {
    const p = closes[i];
    if (p != null) points.push({ t: t * 1000, p });
  });
  const chart: Chart = { symbol, range, points, previousClose: r?.meta.chartPreviousClose ?? r?.meta.previousClose ?? null };
  cache.set(key, { at: Date.now(), chart });
  return chart;
}
