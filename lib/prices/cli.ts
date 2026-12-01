/**
 * One-off price tick + snapshot print.
 *   npm run prices -- NVDA TSLA          tick and show those underlyings
 *   npm run prices -- --full NVDA        tick every active token first
 */
import '@/lib/server/network';
import { createDb } from '@/lib/db';
import { listActiveTokens } from '@/lib/registry';
import { PriceService } from './service.ts';

const args = process.argv.slice(2);
const full = args.includes('--full');
const symbols = args.filter((a) => !a.startsWith('--')).map((s) => s.toUpperCase());

const db = createDb();
const svc = new PriceService(db);
await svc.init();
console.log('tick', await svc.tick({ full }));

const all = await listActiveTokens(db);
const pct = (x: number | null) => (x == null ? '' : `${(x * 100).toFixed(2)}%`);
for (const s of symbols) {
  const snap = svc.snapshot(s, all);
  const r = snap.reference;
  console.log(`\n${s}  ref ${r?.price ?? '?'} (${r?.marketState ?? '?'}; regular ${r?.regularPrice ?? '?'})`);
  console.table(
    snap.wrappers.map((w) => ({
      wrapper: `${w.symbol} @ ${w.chain}`,
      issuer: w.issuer,
      perShare: w.pricePerShare?.toFixed(2),
      premium: pct(w.premium),
      liquidity: w.liquidityUsd ? Math.round(w.liquidityUsd) : null,
      mult: w.multiplier?.toFixed(5),
    })),
  );
}
await db.$client.end();
