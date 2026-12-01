/**
 * Writes tstocks_info/: one readable file with every issuer's facts and numbers (issuers.txt) and one ticker list per
 * issuer (<issuer>-tickers.txt), from the token registry and the DEX pool snapshot.
 *
 *   npm run tstocks:info              refresh pools if they're over a day old, then write
 *   npm run tstocks:info -- --refresh refresh pools first regardless
 *
 * Your NOTES in issuers.txt are kept: each section's notes are read back before the file is rewritten.
 */
import '@/lib/server/network';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CHAINS, type ChainKey } from '@/lib/core';
import { createDb } from '@/lib/db';
import { issuerOverview, issuerTickers, POOLS_MAX_AGE_MS, poolsUpdatedAt, refreshPools, type IssuerOverview } from '@/lib/market/issuers';

const DIR = join(process.cwd(), 'tstocks_info');
const INFO_FILE = join(DIR, 'issuers.txt');
const W = 100;
const LABEL = 22;
const OTHER = 'OTHER ISSUERS (not tracked by bb yet)';

const money = (x: number) => (x >= 1e9 ? `$${(x / 1e9).toFixed(1)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${Math.round(x / 1e3)}K` : `$${Math.round(x)}`);
const chainName = (c: ChainKey) => CHAINS[c]?.name ?? c;
const title = (o: IssuerOverview) => o.info.name.toUpperCase();
const rule = (ch: string) => ch.repeat(W);

/** "  Label:               text wrapped to the page width" */
function field(label: string, value: string): string[] {
  const width = W - 2 - LABEL;
  const lines: string[] = [];
  let cur = '';
  for (const word of value.split(' ')) {
    if (cur && cur.length + word.length + 1 > width) {
      lines.push(cur);
      cur = word;
    } else cur = cur ? `${cur} ${word}` : word;
  }
  lines.push(cur);
  return lines.map((l, i) => `  ${(i === 0 ? label : '').padEnd(LABEL)}${l}`);
}

/** Notes from the current issuers.txt, by section title, so a rewrite keeps them. */
function readNotes(): Map<string, string[]> {
  const notes = new Map<string, string[]>();
  if (!existsSync(INFO_FILE)) return notes;
  let section: string | null = null;
  let inNotes = false;
  for (const line of readFileSync(INFO_FILE, 'utf8').split('\n')) {
    if (line.startsWith('# ')) {
      section = line.slice(2).trim();
      inNotes = false;
    } else if (line.startsWith('#')) inNotes = false;
    else if (section && line.trim() === 'NOTES') {
      inNotes = true;
      notes.set(section, []);
    } else if (section && inNotes) notes.get(section)!.push(line);
  }
  for (const [k, v] of notes) {
    while (v.length && !v.at(-1)!.trim()) v.pop();
    notes.set(k, v);
  }
  return notes;
}

const notesBlock = (notes: Map<string, string[]>, section: string) => ['NOTES', ...(notes.get(section)?.length ? notes.get(section)! : ['  - ', '  - ', '  - ']), ''];

function infoSection(o: IssuerOverview, notes: Map<string, string[]>, updated: Date | null): string[] {
  const p = o.info.profile;
  const b = o.info.badge;
  const has = o.deployments > 0;
  const out = [rule('#'), `# ${title(o)}`, rule('#'), '', 'INFO'];
  out.push(
    ...field('Issuer:', p.entity),
    ...field('Token type:', p.tokenType),
    ...field('Ticker format:', p.tickerFormat),
    ...field('Chains:', has ? o.chains.map((c) => `${chainName(c.chain)} (${c.tokens.toLocaleString('en-US')})`).join(', ') : 'None in bb.'),
    ...field('Stocks covered:', has ? `${o.stocks.toLocaleString('en-US')} stocks, ${o.deployments.toLocaleString('en-US')} deployments` : 'None in bb.'),
    ...field('Token standard:', p.standard),
    ...field('Share structure:', p.structure),
    ...field('What you own:', b.backing),
    ...field('Dividends:', b.dividends),
    ...field('Splits:', b.splits),
    ...field('Redemption:', b.redemption ?? 'Unknown (not documented in bb’s sources).'),
    ...field('Shareholder rights:', b.shareholderRights ?? 'Unknown (not documented in bb’s sources).'),
    ...field('Official list:', p.officialList),
    ...field('Verification in bb:', p.verification),
  );
  if (has && updated) {
    out.push(
      ...field('Liquidity:', `${money(o.liquidityUsd)} in DEX pools, ${money(o.volume24hUsd)} traded in 24h. ${o.liquidTokens} tokens with at least $10K liquidity, ${o.pooledTokens} with any pool.`),
      ...field('Liquidity by chain:', o.chains.filter((c) => c.liquidityUsd >= 1).map((c) => `${chainName(c.chain)} ${money(c.liquidityUsd)}`).join(', ') || 'No pools.'),
      ...field('Most liquid:', o.topStocks.map((s) => `${s.symbol} ${money(s.liquidityUsd)}`).join(', ') || 'None.'),
      ...field('DEX venues:', o.venues.map((v) => `${v.dex} on ${chainName(v.chain)} (${money(v.liquidityUsd)})`).join(', ') || 'No pools.'),
      ...field('Paired against:', o.pairedWith.map((q) => `${q.symbol} (${money(q.liquidityUsd)})`).join(', ') || '—'),
    );
  } else {
    out.push(...field('Liquidity:', has ? 'Pools not read yet.' : 'Not tracked.'), ...field('DEX venues:', has ? 'Pools not read yet.' : 'Not tracked.'));
  }
  out.push(...field('Centralized venues:', p.centralizedVenues), ...field('Known gaps:', p.gaps), ...field('Sources:', b.sources[0] ?? '—'));
  for (const s of b.sources.slice(1)) out.push(`  ${''.padEnd(LABEL)}${s}`);
  out.push('', ...field('Ticker list:', has ? `${o.key}-tickers.txt` : 'None yet.'), '', ...notesBlock(notes, title(o)));
  return out;
}

async function main() {
  const db = createDb();
  let updated = await poolsUpdatedAt(db);
  if (process.argv.includes('--refresh') || !updated || Date.now() - updated.getTime() > POOLS_MAX_AGE_MS) {
    console.log('Refreshing DEX pools from DexScreener (a few minutes)…');
    const r = await refreshPools(db, (m) => console.log(`  ${m}`));
    console.log(`  ${r.pools} pools for ${r.tokens} tokens`);
    updated = await poolsUpdatedAt(db);
  }

  mkdirSync(DIR, { recursive: true });
  const notes = readNotes();
  const issuers = await issuerOverview(db);
  const date = new Date().toISOString().slice(0, 10);
  const totalDeployments = issuers.reduce((a, o) => a + o.deployments, 0);

  const info = [
    rule('='),
    'TOKENIZED STOCKS: EVERY ISSUER, EVERY CHAIN',
    rule('='),
    `Generated ${date} by \`npm run tstocks:info\` from bb's token registry (active tokens) and DEX pools`,
    `(DexScreener, read ${updated ? updated.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'never'}). Same data as the /issuers page.`,
    '',
    'Every section has the same fields. Edit the NOTES under each section freely: regenerating keeps them.',
    'Ticker lists (every stock with its addresses) are in <issuer>-tickers.txt next to this file.',
    '',
    'Contents',
    ...issuers.map((o) => `  ${title(o).padEnd(32)}${o.stocks.toLocaleString('en-US').padStart(6)} stocks ${o.deployments.toLocaleString('en-US').padStart(8)} deployments   ${o.deployments ? money(o.liquidityUsd) + ' liquidity' : ''}`),
    `  ${'TOTAL'.padEnd(32)}${''.padStart(6)}        ${totalDeployments.toLocaleString('en-US').padStart(8)} deployments`,
    `  ${OTHER}`,
    '',
    ...issuers.flatMap((o) => infoSection(o, notes, updated)),
    rule('#'),
    `# ${OTHER}`,
    rule('#'),
    '',
    ...notesBlock(notes, OTHER),
  ];
  writeFileSync(INFO_FILE, info.join('\n'));
  console.log(`wrote ${INFO_FILE}`);

  for (const o of issuers) {
    if (!o.deployments) continue;
    const tickers = await issuerTickers(db, o.key);
    const evmChains = o.chains.map((c) => c.chain).filter((c) => CHAINS[c].kind === 'evm');
    const lines = [
      rule('='),
      `${title(o)}: TICKERS`,
      rule('='),
      `${tickers.length.toLocaleString('en-US')} stocks, ${o.deployments.toLocaleString('en-US')} deployments. Generated ${date}. Facts and notes: issuers.txt.`,
      'Each stock: TICKER  SYMBOL  Company  liquidity, then its address on each chain.',
      'An "EVM (n chains)" line is one address deployed on each of those chains.',
      '',
    ];
    for (const t of tickers) {
      const liq = t.liquidityUsd > 0 ? `liq ${money(t.liquidityUsd)}` : 'no pool';
      lines.push(`${t.underlying.padEnd(8)}${t.symbol.padEnd(12)}${(t.name ?? '').slice(0, 40).padEnd(42)}${liq}`);
      for (const a of t.addresses) {
        if (a.chains.length > 1) {
          const missing = evmChains.filter((c) => !a.chains.includes(c));
          lines.push(`    EVM (${a.chains.length} chains): ${a.address}${missing.length ? `   (not on ${missing.map(chainName).join(', ')})` : ''}`);
        } else lines.push(`    ${chainName(a.chains[0]!)}: ${a.address}`);
      }
    }
    const file = join(DIR, `${o.key}-tickers.txt`);
    writeFileSync(file, lines.join('\n') + '\n');
    console.log(`wrote ${file}`);
  }
  await db.$client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
