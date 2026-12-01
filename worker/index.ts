/**
 * Background worker:
 *  - registry sync every 6h, one discovery slice per run; the slice and timing come from registry_runs, so restarts don't reset them
 *  - full price tick every 30m, hot price tick every 30s
 *  - rescan wallet balances older than 5m, so portfolios load from fresh data
 *  - check price alerts after every price tick; snapshot portfolio values every 15m
 *  - refresh every token's DEX pools (issuers page, tstocks_info/) once a day
 *  - scan wallets for stock-token activity made outside bb every 2m (incremental per chain); re-price old estimated rows at start
 */
import '@/lib/server/network';
import { Redis } from 'ioredis';
import { count } from 'drizzle-orm';
import { createDb, tokens } from '@/lib/db';
import { collectRegistry, lastRuns, persistRegistry, recordRun } from '@/lib/registry';
import { PriceService } from '@/lib/prices';
import { scanStaleWallets, snapshotAll } from '@/lib/portfolio';
import { checkAlerts } from '@/lib/alerts';
import { POOLS_MAX_AGE_MS, poolsUpdatedAt, refreshPools } from '@/lib/market/issuers';
import { repriceActivity, scanActivity } from '@/lib/activity';
import { EVENTS_CHANNEL, type LiveEvent } from '@/lib/events';

const REGISTRY_EVERY_MS = 6 * 60 * 60_000;
const FULL_PRICE_EVERY_MS = 30 * 60_000;
const HOT_PRICE_EVERY_MS = 30_000;
const WALLET_SCAN_EVERY_MS = 5 * 60_000;
const SNAPSHOT_EVERY_MS = 15 * 60_000;
const ACTIVITY_EVERY_MS = 2 * 60_000;

const db = createDb();
const redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 2 }) : null;
const prices = new PriceService(db, redis);
/** Tells open browser tabs (via /api/stream) that something of theirs changed. */
const publish = (ev: LiveEvent) => redis?.publish(EVENTS_CHANNEL, JSON.stringify(ev)).catch(() => {});
const log = (scope: string, m: unknown) => console.log(new Date().toISOString(), `[${scope}]`, m);

const DISCOVERY_SLICES = 4; // full discovery coverage every 4 runs (24h)
const REGISTRY_CHECK_EVERY_MS = 10 * 60_000;

/** Runs the next discovery slice if the last registry run finished more than 6h ago (or never). */
async function syncRegistryIfDue() {
  const { lastFinishedAt, lastSlice } = await lastRuns(db);
  if (lastFinishedAt && Date.now() - lastFinishedAt.getTime() < REGISTRY_EVERY_MS) return { skipped: true };
  const next = lastSlice && lastSlice.of === DISCOVERY_SLICES ? (lastSlice.index + 1) % DISCOVERY_SLICES : 0;
  const slice = { index: next, of: DISCOVERY_SLICES };
  const startedAt = new Date();
  const result = await collectRegistry({ slice, log: (m) => log('registry', m) });
  // Nothing collected means the sources were unreachable: don't record the slice as done, retry at the next check.
  if (!result.tokens.length) throw new Error(`no tokens collected (${result.errors.slice(0, 3).join('; ')})`);
  const stats = await persistRegistry(db, result);
  await recordRun(db, startedAt, { ...stats, rejected: result.rejected.length }, result.errors, slice);
  return { slice: `${slice.index}/${slice.of}`, ...stats, errors: result.errors.length };
}

/** Runs fn every `ms`, never overlapping with itself. */
function every(name: string, ms: number, fn: () => Promise<unknown>) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    const t0 = Date.now();
    try {
      const r = await fn();
      if (r && typeof r === 'object' && 'skipped' in r) return;
      log(name, { ...(typeof r === 'object' ? r : {}), ms: Date.now() - t0 });
    } catch (e) {
      log(name, `failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      running = false;
    }
  };
  setInterval(run, ms);
  return run;
}

const [row] = await db.select({ n: count() }).from(tokens);
const runRegistry = every('registry', REGISTRY_CHECK_EVERY_MS, syncRegistryIfDue);
// An empty registry has nothing to price, so wait for it; otherwise sync in the background.
if (!row?.n) await runRegistry();
else void runRegistry();
await prices.init();
await every('prices:full', FULL_PRICE_EVERY_MS, () => prices.tick({ full: true }))();
every('prices:hot', HOT_PRICE_EVERY_MS, async () => {
  const tick = await prices.tick();
  const fired = await checkAlerts(db);
  if (fired.length) void publish({ type: 'alerts', profileIds: [...new Set(fired)] });
  return { ...tick, alertsFired: fired.length };
});
await every('snapshots', SNAPSHOT_EVERY_MS, async () => ({ profiles: await snapshotAll(db) }))();
every('wallets', WALLET_SCAN_EVERY_MS, async () => {
  const r = await scanStaleWallets(db, WALLET_SCAN_EVERY_MS);
  return { wallets: r.wallets, holdings: r.holdings, errors: r.errors.length };
});
every('activity', ACTIVITY_EVERY_MS, async () => {
  const r = await scanActivity(db);
  if (r.walletIds.length) void publish({ type: 'activity', walletIds: [...new Set(r.walletIds)] });
  return { wallets: r.wallets, found: r.found, errors: r.errors.length, ...(r.errors.length ? { firstError: `${r.errors[0]!.chain}: ${r.errors[0]!.error}` } : {}) };
});

void every('pools', REGISTRY_CHECK_EVERY_MS, async () => {
  const at = await poolsUpdatedAt(db);
  if (at && Date.now() - at.getTime() < POOLS_MAX_AGE_MS) return { skipped: true };
  return refreshPools(db);
})();

// Buys and sells saved before native-coin legs were read still carry the Nasdaq/NYSE estimate: re-price them once per start.
repriceActivity(db).then((r) => log('activity:reprice', r)).catch((e) => log('activity:reprice', `failed: ${e instanceof Error ? e.message : e}`));

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    await db.$client.end();
    redis?.disconnect();
    process.exit(0);
  });
}
