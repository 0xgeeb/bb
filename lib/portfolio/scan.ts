import { and, eq, inArray } from 'drizzle-orm';
import { CHAIN_KEYS, CHAINS, type ChainKey } from '@/lib/core';
import { tokens, walletBalances, wallets, walletScans, type Db } from '@/lib/db';
import { discoverSolanaMints, listActiveTokens, type ActiveToken } from '@/lib/registry';
import { evmHoldings, solanaHoldings, type Holding } from './balances';

export interface ScanWallet {
  id: number;
  kind: 'evm' | 'solana';
  address: string;
}

export interface ScanReport {
  scanned: number;
  holdings: number;
  errors: { walletId: number; chain: ChainKey; error: string }[];
}

let tokenCache: { at: number; tokens: ActiveToken[] } | null = null;

async function activeTokens(db: Db): Promise<ActiveToken[]> {
  if (!tokenCache || Date.now() - tokenCache.at > 5 * 60_000) tokenCache = { at: Date.now(), tokens: await listActiveTokens(db) };
  return tokenCache.tokens;
}

/**
 * Reads every registry-token balance for the given wallets on every chain and
 * replaces the stored balances per (wallet, chain). A chain that fails keeps
 * its previous balances and records the error.
 */
export async function scanWallets(db: Db, ws: ScanWallet[]): Promise<ScanReport> {
  const all = await activeTokens(db);
  const byChain = new Map<ChainKey, ActiveToken[]>();
  for (const t of all) byChain.set(t.chain, [...(byChain.get(t.chain) ?? []), t]);

  const evmWallets = ws.filter((w) => w.kind === 'evm');
  const solWallets = ws.filter((w) => w.kind === 'solana');
  // One address can appear as several wallet rows (e.g. watched by two profiles): credit each.
  const walletsByOwner = new Map<string, ScanWallet[]>();
  for (const w of ws) {
    const key = `${w.kind}:${w.address.toLowerCase()}`;
    walletsByOwner.set(key, [...(walletsByOwner.get(key) ?? []), w]);
  }

  type ChainResult = { chain: ChainKey; walletIds: number[]; holdings: Holding[] | null; error: string | null };
  const jobs: Promise<ChainResult>[] = [];

  for (const chain of CHAIN_KEYS) {
    if (CHAINS[chain].kind !== 'evm' || !evmWallets.length) continue;
    jobs.push(
      evmHoldings(chain, [...new Set(evmWallets.map((w) => w.address.toLowerCase()))], byChain.get(chain) ?? [])
        .then((holdings) => ({ chain, walletIds: evmWallets.map((w) => w.id), holdings, error: null }))
        .catch((e) => ({ chain, walletIds: evmWallets.map((w) => w.id), holdings: null, error: errMsg(e) })),
    );
  }
  const solTokens = new Map((byChain.get('solana') ?? []).map((t) => [t.address, t]));
  for (const address of new Set(solWallets.map((w) => w.address))) {
    const ids = solWallets.filter((w) => w.address === address).map((w) => w.id);
    jobs.push(
      (async () => {
        const unlisted: string[] = [];
        const holdings = await solanaHoldings(address, solTokens, unlisted);
        if (!unlisted.length) return holdings;
        // Genuine stock tokens the registry doesn't list yet: add them and read the wallet again.
        const added = await discoverSolanaMints(db, unlisted).catch((e) => (console.error('wallet token discovery failed', e), []));
        if (!added.length) return holdings;
        tokenCache = null;
        for (const t of added) solTokens.set(t.address, t);
        return solanaHoldings(address, solTokens);
      })()
        .then((holdings) => ({ chain: 'solana' as const, walletIds: ids, holdings, error: null }))
        .catch((e) => ({ chain: 'solana' as const, walletIds: ids, holdings: null, error: errMsg(e) })),
    );
  }

  const report: ScanReport = { scanned: ws.length, holdings: 0, errors: [] };

  // Save each chain as soon as it's read, so a portfolio being polled fills in chain by chain.
  const save = (r: ChainResult) =>
    db.transaction(async (tx) => {
      const now = new Date();
      for (const walletId of r.walletIds) {
        await tx
          .insert(walletScans)
          .values({ walletId, chain: r.chain, scannedAt: now, error: r.error })
          .onConflictDoUpdate({ target: [walletScans.walletId, walletScans.chain], set: { scannedAt: now, error: r.error } });
        if (r.error) report.errors.push({ walletId, chain: r.chain, error: r.error });
      }
      if (!r.holdings) return;

      const chainTokenIds = tx.select({ id: tokens.id }).from(tokens).where(eq(tokens.chain, r.chain));
      await tx.delete(walletBalances).where(and(inArray(walletBalances.walletId, r.walletIds), inArray(walletBalances.tokenId, chainTokenIds)));

      const rows = r.holdings.flatMap((h) => {
        const kind = r.chain === 'solana' ? 'solana' : 'evm';
        return (walletsByOwner.get(`${kind}:${h.owner.toLowerCase()}`) ?? []).map((w) => ({ walletId: w.id, tokenId: h.tokenId, raw: h.raw.toString(), shares: h.shares, updatedAt: now }));
      });
      if (rows.length) await tx.insert(walletBalances).values(rows);
      report.holdings += rows.length;
    });

  await Promise.all(jobs.map((j) => j.then(save)));
  return report;
}

/** Wallets of a profile, as scan input. */
export async function profileWallets(db: Db, profileId: string): Promise<ScanWallet[]> {
  const rows = await db.select({ id: wallets.id, kind: wallets.kind, address: wallets.address }).from(wallets).where(eq(wallets.profileId, profileId));
  return rows as ScanWallet[];
}

function errMsg(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).split('\n')[0]!.slice(0, 300);
}
