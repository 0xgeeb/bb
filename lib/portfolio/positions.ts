import { ISSUERS, premium, tokenCaveats, type Caveat, type ChainKey, type IssuerKey } from '@/lib/core';

/** One wrapper held in one wallet, with everything needed to value it. */
export interface HoldingRow {
  walletId: number;
  tokenId: number;
  underlying: string;
  issuer: IssuerKey;
  chain: ChainKey;
  tokenSymbol: string;
  tokenAddress: string;
  shareModel: string;
  trust: string;
  multiplier: number | null;
  raw: string;
  shares: number;
  /** On-chain price per share-equivalent, if quoted. */
  pricePerShare: number | null;
  liquidityUsd: number | null;
  quotedAt: Date | null;
  underlyingName: string | null;
  logo: string | null;
  /** Reference (NYSE/Nasdaq) latest price incl. extended hours. */
  refPrice: number | null;
  refPreviousClose: number | null;
  refMarketState: string | null;
}

export interface PositionHolding {
  walletId: number;
  tokenId: number;
  issuer: IssuerKey;
  issuerName: string;
  chain: ChainKey;
  symbol: string;
  address: string;
  shares: number;
  pricePerShare: number | null;
  value: number | null;
  premium: number | null;
  liquidityUsd: number | null;
  /** Share of this position's shares. */
  weight: number;
  caveats: Caveat[];
}

export interface Position {
  symbol: string;
  name: string | null;
  logo: string | null;
  shares: number;
  /** Market value: each holding at its on-chain price, falling back to the reference price. */
  value: number;
  /** Reference price (NYSE/Nasdaq). */
  price: number | null;
  previousClose: number | null;
  marketState: string | null;
  /** Value change since previous close, from the reference price move. */
  dayChange: number | null;
  dayChangePct: number | null;
  /** Share-weighted premium of what you hold vs the reference price. */
  premium: number | null;
  holdings: PositionHolding[];
  /** True if some holding had no price at all. */
  partiallyPriced: boolean;
  /** Cost basis for shares bought through bb (null if none). */
  basis: { shares: number; avgCost: number; totalReturn: number; totalReturnPct: number } | null;
}

export interface Portfolio {
  value: number;
  dayChange: number | null;
  dayChangePct: number | null;
  positions: Position[];
}

/** Groups wallet holdings into one position per underlying stock. Pure; easy to test. */
export function buildPortfolio(rows: HoldingRow[]): Portfolio {
  const groups = new Map<string, HoldingRow[]>();
  for (const r of rows) {
    if (!(r.shares > 0)) continue;
    groups.set(r.underlying, [...(groups.get(r.underlying) ?? []), r]);
  }

  const positions: Position[] = [];
  for (const [symbol, rs] of groups) {
    const first = rs[0]!;
    const ref = first.refPrice;
    const shares = rs.reduce((a, r) => a + r.shares, 0);

    let value = 0;
    let partiallyPriced = false;
    let premWeighted = 0;
    let premShares = 0;
    const holdings: PositionHolding[] = rs.map((r) => {
      const unit = r.pricePerShare ?? ref;
      const v = unit != null ? r.shares * unit : null;
      if (v == null) partiallyPriced = true;
      value += v ?? 0;
      const prem = r.pricePerShare != null && ref ? premium(r.pricePerShare, ref) : null;
      if (prem != null) {
        premWeighted += prem * r.shares;
        premShares += r.shares;
      }
      return {
        walletId: r.walletId,
        tokenId: r.tokenId,
        issuer: r.issuer,
        issuerName: ISSUERS[r.issuer]?.name ?? r.issuer,
        chain: r.chain,
        symbol: r.tokenSymbol,
        address: r.tokenAddress,
        shares: r.shares,
        pricePerShare: r.pricePerShare,
        value: v,
        premium: prem,
        liquidityUsd: r.liquidityUsd,
        weight: shares > 0 ? r.shares / shares : 0,
        caveats: tokenCaveats(r),
      };
    });
    holdings.sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || b.shares - a.shares);

    const pc = first.refPreviousClose;
    const dayChange = ref != null && pc ? shares * (ref - pc) : null;
    positions.push({
      symbol,
      name: first.underlyingName,
      logo: first.logo,
      shares,
      value,
      price: ref,
      previousClose: pc,
      marketState: first.refMarketState,
      dayChange,
      dayChangePct: ref != null && pc ? ref / pc - 1 : null,
      premium: premShares ? premWeighted / premShares : null,
      holdings,
      partiallyPriced,
      basis: null,
    });
  }
  positions.sort((a, b) => b.value - a.value || a.symbol.localeCompare(b.symbol));

  const value = positions.reduce((a, p) => a + p.value, 0);
  const changes = positions.filter((p) => p.dayChange != null);
  const dayChange = changes.length ? changes.reduce((a, p) => a + p.dayChange!, 0) : null;
  const prevValue = dayChange != null ? value - dayChange : null;
  return { value, dayChange, dayChangePct: dayChange != null && prevValue ? dayChange / prevValue : null, positions };
}
