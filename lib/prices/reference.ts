import { chunk, fetchJson, throttled } from '@/lib/core';

export type MarketState = 'pre' | 'regular' | 'post' | 'closed';

export interface ReferenceQuote {
  symbol: string;
  /** Latest print including extended hours. */
  price: number;
  regularPrice: number;
  previousClose: number | null;
  marketState: MarketState;
  marketTime: Date;
  source: string;
}

export interface ReferenceProvider {
  name: string;
  quotes(symbols: string[]): Promise<ReferenceQuote[]>;
}

interface Period {
  start: number;
  end: number;
}

interface SparkResult {
  spark: {
    result: {
      symbol: string;
      response: {
        meta: {
          regularMarketPrice: number;
          regularMarketTime: number;
          chartPreviousClose?: number;
          previousClose?: number;
          currentTradingPeriod?: { pre: Period; regular: Period; post: Period };
        };
        timestamp?: number[];
        indicators: { quote: { close: (number | null)[] }[] };
      }[];
    }[];
  };
}

export function marketStateAt(nowSec: number, p?: { pre: Period; regular: Period; post: Period }): MarketState {
  if (!p) return 'closed';
  if (nowSec >= p.regular.start && nowSec < p.regular.end) return 'regular';
  if (nowSec >= p.pre.start && nowSec < p.pre.end) return 'pre';
  if (nowSec >= p.post.start && nowSec < p.post.end) return 'post';
  return 'closed';
}

/** Yahoo Finance spark endpoint: batched, keyless, includes extended hours. */
export const yahooProvider: ReferenceProvider = {
  name: 'yahoo',
  async quotes(symbols) {
    const batches = chunk(symbols, 20);
    const results = await throttled(
      batches,
      async (batch) => {
        try {
          const url = `https://query1.finance.yahoo.com/v7/finance/spark?symbols=${batch.map(encodeURIComponent).join(',')}&range=1d&interval=5m&includePrePost=true`;
          return await fetchJson<SparkResult>(url, { headers: { 'user-agent': 'Mozilla/5.0' } });
        } catch {
          return null;
        }
      },
      { concurrency: 3 },
    );
    const now = Math.floor(Date.now() / 1000);
    const out: ReferenceQuote[] = [];
    for (const res of results) {
      for (const r of res?.spark.result ?? []) {
        const resp = r.response[0];
        if (!resp?.meta?.regularMarketPrice) continue;
        const m = resp.meta;
        const closes = resp.indicators.quote[0]?.close ?? [];
        const times = resp.timestamp ?? [];
        let latest = m.regularMarketPrice;
        let latestTime = m.regularMarketTime;
        for (let i = closes.length - 1; i >= 0; i--) {
          const c = closes[i];
          if (c != null && times[i] != null) {
            if (times[i]! > latestTime) {
              latest = c;
              latestTime = times[i]!;
            }
            break;
          }
        }
        out.push({
          symbol: r.symbol,
          price: latest,
          regularPrice: m.regularMarketPrice,
          previousClose: m.chartPreviousClose ?? m.previousClose ?? null,
          marketState: marketStateAt(now, m.currentTradingPeriod),
          marketTime: new Date(latestTime * 1000),
          source: 'yahoo',
        });
      }
    }
    return out;
  },
};

/** Finnhub /quote (requires FINNHUB_API_KEY; regular-session only). */
export function finnhubProvider(apiKey: string): ReferenceProvider {
  return {
    name: 'finnhub',
    async quotes(symbols) {
      const res = await throttled(
        symbols,
        async (symbol) => {
          try {
            const q = await fetchJson<{ c: number; pc: number; t: number }>(
              `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol.replace(/-/g, '.'))}&token=${apiKey}`,
            );
            if (!q.c) return null;
            return {
              symbol,
              price: q.c,
              regularPrice: q.c,
              previousClose: q.pc || null,
              marketState: 'closed' as MarketState,
              marketTime: new Date(q.t * 1000),
              source: 'finnhub',
            } satisfies ReferenceQuote;
          } catch {
            return null;
          }
        },
        { concurrency: 2, gapMs: 1000 },
      );
      return res.filter((q): q is ReferenceQuote => q !== null);
    },
  };
}

/** Tries each provider in order, passing along only the symbols still missing. */
export function fallbackProvider(...providers: ReferenceProvider[]): ReferenceProvider {
  return {
    name: providers.map((p) => p.name).join('+'),
    async quotes(symbols) {
      const out: ReferenceQuote[] = [];
      let missing = symbols;
      for (const p of providers) {
        if (!missing.length) break;
        const got = await p.quotes(missing);
        out.push(...got);
        const have = new Set(got.map((q) => q.symbol));
        missing = missing.filter((s) => !have.has(s));
      }
      return out;
    },
  };
}

export function defaultReferenceProvider(): ReferenceProvider {
  const key = process.env.FINNHUB_API_KEY;
  return key ? fallbackProvider(yahooProvider, finnhubProvider(key)) : yahooProvider;
}
