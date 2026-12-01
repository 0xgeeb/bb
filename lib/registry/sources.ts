import { chainByDexscreener, dexscreenerLimit, fetchJson, isChainKey, type ChainKey, type ShareModel, type UnderlyingRecord } from '@/lib/core';

// ---------------------------------------------------------------- xStocks

const XSTOCKS_API = 'https://api.xstocks.fi/api/v2';

const XSTOCKS_NETWORKS: Record<string, ChainKey> = {
  Ethereum: 'ethereum',
  BinanceSmartChain: 'bsc',
  Arbitrum: 'arbitrum',
  Base: 'base',
  Optimism: 'optimism',
  Avalanche: 'avalanche',
  Mantle: 'mantle',
  Monad: 'monad',
  HyperEVM: 'hyperevm',
  Ink: 'ink',
  Solana: 'solana',
};

interface XStocksAsset {
  name: string;
  symbol: string;
  isin: string | null;
  logo: string | null;
  underlying: { symbol: string; isin: string | null; exchange: { abbreviation: string } | null };
  deployments: { address: string; network: string }[];
}

export interface XStocksToken {
  underlying: UnderlyingRecord;
  chain: ChainKey;
  address: string;
  symbol: string;
  name: string;
  /** xStocks uses 18 decimals on EVM and 8 on Solana (verified against live mints). */
  decimals: number;
  shareModel: ShareModel;
}

export async function fetchXStocks(): Promise<XStocksToken[]> {
  const out: XStocksToken[] = [];
  for (let page = 0; ; page++) {
    const res = await fetchJson<{ nodes: XStocksAsset[]; page: { hasNextPage: boolean } }>(
      `${XSTOCKS_API}/public/assets?page=${page}&pageSize=100`,
      { timeoutMs: 30_000 },
    );
    for (const a of res.nodes) {
      const underlying: UnderlyingRecord = {
        symbol: normalizeTicker(a.underlying.symbol),
        name: a.name.replace(/\s*xStock$/i, '') || null,
        isin: a.underlying.isin,
        exchange: a.underlying.exchange?.abbreviation ?? null,
        logo: a.logo,
      };
      for (const d of a.deployments) {
        const chain = XSTOCKS_NETWORKS[d.network];
        if (!chain) continue;
        const solana = chain === 'solana';
        out.push({
          underlying,
          chain,
          address: d.address,
          symbol: a.symbol,
          name: a.name,
          decimals: solana ? 8 : 18,
          shareModel: solana ? 'scaled_ui' : 'rebasing',
        });
      }
    }
    if (!res.page.hasNextPage) break;
  }
  return out;
}

// ---------------------------------------------------------------- Coinbase (Base)

const COINBASE_API = 'https://api.coinbase.com/v1/tokenized-stocks';

interface CoinbaseStock {
  contract_address: string;
  symbol: string;
  name: string;
  decimals: number;
  isin: string | null;
  icon_url: string | null;
}

/** Coinbase's own list of every tokenized stock it issues on Base (public, no key). */
export async function fetchCoinbaseStocks(): Promise<CoinbaseStock[]> {
  const out: CoinbaseStock[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 100; page++) {
    const res = await fetchJson<{ tokens: CoinbaseStock[]; next_page_token?: string }>(
      `${COINBASE_API}${pageToken ? `?page_token=${encodeURIComponent(pageToken)}` : ''}`,
      { timeoutMs: 30_000 },
    );
    out.push(...res.tokens);
    if (!res.next_page_token || !res.tokens.length) break;
    pageToken = res.next_page_token;
  }
  return out;
}

/** Underlying ticker from a Coinbase symbol: NVDAc → NVDA. */
export function coinbaseUnderlying(symbol: string): string {
  return normalizeTicker(symbol.replace(/c$/, ''));
}

// ---------------------------------------------------------------- DexScreener

export interface DexPair {
  chainId: string;
  dexId: string;
  pairAddress: string;
  baseToken: { address: string; name: string; symbol: string };
  quoteToken: { address: string; name: string; symbol: string };
  priceUsd?: string;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
}

export async function dexscreenerSearch(q: string): Promise<DexPair[]> {
  const res = await dexscreenerLimit(() =>
    fetchJson<{ pairs: DexPair[] | null }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`),
  );
  return res.pairs ?? [];
}

export interface Candidate {
  chain: ChainKey;
  address: string;
  symbol: string;
  name: string;
}

/** Unique base tokens in search results whose symbol matches exactly. */
export function candidatesFromPairs(pairs: DexPair[], symbol: string, chains?: ChainKey[]): Candidate[] {
  const seen = new Map<string, Candidate>();
  for (const p of pairs) {
    const chain = chainByDexscreener(p.chainId);
    if (!chain || chain === 'solana') continue;
    if (chains && !chains.includes(chain)) continue;
    if (p.baseToken.symbol !== symbol) continue;
    const key = `${chain}:${p.baseToken.address.toLowerCase()}`;
    if (!seen.has(key)) seen.set(key, { chain, address: p.baseToken.address, symbol: p.baseToken.symbol, name: p.baseToken.name });
  }
  return [...seen.values()];
}

// ---------------------------------------------------------------- Jupiter (Solana)

export interface JupToken {
  id: string;
  symbol: string;
  name: string;
  decimals: number;
  isVerified?: boolean | null;
  tags?: string[] | null;
  mintAuthority?: string | null;
}

export async function jupiterSearch(q: string): Promise<JupToken[]> {
  return fetchJson<JupToken[]>(`https://lite-api.jup.ag/tokens/v2/search?query=${encodeURIComponent(q)}`, { retries: 4 });
}

/** Token metadata for up to 100 mints per request. */
export async function jupiterTokensByMint(mints: string[]): Promise<JupToken[]> {
  const out: JupToken[] = [];
  for (let i = 0; i < mints.length; i += 100) {
    out.push(...(await jupiterSearch(mints.slice(i, i + 100).join(','))));
  }
  return out;
}

export function solanaCandidates(tokens: JupToken[], symbol: string): (Candidate & { decimals: number; mintAuthority: string | null })[] {
  return tokens
    .filter((t) => t.symbol === symbol && t.isVerified)
    .map((t) => ({ chain: 'solana' as const, address: t.id, symbol: t.symbol, name: t.name, decimals: t.decimals, mintAuthority: t.mintAuthority ?? null }));
}

// ---------------------------------------------------------------- helpers

/** Canonical underlying ticker: uppercase, share-class dot/slash → dash (BRK.B → BRK-B). */
export function normalizeTicker(t: string): string {
  return t.trim().toUpperCase().replace(/[./]/g, '-');
}

export { isChainKey };
