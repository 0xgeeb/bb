import { eq } from 'drizzle-orm';
import { wallets, type Db } from '@/lib/db';
import type { WalletKind } from '@/lib/auth/signature';
import { buildPortfolio, type HoldingRow } from './positions';
import { loadHoldingRows } from './service';

export interface LeaderboardEntry {
  rank: number;
  profileId: string;
  value: number;
  dayChangePct: number | null;
  /** The profile's signed wallets, the one holding the most first. */
  wallets: { kind: WalletKind; address: string }[];
  /** Largest positions, by value. */
  top: { symbol: string; logo: string | null; value: number }[];
  stocks: number;
}

export interface VerifiedWallet {
  id: number;
  profileId: string;
  kind: WalletKind;
  address: string;
}

/**
 * Ranks profiles by the value of the tokenized stocks in their signed wallets. Only wallets passed in count, so
 * callers pass verified wallets only: watch-only addresses must never rank or credit a profile. Pure.
 */
export function rankProfiles(ws: VerifiedWallet[], rows: HoldingRow[], limit = 100): LeaderboardEntry[] {
  const byWallet = new Map(ws.map((w) => [w.id, w]));
  const byProfile = new Map<string, HoldingRow[]>();
  for (const r of rows) {
    const w = byWallet.get(r.walletId);
    if (!w) continue;
    byProfile.set(w.profileId, [...(byProfile.get(w.profileId) ?? []), r]);
  }

  const entries: Omit<LeaderboardEntry, 'rank'>[] = [];
  for (const [profileId, prs] of byProfile) {
    const p = buildPortfolio(prs);
    if (!(p.value > 0)) continue;
    const walletValue = new Map<number, number>();
    for (const pos of p.positions) for (const h of pos.holdings) walletValue.set(h.walletId, (walletValue.get(h.walletId) ?? 0) + (h.value ?? 0));
    const own = ws.filter((w) => w.profileId === profileId).sort((a, b) => (walletValue.get(b.id) ?? 0) - (walletValue.get(a.id) ?? 0));
    entries.push({
      profileId,
      value: p.value,
      dayChangePct: p.dayChangePct,
      wallets: own.map((w) => ({ kind: w.kind, address: w.address })),
      top: [...p.positions].sort((a, b) => b.value - a.value).slice(0, 3).map((x) => ({ symbol: x.symbol, logo: x.logo, value: x.value })),
      stocks: p.positions.length,
    });
  }
  entries.sort((a, b) => b.value - a.value || a.profileId.localeCompare(b.profileId));
  return entries.slice(0, limit).map((e, i) => ({ rank: i + 1, ...e }));
}

const CACHE_MS = 60_000;
let cached: { at: number; entries: LeaderboardEntry[] } | null = null;

/** The full ranking from stored balances (the worker keeps them fresh), cached for a minute. */
export async function leaderboard(db: Db, opts: { fresh?: boolean } = {}): Promise<LeaderboardEntry[]> {
  if (!opts.fresh && cached && Date.now() - cached.at < CACHE_MS) return cached.entries;
  const ws = (await db
    .select({ id: wallets.id, profileId: wallets.profileId, kind: wallets.kind, address: wallets.address })
    .from(wallets)
    .where(eq(wallets.verified, true))) as VerifiedWallet[];
  const entries = ws.length ? rankProfiles(ws, await loadHoldingRows(db, ws.map((w) => w.id)), Infinity) : [];
  cached = { at: Date.now(), entries };
  return entries;
}
