import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { CHAINS, ISSUERS, premium, tokenCaveats, type Caveat, type ChainKey, type Issuer, type IssuerKey, type TrustLevel } from '@/lib/core';
import { referencePrices, tokenQuotes, tokens, underlyings, type Db } from '@/lib/db';

export interface Wrapper {
  tokenId: number;
  issuer: IssuerKey;
  issuerName: string;
  chain: ChainKey;
  chainName: string;
  symbol: string;
  address: string;
  explorerUrl: string;
  trust: TrustLevel;
  /** How its shares, price or identity are known, when that needs saying. */
  caveats: Caveat[];
  pricePerShare: number | null;
  premium: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  quotedAt: string | null;
}

export interface Reference {
  price: number;
  regularPrice: number | null;
  previousClose: number | null;
  marketState: string | null;
  marketTime: string | null;
}

export interface StockDetail {
  symbol: string;
  name: string | null;
  exchange: string | null;
  logo: string | null;
  reference: Reference | null;
  /** Every registry deployment, liquid ones first. */
  wrappers: Wrapper[];
  /** Cheapest wrapper vs the reference price among those with real liquidity. */
  bestWrapperId: number | null;
  /** "What you own" facts for each issuer present. */
  issuers: Issuer[];
}

/** Minimum pool liquidity for a wrapper to count as buyable at its quoted price. */
export const MIN_LIQUIDITY_USD = 10_000;

export { tokenExplorerUrl } from './explorer';
import { tokenExplorerUrl } from './explorer';

export async function getStock(db: Db, rawSymbol: string): Promise<StockDetail | null> {
  const symbol = rawSymbol.toUpperCase();
  const [u] = await db.select().from(underlyings).where(eq(underlyings.symbol, symbol));
  if (!u) return null;
  const [ref] = await db.select().from(referencePrices).where(eq(referencePrices.symbol, symbol));

  const rows = await db
    .select({
      tokenId: tokens.id,
      issuer: tokens.issuer,
      chain: tokens.chain,
      symbol: tokens.symbol,
      address: tokens.address,
      trust: tokens.trust,
      shareModel: tokens.shareModel,
      multiplier: tokenQuotes.multiplier,
      pricePerShare: tokenQuotes.pricePerShare,
      liquidityUsd: tokenQuotes.liquidityUsd,
      volume24hUsd: tokenQuotes.volume24hUsd,
      quotedAt: tokenQuotes.quotedAt,
    })
    .from(tokens)
    .leftJoin(tokenQuotes, eq(tokenQuotes.tokenId, tokens.id))
    .where(and(eq(tokens.underlying, symbol), eq(tokens.active, true)));

  const wrappers: Wrapper[] = rows
    .map((r) => {
      const chain = r.chain as ChainKey;
      const issuer = r.issuer as IssuerKey;
      return {
        tokenId: r.tokenId,
        issuer,
        issuerName: ISSUERS[issuer]?.name ?? issuer,
        chain,
        chainName: CHAINS[chain]?.name ?? chain,
        symbol: r.symbol,
        address: r.address,
        explorerUrl: tokenExplorerUrl(chain, r.address),
        trust: r.trust as TrustLevel,
        caveats: tokenCaveats(r),
        pricePerShare: r.pricePerShare,
        premium: r.pricePerShare != null && ref ? premium(r.pricePerShare, ref.price) : null,
        liquidityUsd: r.liquidityUsd,
        volume24hUsd: r.volume24hUsd,
        quotedAt: r.quotedAt?.toISOString() ?? null,
      };
    })
    .sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1) || a.issuer.localeCompare(b.issuer) || a.chainName.localeCompare(b.chainName));

  const buyable = wrappers.filter((w) => (w.liquidityUsd ?? 0) >= MIN_LIQUIDITY_USD && w.pricePerShare != null);
  const best = buyable.reduce<Wrapper | null>((a, w) => (!a || w.pricePerShare! < a.pricePerShare! ? w : a), null);

  return {
    symbol,
    name: u.name,
    exchange: u.exchange,
    logo: u.logo,
    reference: ref
      ? { price: ref.price, regularPrice: ref.regularPrice, previousClose: ref.previousClose, marketState: ref.marketState, marketTime: ref.marketTime?.toISOString() ?? null }
      : null,
    wrappers,
    bestWrapperId: best?.tokenId ?? null,
    issuers: [...new Set(wrappers.map((w) => w.issuer))].map((i) => ISSUERS[i]).filter(Boolean),
  };
}

export interface StockSummary {
  symbol: string;
  name: string | null;
  price: number | null;
  changePct: number | null;
  liquidityUsd: number;
  wrappers: number;
}

const liquiditySum = sql<number>`coalesce(sum(${tokenQuotes.liquidityUsd}), 0)`.mapWith(Number);
const wrapperCount = sql<number>`count(distinct ${tokens.id})`.mapWith(Number);

function summarize(r: { symbol: string; name: string | null; price: number | null; previousClose: number | null; liquidityUsd: number; wrappers: number }): StockSummary {
  return {
    symbol: r.symbol,
    name: r.name,
    price: r.price,
    changePct: r.price != null && r.previousClose ? r.price / r.previousClose - 1 : null,
    liquidityUsd: r.liquidityUsd,
    wrappers: r.wrappers,
  };
}

function summaryQuery(db: Db) {
  return db
    .select({
      symbol: underlyings.symbol,
      name: underlyings.name,
      price: referencePrices.price,
      previousClose: referencePrices.previousClose,
      liquidityUsd: liquiditySum,
      wrappers: wrapperCount,
    })
    .from(underlyings)
    .innerJoin(tokens, and(eq(tokens.underlying, underlyings.symbol), eq(tokens.active, true)))
    .leftJoin(tokenQuotes, eq(tokenQuotes.tokenId, tokens.id))
    .leftJoin(referencePrices, eq(referencePrices.symbol, underlyings.symbol))
    .groupBy(underlyings.symbol, underlyings.name, referencePrices.price, referencePrices.previousClose);
}

/** Search by ticker or company name. Exact ticker first, then prefix, then name; ties by on-chain liquidity. */
export async function searchStocks(db: Db, q: string, limit = 8): Promise<StockSummary[]> {
  const term = q.trim().replace(/[%_]/g, '');
  if (!term) return topStocks(db, limit);
  const upper = term.toUpperCase();
  // Exact ticker first; then ticker or name prefixes together (so "app" finds Apple before thinly traded APPF); then name contains.
  const rank = sql`case when ${underlyings.symbol} = ${upper} then 0 when ${underlyings.symbol} like ${upper + '%'} or ${underlyings.name} ilike ${term + '%'} then 1 else 2 end`;
  const rows = await summaryQuery(db)
    .where(or(ilike(underlyings.symbol, `${term}%`), ilike(underlyings.name, `%${term}%`)))
    .orderBy(rank, desc(liquiditySum), underlyings.symbol)
    .limit(limit);
  return rows.map(summarize);
}

/** Stocks with the deepest on-chain liquidity across all wrappers. */
export async function topStocks(db: Db, limit = 10): Promise<StockSummary[]> {
  const rows = await summaryQuery(db).orderBy(desc(liquiditySum)).limit(limit);
  return rows.map(summarize);
}
