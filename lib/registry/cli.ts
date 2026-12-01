/**
 * Registry sync CLI.
 *   npm run registry:sync                      full sync into the DB
 *   npm run registry:sync -- --tickers NVDA,TSLA --dry
 *   npm run registry:sync -- --no-discovery
 *   npm run registry:sync -- --slice 0/4         discover a quarter of the universe
 */
import '@/lib/server/network';
import { createDb } from '@/lib/db';
import { collectRegistry } from './sync.ts';
import { persistRegistry, recordRun } from './persist.ts';

const args = process.argv.slice(2);
const flag = (f: string) => args.includes(f);
const value = (f: string) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};

const startedAt = new Date();
const slice = value('--slice') ? { index: Number(value('--slice')!.split('/')[0]), of: Number(value('--slice')!.split('/')[1]) } : undefined;
const tickers = value('--tickers')?.split(',');
const result = await collectRegistry({
  tickers,
  skipDiscovery: flag('--no-discovery'),
  slice,
  log: (m) => console.log(`[registry] ${m}`),
});

const byIssuer: Record<string, number> = {};
for (const t of result.tokens) byIssuer[`${t.issuer}/${t.chain}`] = (byIssuer[`${t.issuer}/${t.chain}`] ?? 0) + 1;
console.log(`[registry] ${result.underlyings.length} underlyings, ${result.tokens.length} tokens`);
console.table(byIssuer);
if (result.rejected.length) console.log(`[registry] rejected ${result.rejected.length} lookalikes`, result.rejected.slice(0, 10));
if (result.errors.length) console.log(`[registry] ${result.errors.length} errors`, result.errors.slice(0, 10));

if (!result.tokens.length) {
  // Sources unreachable: saving would record this slice as done without anything in it.
  console.error('[registry] no tokens collected, nothing saved');
  process.exit(1);
}

if (flag('--dry')) {
  for (const t of result.tokens) console.log(`${t.underlying.padEnd(6)} ${t.issuer.padEnd(9)} ${t.chain.padEnd(9)} ${t.symbol.padEnd(8)} ${t.trust.padEnd(11)} ${t.address}`);
} else {
  const db = createDb();
  const stats = await persistRegistry(db, result);
  await recordRun(db, startedAt, { ...stats, byIssuer, rejected: result.rejected.length }, result.errors, tickers || flag('--no-discovery') ? undefined : slice);
  console.log('[registry] persisted', stats);
  await db.$client.end();
}
