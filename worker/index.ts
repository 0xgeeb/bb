/**
 * Background worker:
 *  - registry sync every 6h (and on boot if the registry is empty)
 *  - full price tick every 30m, hot price tick every 30s
 *  - rescan wallet balances older than 5m, so portfolios load from fresh data
 *  - check price alerts after every price tick; snapshot portfolio values every 15m
 */
import { Redis } from 'ioredis';
import { count } from 'drizzle-orm';
import { createDb, tokens } from '@/lib/db';
import { collectRegistry, persistRegistry, recordRun } from '@/lib/registry';
import { PriceService } from '@/lib/prices';
import { scanStaleWallets, snapshotAll } from '@/lib/portfolio';
import { checkAlerts } from '@/lib/alerts';

const REGISTRY_EVERY_MS = 6 * 60 * 60_000;
const FULL_PRICE_EVERY_MS = 30 * 60_000;
const HOT_PRICE_EVERY_MS = 30_000;
const WALLET_SCAN_EVERY_MS = 5 * 60_000;
const SNAPSHOT_EVERY_MS = 15 * 60_000;

const db = createDb();
const redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 2 }) : null;
const prices = new PriceService(db, redis);
const log = (scope: string, m: unknown) => console.log(new Date().toISOString(), `[${scope}]`, m);

const DISCOVERY_SLICES = 4; // full discovery coverage every 4 runs (24h)
let registryRun = 0;

async function syncRegistry() {
  const startedAt = new Date();
  const slice = { index: registryRun++ % DISCOVERY_SLICES, of: DISCOVERY_SLICES };
  const result = await collectRegistry({ slice, log: (m) => log('registry', m) });
  const stats = await persistRegistry(db, result);
  await recordRun(db, startedAt, { ...stats, rejected: result.rejected.length }, result.errors);
  log('registry', { ...stats, errors: result.errors.length });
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
if (!row?.n) await syncRegistry();
await prices.init();

every('registry', REGISTRY_EVERY_MS, syncRegistry);
await every('prices:full', FULL_PRICE_EVERY_MS, () => prices.tick({ full: true }))();
every('prices:hot', HOT_PRICE_EVERY_MS, async () => ({ ...(await prices.tick()), alertsFired: await checkAlerts(db) }));
await every('snapshots', SNAPSHOT_EVERY_MS, async () => ({ profiles: await snapshotAll(db) }))();
every('wallets', WALLET_SCAN_EVERY_MS, async () => {
  const r = await scanStaleWallets(db, WALLET_SCAN_EVERY_MS);
  return { wallets: r.wallets, holdings: r.holdings, errors: r.errors.length };
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => {
    await db.$client.end();
    redis?.disconnect();
    process.exit(0);
  });
}
