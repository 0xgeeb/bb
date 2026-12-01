import { getAddress, parseAbi } from 'viem';
import { CHAINS, chunk, dexscreenerLimit, fetchJson, parseWadMultiplier, throttled, tokenPriceToSharePrice, type ChainKey } from '@/lib/core';
import { evmClient, type ActiveToken } from '@/lib/registry';

export interface OnchainQuote {
  tokenId: number;
  pricePerToken: number | null;
  pricePerShare: number | null;
  multiplier: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  source: string;
}

// ------------------------------------------------------------------ Solana via Jupiter

interface JupPrice {
  usdPrice: number;
  liquidity?: number;
  scaledUiConfig?: { multiplier: number; newMultiplier?: number; newMultiplierEffectiveAt?: string; usdPricePrescaled?: number };
}

/** Solana quotes from Jupiter. For Scaled-UI mints, prices are normalized to per share. */
export async function solanaQuotes(tokens: ActiveToken[]): Promise<OnchainQuote[]> {
  const out: OnchainQuote[] = [];
  await throttled(
    chunk(tokens, 50),
    async (batch) => {
      let res: Record<string, JupPrice | null>;
      try {
        res = await fetchJson(`https://lite-api.jup.ag/price/v3?ids=${batch.map((t) => t.address).join(',')}`);
      } catch {
        return;
      }
      for (const t of batch) {
        const p = res[t.address];
        if (!p) continue;
        const multiplier = activeMultiplier(p.scaledUiConfig);
        const prescaled = p.scaledUiConfig?.usdPricePrescaled;
        out.push({
          tokenId: t.id,
          pricePerToken: prescaled ?? p.usdPrice,
          // Per share = per raw token ÷ active multiplier (Jupiter's own usdPrice can lag a multiplier change).
          pricePerShare: prescaled && multiplier ? prescaled / multiplier : p.usdPrice,
          multiplier,
          liquidityUsd: p.liquidity ?? null,
          volume24hUsd: null,
          source: 'jupiter',
        });
      }
    },
    { concurrency: 2, gapMs: 500 },
  );
  return out;
}

/** Jupiter keeps reporting the old multiplier for a while after a scheduled change activates. */
export function activeMultiplier(c: JupPrice['scaledUiConfig']): number | null {
  if (!c) return null;
  if (c.newMultiplier && c.newMultiplierEffectiveAt && Date.parse(c.newMultiplierEffectiveAt) <= Date.now()) return c.newMultiplier;
  return c.multiplier;
}

// ------------------------------------------------------------------ EVM via DexScreener

interface DexTokenPair {
  baseToken: { address: string };
  priceUsd?: string;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
}

const uiMultiplierAbi = parseAbi(['function uiMultiplier() view returns (uint256)']);

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11' as const;

/** uiMultiplier() for every ui_multiplier token on a chain, read in multicall batches (one RPC call per 200 tokens). */
export async function evmMultipliers(chain: ChainKey, tokens: ActiveToken[]): Promise<Map<number, number>> {
  const wanted = tokens.filter((t) => t.shareModel === 'ui_multiplier');
  const out = new Map<number, number>();
  if (!wanted.length) return out;
  const client = evmClient(chain);
  await throttled(
    chunk(wanted, 200),
    async (batch) => {
      const res = await client.multicall({
        multicallAddress: MULTICALL3,
        allowFailure: true,
        contracts: batch.map((t) => ({ address: getAddress(t.address), abi: uiMultiplierAbi, functionName: 'uiMultiplier' as const })),
      });
      res.forEach((r, i) => {
        if (r.status === 'success') out.set(batch[i]!.id, parseWadMultiplier(r.result as bigint));
      });
    },
    { concurrency: 2 },
  );
  return out;
}

export async function evmQuotes(chain: ChainKey, tokens: ActiveToken[]): Promise<OnchainQuote[]> {
  const slug = CHAINS[chain].dexscreener;
  const byAddr = new Map(tokens.map((t) => [t.address.toLowerCase(), t]));
  const pairs = new Map<string, DexTokenPair[]>();

  const [, multipliers] = await Promise.all([
    throttled(
      chunk(tokens, 30),
      async (batch) => {
        try {
          const res = await dexscreenerLimit(() =>
            fetchJson<DexTokenPair[]>(`https://api.dexscreener.com/tokens/v1/${slug}/${batch.map((t) => t.address).join(',')}`),
          );
          for (const p of res) {
            const a = p.baseToken.address.toLowerCase();
            if (!byAddr.has(a)) continue;
            pairs.set(a, [...(pairs.get(a) ?? []), p]);
          }
        } catch {
          /* tolerate a failed batch; quotes just go stale */
        }
      },
      { concurrency: 4 },
    ),
    evmMultipliers(chain, tokens).catch(() => new Map<number, number>()),
  ]);

  const out: OnchainQuote[] = [];
  for (const [addr, ps] of pairs) {
    const t = byAddr.get(addr)!;
    const priced = ps.filter((p) => p.priceUsd && Number(p.priceUsd) > 0);
    if (!priced.length) continue;
    // Price from the deepest pool; liquidity and volume summed across pools.
    const best = priced.reduce((a, b) => ((b.liquidity?.usd ?? 0) > (a.liquidity?.usd ?? 0) ? b : a));
    const pricePerToken = Number(best.priceUsd);
    const multiplier = multipliers.get(t.id) ?? null;
    out.push({
      tokenId: t.id,
      pricePerToken,
      pricePerShare: tokenPriceToSharePrice(pricePerToken, t.shareModel, multiplier),
      multiplier,
      liquidityUsd: sum(ps.map((p) => p.liquidity?.usd)),
      volume24hUsd: sum(ps.map((p) => p.volume?.h24)),
      source: 'dexscreener',
    });
  }
  return out;
}

function sum(xs: (number | undefined)[]): number | null {
  const v = xs.filter((x): x is number => typeof x === 'number');
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}

export async function onchainQuotes(tokens: ActiveToken[]): Promise<OnchainQuote[]> {
  const byChain = new Map<ChainKey, ActiveToken[]>();
  for (const t of tokens) byChain.set(t.chain, [...(byChain.get(t.chain) ?? []), t]);
  const results = await Promise.all(
    [...byChain].map(([chain, ts]) => (chain === 'solana' ? solanaQuotes(ts) : evmQuotes(chain, ts)).catch(() => [] as OnchainQuote[])),
  );
  return results.flat();
}
