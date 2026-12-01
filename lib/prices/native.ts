import { fetchJson, type ChainKey, CHAINS } from '@/lib/core';
import { lifiTokens } from '@/lib/trade/lifi';

/** Yahoo symbols for each chain's native coin. Coins without one are priced only for recent trades, from LI.FI's current price. */
const YAHOO: Record<string, string> = {
  ETH: 'ETH-USD',
  BNB: 'BNB-USD',
  AVAX: 'AVAX-USD',
  MNT: 'MNT27075-USD',
  HYPE: 'HYPE32196-USD',
};

const HOUR = 3600;
/** Yahoo symbol + hour → 5-minute closes in that hour (unix seconds → USD). */
const cache = new Map<string, Promise<[number, number][]>>();

async function hourCloses(symbol: string, hour: number): Promise<[number, number][]> {
  const key = `${symbol}:${hour}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?period1=${hour - 600}&period2=${hour + HOUR}&interval=5m`;
      const res = await fetchJson<{ chart: { result: { timestamp?: number[]; indicators: { quote: { close?: (number | null)[] }[] } }[] | null } }>(url, {
        headers: { 'user-agent': 'Mozilla/5.0' },
      });
      const r = res.chart.result?.[0];
      const closes = r?.indicators.quote[0]?.close ?? [];
      return (r?.timestamp ?? []).flatMap((t, i): [number, number][] => (closes[i] != null ? [[t, closes[i]!]] : []));
    })().catch((e) => {
      cache.delete(key);
      throw e;
    });
    cache.set(key, p);
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
  }
  return p;
}

/** USD price of the chain's native coin at `ts` (5-minute resolution), or null when unknown. */
export async function nativeUsdAt(chain: ChainKey, ts: Date): Promise<number | null> {
  const coin = CHAINS[chain].nativeSymbol;
  const sec = Math.floor(ts.getTime() / 1000);
  const symbol = YAHOO[coin];
  if (symbol) {
    try {
      const closes = await hourCloses(symbol, sec - (sec % HOUR));
      const before = closes.filter(([t]) => t <= sec);
      const hit = before.at(-1) ?? closes[0];
      if (hit) return hit[1];
    } catch {
      // fall through to the current price
    }
  }
  if (Date.now() - ts.getTime() > HOUR * 1000) return null;
  const px = Number((await lifiTokens()).natives.get(chain)?.priceUSD);
  return px > 0 ? px : null;
}
