import { and, eq, inArray } from 'drizzle-orm';
import { bigintToNumber, CHAINS, effectiveMultiplier, HttpError, ISSUERS, premium, throttled, type ChainKey, type IssuerKey, type ShareModel } from '@/lib/core';
import { referencePrices, tokenQuotes, tokens, walletBalances, wallets, type Db } from '@/lib/db';
import { MIN_LIQUIDITY_USD } from '@/lib/market/stocks';
import { getFunds, type Funds, type StableBalance } from './funds';
import { getQuote, lifiTokens, nativeAddress, type LifiCost, type LifiQuote, type LifiToken } from './lifi';

export type RouteTx =
  | { kind: 'evm'; chainId: number; to: string; data: string; value: string; gasLimit?: string; approval?: { token: string; spender: string; amount: string } }
  | { kind: 'solana'; data: string };

export interface Route {
  id: string;
  side: 'buy' | 'sell';
  underlying: string;
  tokenId: number;
  symbol: string;
  issuer: IssuerKey;
  issuerName: string;
  /** Chain the stock token lives on. */
  chain: ChainKey;
  from: { chain: ChainKey; symbol: string; token: string; owner: string; amount: string; decimals: number };
  to: { chain: ChainKey; symbol: string; token: string; owner: string; amount: string; amountMin: string; decimals: number };
  /** Share-equivalents bought or sold. */
  shares: number;
  /** USD spent (buy) or received (sell), before network fees. */
  usd: number;
  feesUsd: number;
  gasUsd: number;
  /**
   * Buys landing on another chain where the wallet has no gas: part of the amount is swapped into that chain's
   * native coin by a second, smaller transaction sent right after the trade, so the shares can be sold later.
   */
  gasTopUp: { usd: number; amount: string; decimals: number; symbol: string; tool: string; tx: RouteTx | null } | null;
  /** All-in price per share: (spend + gas) / shares for buys, (proceeds − gas) / shares for sells. */
  effectivePrice: number | null;
  /** effectivePrice vs Nasdaq/NYSE. */
  premium: number | null;
  durationSec: number;
  tool: string;
  feasible: boolean;
  /** Why it can't run as-is. */
  issues: string[];
  /** Runs, but worth knowing. */
  warnings: string[];
  tx: RouteTx | null;
}

export interface Plan {
  side: 'buy' | 'sell';
  underlying: string;
  referencePrice: number | null;
  routes: Route[];
  /** Index into routes of the recommended route, if any is feasible. */
  best: number | null;
  /** Spendable stablecoins in connected wallets (buys only). */
  funds?: { chain: ChainKey; symbol: string; usd: number }[];
}

interface TokenInfo {
  id: number;
  underlying: string;
  issuer: IssuerKey;
  chain: ChainKey;
  address: string;
  symbol: string;
  decimals: number;
  shareModel: ShareModel;
  multiplier: number | null;
  pricePerShare: number | null;
  liquidityUsd: number | null;
}

/** Routes considered per buy: deepest wrappers × at most two funding sources each. */
const MAX_WRAPPERS = 5;
/**
 * Stand-in addresses for quoting a chain the user has no wallet on yet, so the price shows before they connect one.
 * Routes quoted with them are never executable (no transaction is returned).
 */
const PLACEHOLDER = { evm: '0x000000000000000000000000000000000000dEaD', solana: '11111111111111111111111111111112' } as const;
/** USD of native coin added to cross-chain buys landing on a chain where the wallet has none (capped at 10% of the buy). */
const GAS_TOP_UP_USD: Partial<Record<ChainKey, number>> = { ethereum: 5 };
const DEFAULT_GAS_TOP_UP_USD = 1.5;
/** Ranking penalty for leaving shares on a chain where the wallet has no gas to sell later. */
const NO_EXIT_GAS_PENALTY = 0.002;

async function tokenInfo(db: Db, where: ReturnType<typeof eq>): Promise<TokenInfo[]> {
  const rows = await db
    .select({
      id: tokens.id,
      underlying: tokens.underlying,
      issuer: tokens.issuer,
      chain: tokens.chain,
      address: tokens.address,
      symbol: tokens.symbol,
      decimals: tokens.decimals,
      shareModel: tokens.shareModel,
      multiplier: tokenQuotes.multiplier,
      pricePerShare: tokenQuotes.pricePerShare,
      liquidityUsd: tokenQuotes.liquidityUsd,
    })
    .from(tokens)
    .leftJoin(tokenQuotes, eq(tokenQuotes.tokenId, tokens.id))
    .where(and(where, eq(tokens.active, true)));
  return rows as TokenInfo[];
}

async function connectedWallets(db: Db, profileId: string) {
  const ws = await db
    .select({ id: wallets.id, kind: wallets.kind, address: wallets.address })
    .from(wallets)
    .where(and(eq(wallets.profileId, profileId), eq(wallets.verified, true)));
  return ws as { id: number; kind: 'evm' | 'solana'; address: string }[];
}

const kindOf = (chain: ChainKey) => (CHAINS[chain].kind === 'solana' ? 'solana' : 'evm');
const sumUsd = (cs: LifiCost[] | undefined, pred: (c: LifiCost) => boolean = () => true) => (cs ?? []).filter(pred).reduce((a, c) => a + Number(c.amountUSD ?? 0), 0);

function toShares(raw: bigint, t: TokenInfo): number {
  return bigintToNumber(raw, t.decimals) * effectiveMultiplier(t.shareModel, t.multiplier);
}

function sharesToRaw(shares: number, t: TokenInfo): bigint {
  const units = shares / effectiveMultiplier(t.shareModel, t.multiplier);
  return BigInt(Math.floor(units * 10 ** Math.min(t.decimals, 15))) * 10n ** BigInt(Math.max(t.decimals - 15, 0));
}

function txFromQuote(q: LifiQuote, chain: ChainKey): RouteTx | null {
  const tr = q.transactionRequest;
  if (!tr) return null;
  if (chain === 'solana') return { kind: 'solana', data: tr.data };
  const fromToken = q.action.fromToken.address;
  return {
    kind: 'evm',
    chainId: CHAINS[chain].chainId!,
    to: tr.to!,
    data: tr.data,
    value: tr.value ?? '0x0',
    gasLimit: tr.gasLimit,
    approval: fromToken !== nativeAddress(chain) ? { token: fromToken, spender: q.estimate.approvalAddress, amount: q.action.fromAmount } : undefined,
  };
}

/** Native gas the source transaction needs, from the quote's gas estimate. */
function gasCheck(q: LifiQuote, chain: ChainKey, owner: string, funds: Funds): string | null {
  const native = nativeAddress(chain);
  const need = (q.estimate.gasCosts ?? []).filter((g) => g.token.address === native).reduce((a, g) => a + BigInt(g.amount), 0n);
  // Solana: keep room for a new token account's rent.
  const buffer = chain === 'solana' ? 3_000_000n : 0n;
  const have = funds.natives.find((n) => n.chain === chain && n.owner.toLowerCase() === owner.toLowerCase())?.raw ?? 0n;
  if (have >= (need * 12n) / 10n + buffer) return null;
  const sym = funds.natives.find((n) => n.chain === chain)?.symbol ?? CHAINS[chain].nativeSymbol;
  const amt = bigintToNumber((need * 12n) / 10n + buffer, chain === 'solana' ? 9 : 18);
  return `Needs about ${amt.toPrecision(2)} ${sym} on ${CHAINS[chain].name} for network fees.`;
}

function quoteError(e: unknown): string {
  if (e instanceof HttpError && (e.status === 404 || e.status === 400)) return 'No route available for this amount right now.';
  return 'Couldn’t get a price for this route.';
}

function baseRoute(side: 'buy' | 'sell', t: TokenInfo): Pick<Route, 'side' | 'underlying' | 'tokenId' | 'symbol' | 'issuer' | 'issuerName' | 'chain'> {
  return { side, underlying: t.underlying, tokenId: t.id, symbol: t.symbol, issuer: t.issuer, issuerName: ISSUERS[t.issuer]?.name ?? t.issuer, chain: t.chain };
}

function rank(routes: Route[]): number | null {
  const score = (r: Route) => {
    if (r.effectivePrice == null) return Infinity;
    const p = r.effectivePrice * (1 + (r.warnings.length ? NO_EXIT_GAS_PENALTY : 0));
    return r.side === 'buy' ? p : -p;
  };
  routes.sort((a, b) => Number(b.feasible) - Number(a.feasible) || score(a) - score(b));
  return routes[0]?.feasible ? 0 : null;
}

/** Plans a buy of `usd` dollars of `symbol`: quotes the deepest wrappers from the user's best funding sources. */
export async function planBuy(db: Db, profileId: string, rawSymbol: string, usd: number): Promise<Plan> {
  const symbol = rawSymbol.toUpperCase();
  const [ref] = await db.select({ price: referencePrices.price }).from(referencePrices).where(eq(referencePrices.symbol, symbol));
  const refPrice = ref?.price ?? null;
  const wrappers = (await tokenInfo(db, eq(tokens.underlying, symbol)))
    .filter((t) => (t.liquidityUsd ?? 0) >= MIN_LIQUIDITY_USD && t.pricePerShare != null)
    .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))
    .slice(0, MAX_WRAPPERS);

  const ws = await connectedWallets(db, profileId);
  const funds = await getFunds(ws);
  const { stables } = await lifiTokens();

  type Job = {
    t: TokenInfo;
    source: StableBalance | { chain: ChainKey; owner: string; token: LifiToken; raw: bigint; usd: number };
    toOwner: string;
    funded: boolean;
    /** No connected wallet of the wrapper's kind: quoted to a placeholder address for the price only. */
    needsWallet: boolean;
  };
  const jobs: Job[] = [];
  const routes: Route[] = [];

  for (const t of wrappers) {
    const own = ws.find((w) => w.kind === kindOf(t.chain))?.address;
    const needsWallet = !own;
    const toOwner = own ?? PLACEHOLDER[kindOf(t.chain)];
    const enough = funds.stables.filter((s) => s.usd >= usd * 1.001);
    const same = enough.find((s) => s.chain === t.chain && kindOf(s.chain) === kindOf(t.chain));
    const biggest = enough.find((s) => s !== same);
    if (same) jobs.push({ t, source: same, toOwner, funded: true, needsWallet });
    if (biggest) jobs.push({ t, source: biggest, toOwner, funded: true, needsWallet });
    if (!same && !biggest) {
      // No wallet can fund it: quote from the wrapper's own chain to show the price anyway.
      const token = stables.get(t.chain)?.[0];
      if (token) jobs.push({ t, source: { chain: t.chain, owner: toOwner, token, raw: 0n, usd: 0 }, toOwner, funded: false, needsWallet });
    }
  }

  const quoted = await throttled(
    jobs,
    async (j): Promise<Route> => {
      const units = (x: number) => BigInt(Math.round(x * 10 ** j.source.token.decimals));
      const exitGas = funds.natives.find((n) => n.chain === j.t.chain && n.owner.toLowerCase() === j.toOwner.toLowerCase());
      const noExitGas = !exitGas || exitGas.raw === 0n;
      try {
        // Landing on another chain with no gas there: swap a little of the amount into its native coin first.
        let gasTopUp: Route['gasTopUp'] = null;
        if (j.funded && !j.needsWallet && noExitGas && j.source.chain !== j.t.chain) {
          const topUpUsd = Math.min(GAS_TOP_UP_USD[j.t.chain] ?? DEFAULT_GAS_TOP_UP_USD, usd * 0.1);
          const native = (await lifiTokens()).natives.get(j.t.chain);
          const g = await getQuote({ fromChain: j.source.chain, toChain: j.t.chain, fromToken: j.source.token.address, toToken: nativeAddress(j.t.chain), fromAmount: units(topUpUsd), fromAddress: j.source.owner, toAddress: j.toOwner }).catch(() => null);
          const tx = g && txFromQuote(g, j.source.chain);
          if (g && tx) gasTopUp = { usd: topUpUsd, amount: g.estimate.toAmount, decimals: native?.decimals ?? 18, symbol: CHAINS[j.t.chain].nativeSymbol, tool: g.toolDetails?.name ?? g.tool, tx };
        }
        const tradeUsd = usd - (gasTopUp?.usd ?? 0);
        const fromAmount = units(tradeUsd);
        const q = await getQuote({ fromChain: j.source.chain, toChain: j.t.chain, fromToken: j.source.token.address, toToken: j.t.address, fromAmount, fromAddress: j.source.owner, toAddress: j.toOwner });
        const shares = toShares(BigInt(q.estimate.toAmount), j.t);
        const gasUsd = sumUsd(q.estimate.gasCosts);
        const feesUsd = sumUsd(q.estimate.feeCosts);
        const extraFees = sumUsd(q.estimate.feeCosts, (c) => c.included === false);
        const effectivePrice = shares > 0 ? (tradeUsd + gasUsd + extraFees) / shares : null;
        const issues: string[] = [];
        if (j.needsWallet) issues.push(`Connect a ${kindOf(j.t.chain) === 'solana' ? 'Solana' : 'EVM'} wallet to buy on ${CHAINS[j.t.chain].name}.`);
        if (!j.funded) issues.push(`Add at least $${usd.toLocaleString('en-US')} of ${j.source.token.symbol} to a connected wallet.`);
        const gas = gasCheck(q, j.source.chain, j.source.owner, funds);
        if (gas && j.funded) issues.push(gas);
        const warnings: string[] = [];
        if (!j.needsWallet && noExitGas && !gasTopUp) warnings.push(`You have no ${CHAINS[j.t.chain].nativeSymbol} on ${CHAINS[j.t.chain].name}, which you’ll need for fees when you sell.`);
        const shown = (owner: string) => (owner === PLACEHOLDER.evm || owner === PLACEHOLDER.solana ? '' : owner);
        return {
          id: q.id,
          ...baseRoute('buy', j.t),
          from: { chain: j.source.chain, symbol: j.source.token.symbol, token: j.source.token.address, owner: shown(j.source.owner), amount: fromAmount.toString(), decimals: j.source.token.decimals },
          to: { chain: j.t.chain, symbol: j.t.symbol, token: j.t.address, owner: shown(j.toOwner), amount: q.estimate.toAmount, amountMin: q.estimate.toAmountMin, decimals: j.t.decimals },
          shares,
          usd: tradeUsd,
          feesUsd,
          gasUsd,
          gasTopUp,
          effectivePrice,
          premium: effectivePrice != null && refPrice ? premium(effectivePrice, refPrice) : null,
          durationSec: q.estimate.executionDuration,
          tool: q.toolDetails?.name ?? q.tool,
          feasible: issues.length === 0,
          issues,
          warnings,
          tx: j.needsWallet ? null : txFromQuote(q, j.source.chain),
        };
      } catch (e) {
        return infeasibleRoute('buy', j.t, usd, [quoteError(e)], j.needsWallet ? undefined : j.source);
      }
    },
    { concurrency: 5 },
  );
  routes.push(...quoted);
  const best = rank(routes);
  return { side: 'buy', underlying: symbol, referencePrice: refPrice, routes, best, funds: funds.stables.map((s) => ({ chain: s.chain, symbol: s.token.symbol, usd: s.usd })) };
}

/** Plans selling `shares` (or everything) of one wrapper held in one connected wallet, into a stablecoin on the same chain. */
export async function planSell(db: Db, profileId: string, tokenId: number, walletId: number, shares: number | 'all'): Promise<Plan> {
  const [t] = await tokenInfo(db, eq(tokens.id, tokenId));
  if (!t) throw new Error('Unknown token');
  const [ref] = await db.select({ price: referencePrices.price }).from(referencePrices).where(eq(referencePrices.symbol, t.underlying));
  const refPrice = ref?.price ?? null;
  const ws = await connectedWallets(db, profileId);
  const w = ws.find((x) => x.id === walletId);
  const plan = (routes: Route[]): Plan => ({ side: 'sell', underlying: t.underlying, referencePrice: refPrice, routes, best: rank(routes) });
  if (!w) return plan([infeasibleRoute('sell', t, 0, ['Only connected wallets can sell. Watched addresses are read-only.'])]);

  const [bal] = await db
    .select({ raw: walletBalances.raw })
    .from(walletBalances)
    .where(and(eq(walletBalances.walletId, walletId), inArray(walletBalances.tokenId, [tokenId])));
  const held = BigInt(bal?.raw ?? '0');
  const raw = shares === 'all' ? held : sharesToRaw(shares, t) > held ? held : sharesToRaw(shares, t);
  if (raw <= 0n) return plan([infeasibleRoute('sell', t, 0, ['This wallet holds none of this token.'])]);

  const stable = (await lifiTokens()).stables.get(t.chain)?.[0];
  if (!stable) return plan([infeasibleRoute('sell', t, 0, [`No stablecoin to sell into on ${CHAINS[t.chain].name}.`])]);
  const funds = await getFunds([w]);
  const sellShares = toShares(raw, t);

  try {
    const q = await getQuote({ fromChain: t.chain, toChain: t.chain, fromToken: t.address, toToken: stable.address, fromAmount: raw, fromAddress: w.address, toAddress: w.address });
    const proceeds = bigintToNumber(BigInt(q.estimate.toAmount), stable.decimals);
    const gasUsd = sumUsd(q.estimate.gasCosts);
    const issues: string[] = [];
    const gas = gasCheck(q, t.chain, w.address, funds);
    if (gas) issues.push(gas);
    const effectivePrice = sellShares > 0 ? (proceeds - gasUsd) / sellShares : null;
    return plan([
      {
        id: q.id,
        ...baseRoute('sell', t),
        from: { chain: t.chain, symbol: t.symbol, token: t.address, owner: w.address, amount: raw.toString(), decimals: t.decimals },
        to: { chain: t.chain, symbol: stable.symbol, token: stable.address, owner: w.address, amount: q.estimate.toAmount, amountMin: q.estimate.toAmountMin, decimals: stable.decimals },
        shares: sellShares,
        usd: proceeds,
        feesUsd: sumUsd(q.estimate.feeCosts),
        gasUsd,
        gasTopUp: null,
        effectivePrice,
        premium: effectivePrice != null && refPrice ? premium(effectivePrice, refPrice) : null,
        durationSec: q.estimate.executionDuration,
        tool: q.toolDetails?.name ?? q.tool,
        feasible: issues.length === 0,
        issues,
        warnings: [],
        tx: txFromQuote(q, t.chain),
      },
    ]);
  } catch (e) {
    return plan([infeasibleRoute('sell', t, 0, [quoteError(e)])]);
  }
}

function infeasibleRoute(side: 'buy' | 'sell', t: TokenInfo, usd: number, issues: string[], source?: { chain: ChainKey; owner: string; token: LifiToken }): Route {
  return {
    id: `${side}-${t.id}-${source?.chain ?? 'none'}`,
    ...baseRoute(side, t),
    from: source
      ? { chain: source.chain, symbol: source.token.symbol, token: source.token.address, owner: source.owner, amount: '0', decimals: source.token.decimals }
      : { chain: t.chain, symbol: '', token: '', owner: '', amount: '0', decimals: 0 },
    to: { chain: t.chain, symbol: t.symbol, token: t.address, owner: '', amount: '0', amountMin: '0', decimals: t.decimals },
    shares: 0,
    usd,
    feesUsd: 0,
    gasUsd: 0,
    gasTopUp: null,
    effectivePrice: null,
    premium: null,
    durationSec: 0,
    tool: '',
    feasible: false,
    issues,
    warnings: [],
    tx: null,
  };
}
