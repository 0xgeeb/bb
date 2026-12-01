import { CHAINS, fetchJson, isChainKey, type ChainKey } from '@/lib/core';

const API = 'https://li.quest/v1';
const INTEGRATOR = 'bb';
export const LIFI_SOLANA_ID = 1151111081099710;
export const EVM_NATIVE = '0x0000000000000000000000000000000000000000';
export const SOL_NATIVE = '11111111111111111111111111111111';

export function lifiChainId(chain: ChainKey): number {
  return chain === 'solana' ? LIFI_SOLANA_ID : CHAINS[chain].chainId!;
}

export function chainFromLifiId(id: number): ChainKey | null {
  if (id === LIFI_SOLANA_ID) return 'solana';
  const hit = Object.values(CHAINS).find((c) => c.chainId === id);
  return hit && isChainKey(hit.key) ? hit.key : null;
}

export function nativeAddress(chain: ChainKey): string {
  return chain === 'solana' ? SOL_NATIVE : EVM_NATIVE;
}

export interface LifiToken {
  address: string;
  chainId: number;
  symbol: string;
  decimals: number;
  coinKey?: string;
  priceUSD?: string;
}

const STABLE_KEYS = ['USDC', 'USDT', 'USDG'] as const;

type TokenLists = { at: number; stables: Map<ChainKey, LifiToken[]>; natives: Map<ChainKey, LifiToken>; wrapped: Map<ChainKey, LifiToken> };
let tokenCache: TokenLists | null = null;

/** Stablecoins (USDC/USDT/USDG), native gas tokens and their wrapped versions (WETH, WBNB…) per chain, from LI.FI's token list (cached 6h). */
export async function lifiTokens(): Promise<TokenLists> {
  if (tokenCache && Date.now() - tokenCache.at < 6 * 3600_000) return tokenCache;
  const chains = Object.values(CHAINS).map((c) => lifiChainId(c.key));
  const res = await fetchJson<{ tokens: Record<string, LifiToken[]> }>(`${API}/tokens?chains=${chains.join(',')}`, { timeoutMs: 30_000 });
  const stables = new Map<ChainKey, LifiToken[]>();
  const natives = new Map<ChainKey, LifiToken>();
  const wrapped = new Map<ChainKey, LifiToken>();
  for (const [id, list] of Object.entries(res.tokens)) {
    const chain = chainFromLifiId(Number(id));
    if (!chain) continue;
    const native = nativeAddress(chain);
    // LI.FI can list several tokens with one coinKey; keep the first (its canonical pick).
    const seen = new Set<string>();
    const s: LifiToken[] = [];
    for (const t of list) {
      if (t.address === native) natives.set(chain, t);
      const key = t.coinKey as (typeof STABLE_KEYS)[number] | undefined;
      if (key && STABLE_KEYS.includes(key) && !seen.has(key)) {
        seen.add(key);
        s.push(t);
      }
    }
    // USDC first, then USDG, then USDT.
    s.sort((a, b) => ['USDC', 'USDG', 'USDT'].indexOf(a.coinKey!) - ['USDC', 'USDG', 'USDT'].indexOf(b.coinKey!));
    stables.set(chain, s);
    const n = natives.get(chain);
    const w = n && list.find((t) => t.symbol === `W${n.symbol}`);
    if (w) wrapped.set(chain, w);
  }
  tokenCache = { at: Date.now(), stables, natives, wrapped };
  return tokenCache;
}

export interface LifiCost {
  amount: string;
  amountUSD?: string;
  token: LifiToken;
  included?: boolean;
}

export interface LifiQuote {
  id: string;
  tool: string;
  toolDetails?: { name: string };
  action: { fromChainId: number; toChainId: number; fromToken: LifiToken; toToken: LifiToken; fromAmount: string; fromAddress: string; toAddress: string };
  estimate: {
    approvalAddress: string;
    toAmount: string;
    toAmountMin: string;
    fromAmountUSD?: string;
    toAmountUSD?: string;
    executionDuration: number;
    gasCosts?: LifiCost[];
    feeCosts?: LifiCost[];
  };
  transactionRequest?: { to?: string; data: string; value?: string; gasLimit?: string; gasPrice?: string; chainId?: number };
}

export interface QuoteParams {
  fromChain: ChainKey;
  toChain: ChainKey;
  fromToken: string;
  toToken: string;
  fromAmount: bigint;
  fromAddress: string;
  toAddress: string;
  slippage?: number;
}

export async function getQuote(p: QuoteParams): Promise<LifiQuote> {
  const q = new URLSearchParams({
    fromChain: String(lifiChainId(p.fromChain)),
    toChain: String(lifiChainId(p.toChain)),
    fromToken: p.fromToken,
    toToken: p.toToken,
    fromAmount: p.fromAmount.toString(),
    fromAddress: p.fromAddress,
    toAddress: p.toAddress,
    slippage: String(p.slippage ?? 0.005),
    integrator: INTEGRATOR,
  });
  return fetchJson<LifiQuote>(`${API}/quote?${q}`, { timeoutMs: 30_000, retries: 1 });
}

export type LifiStatus = 'NOT_FOUND' | 'INVALID' | 'PENDING' | 'DONE' | 'FAILED';

export interface LifiStatusResponse {
  status: LifiStatus;
  substatus?: string;
  substatusMessage?: string;
  receiving?: { txHash?: string; amount?: string; chainId?: number };
}

export async function getStatus(txHash: string, fromChain: ChainKey, toChain: ChainKey): Promise<LifiStatusResponse> {
  const q = new URLSearchParams({ txHash, fromChain: String(lifiChainId(fromChain)), toChain: String(lifiChainId(toChain)) });
  return fetchJson<LifiStatusResponse>(`${API}/status?${q}`, { retries: 1 });
}
