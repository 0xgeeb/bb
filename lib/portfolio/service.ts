import { and, eq, inArray } from 'drizzle-orm';
import type { ChainKey, IssuerKey } from '@/lib/core';
import { referencePrices, tokenQuotes, tokens, underlyings, walletBalances, wallets, walletScans, type Db } from '@/lib/db';
import { buildPortfolio, type HoldingRow, type Portfolio } from './positions';
import { profileBasis } from './basis';
import { profileWallets, scanWallets, type ScanReport, type ScanWallet } from './scan';

export interface PortfolioResult extends Portfolio {
  /** Oldest successful scan across the profile's wallets and chains. */
  scannedAt: string | null;
  /** A background rescan is running; refetch shortly for fresher balances. */
  refreshing: boolean;
  /** Some wallets have never been scanned: positions are still filling in. */
  firstScan: boolean;
  /** Chains that failed on the last scan (balances shown may be stale). */
  scanErrors: { walletId: number; chain: string; error: string }[];
}

const DEFAULT_MAX_AGE_MS = 60_000;
const inflight = new Map<string, Promise<ScanReport>>();

/** Scans a profile's wallets, de-duplicating concurrent requests. */
export function scanProfile(db: Db, profileId: string): Promise<ScanReport> {
  let p = inflight.get(profileId);
  if (!p) {
    p = profileWallets(db, profileId)
      .then((ws) => scanWallets(db, ws))
      .finally(() => inflight.delete(profileId));
    inflight.set(profileId, p);
  }
  return p;
}

/**
 * Portfolio for a profile (stale-while-revalidate):
 * - wallets never scanned or balances older than maxAgeMs: answer from stored balances right away
 *   and scan in the background (chains are saved as they finish, so polling fills positions in)
 * - force: always rescan first
 */
export async function getPortfolio(db: Db, profileId: string, opts: { maxAgeMs?: number; force?: boolean } = {}): Promise<PortfolioResult> {
  const maxAge = opts.maxAgeMs ?? DEFAULT_MAX_AGE_MS;
  const ws = await db.select({ id: wallets.id }).from(wallets).where(eq(wallets.profileId, profileId));
  const walletIds = ws.map((w) => w.id);
  if (!walletIds.length) return { value: 0, dayChange: null, dayChangePct: null, positions: [], scannedAt: null, refreshing: false, firstScan: false, scanErrors: [] };

  let scans = await db.select().from(walletScans).where(inArray(walletScans.walletId, walletIds));
  const scannedWallets = new Set(scans.map((s) => s.walletId));
  const neverScanned = walletIds.some((id) => !scannedWallets.has(id));
  const oldest = scans.length ? Math.min(...scans.map((s) => s.scannedAt.getTime())) : 0;

  let refreshing = false;
  if (opts.force) {
    await scanProfile(db, profileId);
    scans = await db.select().from(walletScans).where(inArray(walletScans.walletId, walletIds));
  } else if (neverScanned || Date.now() - oldest > maxAge || inflight.has(profileId)) {
    refreshing = true;
    scanProfile(db, profileId).catch((e) => console.error('background scan failed', e));
  }

  const [rows, basis] = await Promise.all([loadHoldingRows(db, walletIds), profileBasis(db, profileId)]);
  const portfolio = buildPortfolio(rows);
  for (const p of portfolio.positions) {
    const b = basis.get(p.symbol);
    if (!b || b.shares <= 0 || p.shares <= 0) continue;
    // Shares bought elsewhere have no known cost; only the tracked part gets a return.
    const tracked = Math.min(b.shares, p.shares);
    const avgCost = b.cost / b.shares;
    const marketPerShare = p.value / p.shares;
    const totalReturn = tracked * (marketPerShare - avgCost);
    p.basis = { shares: tracked, avgCost, totalReturn, totalReturnPct: avgCost > 0 ? marketPerShare / avgCost - 1 : 0 };
  }
  const okTimes = scans.filter((s) => !s.error).map((s) => s.scannedAt.getTime());
  return {
    ...portfolio,
    scannedAt: okTimes.length ? new Date(Math.min(...okTimes)).toISOString() : null,
    refreshing,
    firstScan: !opts.force && neverScanned,
    scanErrors: scans.filter((s) => s.error).map((s) => ({ walletId: s.walletId, chain: s.chain, error: s.error! })),
  };
}

/** Rescans every wallet whose oldest chain scan is older than maxAgeMs. Used by the worker. */
export async function scanStaleWallets(db: Db, maxAgeMs: number): Promise<ScanReport & { wallets: number }> {
  const all = await db.select({ id: wallets.id, kind: wallets.kind, address: wallets.address }).from(wallets);
  if (!all.length) return { wallets: 0, scanned: 0, holdings: 0, errors: [] };
  const scans = await db.select().from(walletScans);
  const oldest = new Map<number, number>();
  for (const s of scans) oldest.set(s.walletId, Math.min(oldest.get(s.walletId) ?? Infinity, s.scannedAt.getTime()));
  const due = all.filter((w) => Date.now() - (oldest.get(w.id) ?? 0) > maxAgeMs);
  // The same address can be on several profiles (watch-only); scanWallets handles that per wallet row.
  const report = due.length ? await scanWallets(db, due as ScanWallet[]) : { scanned: 0, holdings: 0, errors: [] };
  return { wallets: due.length, ...report };
}

export async function loadHoldingRows(db: Db, walletIds: number[]): Promise<HoldingRow[]> {
  const rows = await db
    .select({
      walletId: walletBalances.walletId,
      tokenId: walletBalances.tokenId,
      raw: walletBalances.raw,
      shares: walletBalances.shares,
      underlying: tokens.underlying,
      issuer: tokens.issuer,
      chain: tokens.chain,
      tokenSymbol: tokens.symbol,
      tokenAddress: tokens.address,
      shareModel: tokens.shareModel,
      trust: tokens.trust,
      multiplier: tokenQuotes.multiplier,
      pricePerShare: tokenQuotes.pricePerShare,
      liquidityUsd: tokenQuotes.liquidityUsd,
      quotedAt: tokenQuotes.quotedAt,
      underlyingName: underlyings.name,
      logo: underlyings.logo,
      refPrice: referencePrices.price,
      refPreviousClose: referencePrices.previousClose,
      refMarketState: referencePrices.marketState,
    })
    .from(walletBalances)
    .innerJoin(tokens, eq(tokens.id, walletBalances.tokenId))
    .innerJoin(underlyings, eq(underlyings.symbol, tokens.underlying))
    .leftJoin(tokenQuotes, eq(tokenQuotes.tokenId, tokens.id))
    .leftJoin(referencePrices, eq(referencePrices.symbol, tokens.underlying))
    .where(and(inArray(walletBalances.walletId, walletIds)));
  return rows.map((r) => ({ ...r, issuer: r.issuer as IssuerKey, chain: r.chain as ChainKey }));
}
