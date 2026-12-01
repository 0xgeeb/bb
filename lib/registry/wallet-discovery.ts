import { and, eq, inArray, isNotNull } from 'drizzle-orm';
import { fetchJson, rpcUrl, type IssuerKey, type ShareModel, type TrustLevel } from '@/lib/core';
import { tokens, underlyings, type Db } from '@/lib/db';
import { solanaFingerprint } from './onchain.ts';
import { normalizeTicker } from './sources.ts';
import type { ActiveToken } from './queries.ts';

/**
 * Finds genuine stock tokens in a wallet that the registry doesn't list yet. Solana only: the public RPC lists every
 * token account an owner has, while EVM wallets would need an indexer to list unknown tokens.
 *
 * A mint is added when its mint authority is one an issuer already mints with (the same check discovery uses), and
 * its on-chain metadata names a stock bb knows.
 */

/** Suffix each issuer puts after the ticker on Solana. */
const SUFFIX: Partial<Record<IssuerKey, RegExp>> = { xstocks: /x$/, ondo: /on$/ };

interface Issuer {
  issuer: IssuerKey;
  shareModel: ShareModel;
  trust: TrustLevel;
}

let authorities: { at: number; map: Map<string, Issuer> } | null = null;
/** Mints already checked and not added, so each scan doesn't look them up again. */
const rejected = new Map<string, number>();
const DAY = 86_400_000;

/** Mint authority → issuer, from the registry's Solana tokens (refreshed daily). */
async function issuerAuthorities(db: Db): Promise<Map<string, Issuer>> {
  if (authorities && Date.now() - authorities.at < DAY) return authorities.map;
  const map = new Map<string, Issuer>();
  const stored = await db
    .selectDistinct({ issuer: tokens.issuer, fp: tokens.fingerprint, shareModel: tokens.shareModel, trust: tokens.trust })
    .from(tokens)
    .where(and(eq(tokens.chain, 'solana'), eq(tokens.active, true), isNotNull(tokens.fingerprint)));
  for (const s of stored) map.set(s.fp!, { issuer: s.issuer as IssuerKey, shareModel: s.shareModel as ShareModel, trust: s.trust as TrustLevel });
  // Issuers listed from their own token list carry no fingerprint (xStocks): read it from one of their listed mints.
  const known = new Set([...map.values()].map((i) => i.issuer));
  const others = await db
    .selectDistinctOn([tokens.issuer], { issuer: tokens.issuer, address: tokens.address, shareModel: tokens.shareModel })
    .from(tokens)
    .where(and(eq(tokens.chain, 'solana'), eq(tokens.active, true), eq(tokens.trust, 'official')));
  for (const o of others) {
    if (known.has(o.issuer as IssuerKey)) continue;
    const fp = await solanaFingerprint(o.address).catch(() => null);
    // Matching the authority of an issuer-listed token: verified on-chain.
    if (fp) map.set(fp, { issuer: o.issuer as IssuerKey, shareModel: o.shareModel as ShareModel, trust: 'fingerprint' });
  }
  authorities = { at: Date.now(), map };
  return map;
}

interface MintAccount {
  owner: string;
  data: {
    parsed?: {
      info: {
        mintAuthority: string | null;
        decimals: number;
        extensions?: { extension: string; state: { name?: string; symbol?: string } }[];
      };
    };
  };
}

/** Checks unlisted mints held in a wallet and adds the genuine ones. Returns the tokens added. */
export async function discoverSolanaMints(db: Db, mints: string[]): Promise<ActiveToken[]> {
  const fresh = [...new Set(mints)].filter((m) => Date.now() - (rejected.get(m) ?? 0) > DAY);
  if (!fresh.length) return [];
  // Listed but inactive tokens aren't re-added here; the registry sync decides those.
  const listed = new Set((await db.select({ a: tokens.address }).from(tokens).where(and(eq(tokens.chain, 'solana'), inArray(tokens.address, fresh)))).map((r) => r.a));
  const candidates = fresh.filter((m) => !listed.has(m));
  if (!candidates.length) return [];

  const issuers = await issuerAuthorities(db);
  const res = await fetchJson<{ result?: { value: (MintAccount | null)[] } }>(rpcUrl('solana'), {
    body: { jsonrpc: '2.0', id: 1, method: 'getMultipleAccounts', params: [candidates.slice(0, 100), { encoding: 'jsonParsed' }] },
  });
  const found: { mint: string; issuer: Issuer; underlying: string; symbol: string; name: string; decimals: number; fp: string }[] = [];
  (res.result?.value ?? []).forEach((acc, i) => {
    const mint = candidates[i]!;
    const info = acc?.data.parsed?.info;
    const issuer = info?.mintAuthority ? issuers.get(`mintAuthority:${info.mintAuthority}`) : undefined;
    const meta = info?.extensions?.find((e) => e.extension === 'tokenMetadata')?.state;
    const suffix = issuer && SUFFIX[issuer.issuer];
    if (!info || !issuer || !meta?.symbol || !suffix || !suffix.test(meta.symbol)) {
      rejected.set(mint, Date.now());
      return;
    }
    found.push({ mint, issuer, underlying: normalizeTicker(meta.symbol.replace(suffix, '')), symbol: meta.symbol, name: meta.name ?? meta.symbol, decimals: info.decimals, fp: `mintAuthority:${info.mintAuthority}` });
  });
  if (!found.length) return [];

  // Only stocks bb already knows (tokens reference an underlying with its name and logo).
  const knownStocks = new Set((await db.select({ s: underlyings.symbol }).from(underlyings).where(inArray(underlyings.symbol, found.map((f) => f.underlying)))).map((r) => r.s));
  const rows = found.filter((f) => {
    if (knownStocks.has(f.underlying)) return true;
    rejected.set(f.mint, Date.now());
    return false;
  });
  if (!rows.length) return [];
  const inserted = await db
    .insert(tokens)
    .values(
      rows.map((f) => ({
        underlying: f.underlying,
        issuer: f.issuer.issuer,
        chain: 'solana',
        address: f.mint,
        symbol: f.symbol,
        name: f.name,
        decimals: f.decimals,
        shareModel: f.issuer.shareModel,
        trust: f.issuer.trust,
        source: 'wallet',
        fingerprint: f.fp,
      })),
    )
    .onConflictDoNothing()
    .returning();
  return inserted.map((t) => ({ id: t.id, underlying: t.underlying, issuer: t.issuer as IssuerKey, chain: 'solana', address: t.address, symbol: t.symbol, decimals: t.decimals, shareModel: t.shareModel as ShareModel }));
}
