import { CHAINS, normalizeAddress, throttled, type ChainKey, type IssuerKey, type TokenRecord, type UnderlyingRecord } from '@/lib/core';
import { ANCHORS, SEEDS, type Anchor } from './anchors.ts';
import { erc20Meta, fingerprint, mintsByAuthority } from './onchain.ts';
import {
  candidatesFromPairs,
  coinbaseUnderlying,
  dexscreenerSearch,
  fetchCoinbaseStocks,
  fetchXStocks,
  jupiterSearch,
  jupiterTokensByMint,
  normalizeTicker,
  solanaCandidates,
  type Candidate,
} from './sources.ts';

export interface SyncOptions {
  /** Restrict discovery to these underlyings (useful in dev). */
  tickers?: string[];
  /** Skip DexScreener/Jupiter discovery; only official lists + seeds. */
  skipDiscovery?: boolean;
  /**
   * Only run search-based discovery for one slice of the ticker universe
   * (e.g. {index: 0, of: 4}). Lets the worker cover everything over several
   * runs while keeping each run short.
   */
  slice?: { index: number; of: number };
  log?: (msg: string) => void;
}

export interface SyncResult {
  underlyings: UnderlyingRecord[];
  tokens: TokenRecord[];
  rejected: { chain: ChainKey; address: string; reason: string }[];
  errors: string[];
}

interface ResolvedAnchor extends Anchor {
  fp: string;
}

const anchorKey = (issuer: IssuerKey, chain: ChainKey) => `${issuer}:${chain}`;

export async function collectRegistry(opts: SyncOptions = {}): Promise<SyncResult> {
  const log = opts.log ?? (() => {});
  const errors: string[] = [];
  const rejected: SyncResult['rejected'] = [];
  const tokens = new Map<string, TokenRecord>();
  const underlyings = new Map<string, UnderlyingRecord>();
  const wanted = opts.tickers?.map(normalizeTicker);
  const inScope = (t: string) => !wanted || wanted.includes(t);

  const addUnderlying = (u: UnderlyingRecord) => {
    const prev = underlyings.get(u.symbol);
    underlyings.set(u.symbol, {
      symbol: u.symbol,
      name: prev?.name ?? u.name,
      isin: prev?.isin ?? u.isin,
      exchange: prev?.exchange ?? u.exchange,
      logo: prev?.logo ?? u.logo,
    });
  };
  const addToken = (t: TokenRecord) => {
    const address = normalizeAddress(t.chain, t.address);
    const key = `${t.chain}:${address}`;
    const prev = tokens.get(key);
    // Prefer the most trusted source if a token is reported twice.
    if (prev && trustRank(prev.trust) >= trustRank(t.trust)) return;
    tokens.set(key, { ...t, address });
    if (!underlyings.has(t.underlying)) addUnderlying({ symbol: t.underlying, name: null, isin: null, exchange: null, logo: null });
  };

  // 1. Anchors
  const anchors = new Map<string, ResolvedAnchor>();
  await throttled(ANCHORS, async (a) => {
    try {
      const fp = await fingerprint(a.chain, a.address);
      if (!fp) throw new Error('no fingerprint');
      anchors.set(anchorKey(a.issuer, a.chain), { ...a, fp });
    } catch (e) {
      errors.push(`anchor ${a.issuer}/${a.chain}: ${msg(e)}`);
    }
  });
  log(`anchors resolved: ${anchors.size}/${ANCHORS.length}`);

  // 2. xStocks official list
  try {
    const xs = await fetchXStocks();
    for (const t of xs) {
      if (!inScope(t.underlying.symbol)) continue;
      addUnderlying(t.underlying);
      addToken({
        underlying: t.underlying.symbol,
        issuer: 'xstocks',
        chain: t.chain,
        address: t.address,
        symbol: t.symbol,
        name: t.name,
        decimals: t.decimals,
        shareModel: t.shareModel,
        trust: 'official',
        source: 'api.xstocks.fi',
        fingerprint: null,
      });
    }
    log(`xstocks: ${xs.length} deployments`);
  } catch (e) {
    errors.push(`xstocks: ${msg(e)}`);
  }

  // 2b. Coinbase official list (Base). Tokens use the same uiMultiplier() share ratio as Robinhood and bStocks.
  try {
    const cb = await fetchCoinbaseStocks();
    for (const t of cb) {
      const underlying = coinbaseUnderlying(t.symbol);
      if (!inScope(underlying)) continue;
      addUnderlying({ symbol: underlying, name: t.name, isin: t.isin, exchange: null, logo: t.icon_url });
      addToken({
        underlying,
        issuer: 'coinbase',
        chain: 'base',
        address: t.contract_address,
        symbol: t.symbol,
        name: t.name,
        decimals: t.decimals,
        shareModel: 'ui_multiplier',
        trust: 'official',
        source: 'api.coinbase.com',
        fingerprint: null,
      });
    }
    log(`coinbase: ${cb.length} tokens`);
  } catch (e) {
    errors.push(`coinbase: ${msg(e)}`);
  }

  // Verifies an EVM candidate against its issuer anchor and adds it.
  const verifyEvm = async (issuer: IssuerKey, c: Candidate, underlying: string, source: string, trustOverride?: TokenRecord['trust']) => {
    const anchor = anchors.get(anchorKey(issuer, c.chain));
    if (!anchor) return;
    if (tokens.has(`${c.chain}:${normalizeAddress(c.chain, c.address)}`)) return;
    try {
      const fp = await fingerprint(c.chain, c.address);
      if (fp !== anchor.fp) {
        rejected.push({ chain: c.chain, address: c.address, reason: `${issuer} fingerprint mismatch (${fp})` });
        return;
      }
      const meta = await erc20Meta(c.chain, c.address);
      addToken({
        underlying,
        issuer,
        chain: c.chain,
        address: c.address,
        symbol: meta.symbol,
        name: meta.name,
        decimals: meta.decimals,
        shareModel: anchor.shareModel,
        trust: trustOverride ?? anchor.trust,
        source,
        fingerprint: fp,
      });
    } catch (e) {
      errors.push(`verify ${issuer} ${c.chain}:${c.address}: ${msg(e)}`);
    }
  };

  // 3. Seeds (explicitly listed addresses, still fingerprint-checked)
  await throttled(
    SEEDS.filter((s) => inScope(s.underlying)),
    (s) => verifyEvm(s.issuer, { chain: s.chain, address: s.address, symbol: '', name: '' }, s.underlying, s.source, s.trust),
    { concurrency: 4 },
  );

  if (opts.skipDiscovery) return finish();

  // 4. Discovery across the known universe of tickers
  const universe = [...new Set([...underlyings.keys(), ...(wanted ?? [])])]
    .sort()
    .filter((t) => !opts.slice || hashString(t) % opts.slice.of === opts.slice.index);
  log(`discovery over ${universe.length} tickers`);
  const ondoEvmChains = ANCHORS.filter((a) => a.issuer === 'ondo' && CHAINS[a.chain].kind === 'evm').map((a) => a.chain);
  const ondoSol = anchors.get(anchorKey('ondo', 'solana'));

  const dexJobs: { q: string; run: (pairs: Awaited<ReturnType<typeof dexscreenerSearch>>) => Promise<void> }[] = [];
  for (const t of universe) {
    const sym = t.replace(/-/g, '.');
    dexJobs.push({
      q: `${sym}on`,
      run: async (pairs) => {
        for (const c of candidatesFromPairs(pairs, `${sym}on`, ondoEvmChains)) await verifyEvm('ondo', c, t, 'dexscreener');
      },
    });
    dexJobs.push({
      q: `${sym}B`,
      run: async (pairs) => {
        for (const c of candidatesFromPairs(pairs, `${sym}B`, ['bsc'])) await verifyEvm('bstocks', c, t, 'dexscreener');
      },
    });
    dexJobs.push({
      q: `${sym} Robinhood`,
      run: async (pairs) => {
        for (const c of candidatesFromPairs(pairs, sym, ['robinhood'])) await verifyEvm('robinhood', c, t, 'dexscreener');
      },
    });
  }

  // Ondo on Solana: enumerate mints by authority when the RPC allows it (e.g. Helius); otherwise search Jupiter per ticker.
  let solJobs = ondoSol ? universe : [];
  if (ondoSol) {
    try {
      const authority = ondoSol.fp.replace('mintAuthority:', '');
      const mints = await mintsByAuthority(authority);
      const meta = await jupiterTokensByMint(mints);
      for (const m of meta) {
        const underlying = normalizeTicker(m.symbol.replace(/on$/, ''));
        if (!inScope(underlying)) continue;
        addToken({
          underlying,
          issuer: 'ondo',
          chain: 'solana',
          address: m.id,
          symbol: m.symbol,
          name: m.name,
          decimals: m.decimals,
          shareModel: ondoSol.shareModel,
          trust: ondoSol.trust,
          source: 'solana-rpc',
          fingerprint: ondoSol.fp,
        });
      }
      solJobs = [];
      log(`ondo/solana: ${meta.length} mints via mint authority`);
    } catch (e) {
      log(`ondo/solana: authority scan unavailable (${msg(e)}); falling back to Jupiter search`);
    }
  }

  await Promise.all([
    // DexScreener search: 300 req/min
    throttled(
      dexJobs,
      async (j) => {
        try {
          await j.run(await dexscreenerSearch(j.q));
        } catch (e) {
          errors.push(`dexscreener ${j.q}: ${msg(e)}`);
        }
      },
      { concurrency: 4 },
    ),
    // Jupiter lite API: keep well under its free rate limit
    throttled(
      solJobs,
      async (t) => {
        const sym = `${t.replace(/-/g, '.')}on`;
        try {
          for (const c of solanaCandidates(await jupiterSearch(sym), sym)) {
            const fp = c.mintAuthority ? `mintAuthority:${c.mintAuthority}` : null;
            if (fp !== ondoSol!.fp) {
              rejected.push({ chain: 'solana', address: c.address, reason: `ondo mint authority mismatch (${fp})` });
              continue;
            }
            addToken({
              underlying: t,
              issuer: 'ondo',
              chain: 'solana',
              address: c.address,
              symbol: c.symbol,
              name: c.name,
              decimals: c.decimals,
              shareModel: ondoSol!.shareModel,
              trust: ondoSol!.trust,
              source: 'jupiter',
              fingerprint: fp,
            });
          }
        } catch (e) {
          errors.push(`jupiter ${sym}: ${msg(e)}`);
        }
      },
      { concurrency: 1, gapMs: 1100 },
    ),
  ]);

  return finish();

  function finish(): SyncResult {
    return { underlyings: [...underlyings.values()], tokens: [...tokens.values()], rejected, errors };
  }
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0;
  return h;
}

function trustRank(t: TokenRecord['trust']): number {
  return t === 'official' ? 3 : t === 'fingerprint' ? 2 : 1;
}

function msg(e: unknown): string {
  return e instanceof Error ? e.message.split('\n')[0]! : String(e);
}
