import { and, desc, eq, gte, inArray, lte } from 'drizzle-orm';
import { createPublicClient, getAddress, http, pad, type Hex, type PublicClient } from 'viem';
import { chunk, CHAINS, rawToShares, throttled, type ChainKey } from '@/lib/core';
import { activityCursors, referencePriceHistory, referencePrices, tokenQuotes, tokens as tokensTable, walletActivity, wallets, type Db } from '@/lib/db';
import { evmClient, listActiveTokens, type ActiveToken } from '@/lib/registry';
import { lifiTokens } from '@/lib/trade/lifi';
import { nativeUsdAt } from '@/lib/prices/native';
import { classifyTx, VENUES, type Classified, type TransferLog } from './classify';

/**
 * Stocks whose activity is tracked (every issuer's version on every EVM chain).
 * Kept short while testing: public RPCs limit how many token addresses one log query may name.
 */
export const ACTIVITY_TICKERS = ['NVDA', 'SPY', 'GOOGL', 'AAPL'];

/** How far back the first scan of a wallet looks. */
export const LOOKBACK_DAYS = 14;

/**
 * Most blocks one eth_getLogs may span on each chain's default public RPC (measured 2026-12-01).
 * Halved automatically when a node refuses a range.
 */
const MAX_RANGE: Partial<Record<ChainKey, number>> = {
  ethereum: 5_000,
  bsc: 5_000,
  arbitrum: 50_000,
  base: 50_000,
  optimism: 10_000,
  avalanche: 50_000,
  mantle: 50_000,
  monad: 100,
  hyperevm: 1_000,
  ink: 1_000,
  robinhood: 50_000,
};

/**
 * Nodes used for log history when no paid RPC is configured (`*_RPC_URL`). The default publicnode endpoints
 * for these chains only serve recent blocks (Arbitrum: ~100 blocks), while the chains' own public RPCs serve history.
 */
const LOGS_RPC: Partial<Record<ChainKey, string>> = {
  arbitrum: 'https://arb1.arbitrum.io/rpc',
  optimism: 'https://mainnet.optimism.io',
};

/** Token addresses per log query (publicnode's BSC endpoint allows at most 10). */
const ADDRESSES_PER_QUERY = 10;

/**
 * Most log queries per wallet, chain and run. Caps the first lookback on fast chains (Arbitrum, Monad, HyperEVM)
 * to well under 14 days; later runs only cover new blocks, so they stay far below it.
 */
const MAX_QUERIES_PER_RUN = 40;

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' as const;
/** WETH9-style `Withdrawal(address indexed src, uint wad)`: a router unwrapping sale proceeds to pay them out in the native coin. */
const WITHDRAWAL = '0x7fcf532c15f0a6db0bd6d0e038bea71d30d808c7d98cb3bf7268a95bf5081b65' as const;

interface RawLog {
  address: string;
  topics: Hex[];
  data: Hex;
  transactionHash: Hex;
  blockNumber: Hex;
}

export interface ActivityScanReport {
  wallets: number;
  found: number;
  /** Wallets that got new entries this run. */
  walletIds: number[];
  errors: { chain: ChainKey; address: string; error: string }[];
}

const inflight = new Map<string, Promise<ActivityScanReport>>();

/** Scans the given wallets (deduplicated per address), or every EVM wallet when none are given. */
export function scanActivity(db: Db, walletIds?: number[]): Promise<ActivityScanReport> {
  const key = walletIds ? walletIds.sort().join(',') : '*';
  let p = inflight.get(key);
  if (!p) {
    p = run(db, walletIds).finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

async function run(db: Db, walletIds?: number[]): Promise<ActivityScanReport> {
  const ws = await db
    .select({ id: wallets.id, address: wallets.address })
    .from(wallets)
    .where(walletIds ? and(eq(wallets.kind, 'evm'), inArray(wallets.id, walletIds.length ? walletIds : [-1])) : eq(wallets.kind, 'evm'));
  const report: ActivityScanReport = { wallets: ws.length, found: 0, walletIds: [], errors: [] };
  if (!ws.length) return report;

  const tracked = (await listActiveTokens(db)).filter((t) => ACTIVITY_TICKERS.includes(t.underlying) && CHAINS[t.chain].kind === 'evm');
  const byAddress = new Map<string, number[]>();
  for (const w of ws) byAddress.set(w.address.toLowerCase(), [...(byAddress.get(w.address.toLowerCase()) ?? []), w.id]);

  const chains = [...new Set(tracked.map((t) => t.chain))];
  await throttled(
    chains,
    async (chain) => {
      const chainTokens = tracked.filter((t) => t.chain === chain);
      for (const [address, ids] of byAddress) {
        try {
          const n = await scanChain(db, chain, address, ids, chainTokens);
          report.found += n;
          if (n) report.walletIds.push(...ids);
        } catch (e) {
          report.errors.push({ chain, address, error: errMsg(e) });
        }
      }
    },
    { concurrency: 4 },
  );
  return report;
}

/** Scans one address on one chain from its cursor (or the lookback start) towards the head. Returns entries saved. */
async function scanChain(db: Db, chain: ChainKey, address: string, walletIds: number[], tokens: ActiveToken[]): Promise<number> {
  const client = logsClient(chain);
  const head = Number(await client.getBlockNumber());
  let range = MAX_RANGE[chain] ?? 10_000;

  const cursors = await db.select().from(activityCursors).where(and(eq(activityCursors.chain, chain), inArray(activityCursors.walletId, walletIds)));
  const { initial, target } = await lookbackBlocks(client, head, range);
  // Wallet rows already scanned continue from their cursor; a new row (e.g. the same address watched by a second profile) starts fresh.
  const fresh = walletIds.some((id) => !cursors.some((c) => c.walletId === id));
  const known = cursors.filter((c) => walletIds.includes(c.walletId));
  let from = fresh ? initial : Math.min(...known.map((c) => c.lastBlock + 1));
  let firstBlock = fresh ? initial : Math.max(...known.map((c) => c.firstBlock));
  let backfillDone = !fresh && known.every((c) => c.backfillDone);

  const tokenByAddr = new Map(tokens.map((t) => [t.address.toLowerCase(), t]));
  const me = pad(getAddress(address) as Hex).toLowerCase() as Hex;
  const logs: RawLog[] = [];
  const query = async (fromBlock: number, toBlock: number) => {
    for (const addrs of chunk([...tokenByAddr.keys()], ADDRESSES_PER_QUERY)) {
      const [incoming, outgoing] = await Promise.all([
        getLogs(client, { fromBlock, toBlock, address: addrs, topics: [TRANSFER, null, me] }),
        getLogs(client, { fromBlock, toBlock, address: addrs, topics: [TRANSFER, me, null] }),
      ]);
      logs.push(...incoming, ...outgoing);
    }
  };
  let queries = 0;

  // 1. Forward: from the cursor to the chain head.
  let scannedTo = from - 1;
  while (queries < MAX_QUERIES_PER_RUN && from <= head) {
    const to = Math.min(from + range - 1, head);
    try {
      await query(from, to);
      scannedTo = to;
      from = to + 1;
      queries++;
    } catch (e) {
      // Node without old history (free tier, "archive requests"): skip ahead to the recent window it serves.
      if (isArchiveError(e) && from < head - range) {
        from = head - range + 1;
        scannedTo = from - 1;
        firstBlock = Math.max(firstBlock, from);
        backfillDone = true;
        continue;
      }
      // A node that refuses the range gets a smaller one; anything else (rate limit, outage) ends this run and the cursor keeps the progress.
      if ((isRangeError(e) || isArchiveError(e)) && range > 10) {
        range = Math.max(10, Math.floor(range / 2));
        continue;
      }
      if (fresh && scannedTo < initial) throw e;
      break;
    }
  }

  // 2. Backward: spend what's left of this run's budget extending history towards the full lookback.
  while (!backfillDone && queries < MAX_QUERIES_PER_RUN && firstBlock > target) {
    const to = firstBlock - 1;
    const fromBlock = Math.max(target, to - range + 1);
    try {
      await query(fromBlock, to);
      firstBlock = fromBlock;
      queries++;
    } catch (e) {
      if (isArchiveError(e)) {
        backfillDone = true;
        break;
      }
      if (isRangeError(e) && range > 10) {
        range = Math.max(10, Math.floor(range / 2));
        continue;
      }
      break;
    }
  }
  if (firstBlock <= target) backfillDone = true;

  const saved = logs.length ? await saveActivity(db, client, chain, address, walletIds, logs, tokenByAddr) : 0;

  const now = new Date();
  const values = { lastBlock: scannedTo, firstBlock, backfillDone, updatedAt: now };
  for (const walletId of walletIds) {
    await db
      .insert(activityCursors)
      .values({ walletId, chain, ...values })
      .onConflictDoUpdate({ target: [activityCursors.walletId, activityCursors.chain], set: values });
  }
  return saved;
}

async function saveActivity(db: Db, client: PublicClient, chain: ChainKey, address: string, walletIds: number[], logs: RawLog[], tokenByAddr: Map<string, ActiveToken>): Promise<number> {
  const lists = await lifiTokens();
  const stables = new Map((lists.stables.get(chain) ?? []).map((s) => [s.address.toLowerCase(), s.decimals]));
  const wrapped = lists.wrapped.get(chain)?.address.toLowerCase() ?? null;
  const nativeDecimals = lists.natives.get(chain)?.decimals ?? 18;
  const stocks = new Set(tokenByAddr.keys());
  const multipliers = await currentMultipliers(db, [...new Set(logs.map((l) => tokenByAddr.get(l.address.toLowerCase())!.id))]);
  const hashes = [...new Set(logs.map((l) => l.transactionHash))];
  const blockTimes = new Map<string, Date>();
  let saved = 0;

  await throttled(
    hashes,
    async (hash) => {
      const [tx, receipt] = await Promise.all([client.getTransaction({ hash }), client.getTransactionReceipt({ hash })]);
      const blockKey = receipt.blockNumber.toString();
      if (!blockTimes.has(blockKey)) blockTimes.set(blockKey, new Date(Number((await client.getBlock({ blockNumber: receipt.blockNumber })).timestamp) * 1000));
      const ts = blockTimes.get(blockKey)!;

      // Every Transfer in the transaction (not only the stock ones), so the stablecoin leg of a swap is visible.
      const transfers = transferLogs(receipt);

      const entries = classifyTx(address, { hash, from: tx.from, to: tx.to ?? null, value: tx.value }, transfers, stocks, stables, wrapped);
      for (const c of entries) {
        const t = tokenByAddr.get(c.token)!;
        const shares = rawToShares(c.raw, t.decimals, t.shareModel, multipliers.get(t.id));
        let usd = c.usd;
        let usdSource: string | null = usd != null ? 'stablecoin' : null;
        if (usd == null && (c.kind === 'buy' || c.kind === 'sell')) {
          usd = await nativeLegUsd(client, chain, address, receipt, c, entries.length, wrapped, nativeDecimals, ts);
          if (usd != null) usdSource = 'native';
        }
        if (usd == null && (c.kind === 'buy' || c.kind === 'sell')) {
          const px = await referencePriceAt(db, t.underlying, ts);
          if (px != null) {
            usd = shares * px;
            usdSource = 'reference';
          }
        }
        const txTo = tx.to?.toLowerCase() ?? null;
        const rows = walletIds.map((walletId) => ({
          walletId,
          chain,
          txHash: hash,
          tokenId: t.id,
          underlying: t.underlying,
          kind: c.kind,
          raw: c.raw.toString(),
          shares,
          usd,
          usdSource,
          venue: txTo ? (VENUES[txTo] ?? null) : null,
          txTo,
          blockNumber: Number(receipt.blockNumber),
          ts,
        }));
        const inserted = await db.insert(walletActivity).values(rows).onConflictDoNothing().returning({ id: walletActivity.id });
        saved += inserted.length;
      }
    },
    { concurrency: 4 },
  );
  return saved;
}

type Receipt = Awaited<ReturnType<PublicClient['getTransactionReceipt']>>;

/** USD of a buy or sell paid or received in the native coin: the amount at the coin's price at the time. */
async function nativeLegUsd(
  client: PublicClient,
  chain: ChainKey,
  address: string,
  receipt: Receipt,
  c: Classified,
  entries: number,
  wrapped: string | null,
  decimals: number,
  ts: Date,
): Promise<number | null> {
  const native = c.native ?? (c.kind === 'sell' && entries === 1 ? await nativeProceeds(client, address, receipt, wrapped) : null);
  const px = native != null ? await nativeUsdAt(chain, ts) : null;
  return native != null && px != null ? (Number(native) / 10 ** decimals) * px : null;
}

/**
 * Re-prices saved buys and sells still valued at the Nasdaq/NYSE estimate from their native-coin leg
 * (rows saved before native legs were read). Rows that can't be priced keep the estimate.
 */
export async function repriceActivity(db: Db): Promise<{ checked: number; repriced: number }> {
  const rows = await db
    .select({ a: walletActivity, address: wallets.address })
    .from(walletActivity)
    .innerJoin(wallets, eq(wallets.id, walletActivity.walletId))
    .where(eq(walletActivity.usdSource, 'reference'));
  const lists = await lifiTokens();
  let repriced = 0;
  for (const { a, address } of rows) {
    const chain = a.chain as ChainKey;
    try {
      const client = evmClient(chain);
      const hash = a.txHash as Hex;
      const [tx, receipt] = await Promise.all([client.getTransaction({ hash }), client.getTransactionReceipt({ hash })]);
      const token = (await db.select({ address: tokensTable.address }).from(tokensTable).where(eq(tokensTable.id, a.tokenId)))[0]?.address.toLowerCase();
      if (!token) continue;
      const stables = new Map((lists.stables.get(chain) ?? []).map((s) => [s.address.toLowerCase(), s.decimals]));
      const wrapped = lists.wrapped.get(chain)?.address.toLowerCase() ?? null;
      const transfers = transferLogs(receipt);
      const entries = classifyTx(address, { hash, from: tx.from, to: tx.to ?? null, value: tx.value }, transfers, new Set([token]), stables, wrapped);
      const c = entries.find((e) => e.token === token && e.kind === a.kind);
      if (!c) continue;
      const usd = await nativeLegUsd(client, chain, address, receipt, c, entries.length, wrapped, lists.natives.get(chain)?.decimals ?? 18, a.ts);
      if (usd == null) continue;
      await db.update(walletActivity).set({ usd, usdSource: 'native' }).where(eq(walletActivity.id, a.id));
      repriced++;
    } catch {
      // node unavailable: try again next start
    }
  }
  return { checked: rows.length, repriced };
}

function transferLogs(receipt: Receipt): TransferLog[] {
  return receipt.logs
    .filter((l) => l.topics[0] === TRANSFER && l.topics.length === 3)
    .map((l) => ({ token: l.address, from: topicAddress(l.topics[1]!), to: topicAddress(l.topics[2]!), value: l.data === '0x' ? 0n : BigInt(l.data) }));
}

/**
 * Native coin a sale paid out to the wallet (wei). Exact from the wallet's balance change plus the fee it paid,
 * when the node still has the state before and after the block; otherwise the wrapped coin the router unwrapped.
 */
async function nativeProceeds(client: PublicClient, address: string, receipt: Receipt, wrapped: string | null): Promise<bigint | null> {
  try {
    const a = getAddress(address);
    const [before, after] = await Promise.all([
      client.getBalance({ address: a, blockNumber: receipt.blockNumber - 1n }),
      client.getBalance({ address: a, blockNumber: receipt.blockNumber }),
    ]);
    const l1Fee = (receipt as Receipt & { l1Fee?: bigint | null }).l1Fee ?? 0n;
    const fee = receipt.from.toLowerCase() === address.toLowerCase() ? receipt.gasUsed * receipt.effectiveGasPrice + l1Fee : 0n;
    const got = after - before + fee;
    if (got > 0n) return got;
  } catch {
    // state for that block is pruned on this node
  }
  if (!wrapped) return null;
  const unwrapped = receipt.logs
    .filter((l) => l.address.toLowerCase() === wrapped && l.topics[0] === WITHDRAWAL && l.data !== '0x')
    .reduce((sum, l) => sum + BigInt(l.data), 0n);
  return unwrapped > 0n ? unwrapped : null;
}

/**
 * `target`: the block about LOOKBACK_DAYS ago. `initial`: where a new wallet's first forward pass starts,
 * no further back than one run's query budget covers; the backward pass extends from there to `target` over later runs.
 */
async function lookbackBlocks(client: PublicClient, head: number, range: number): Promise<{ initial: number; target: number }> {
  const sample = Math.min(10_000, head);
  const [a, b] = await Promise.all([client.getBlock({ blockNumber: BigInt(head - sample) }), client.getBlock({ blockNumber: BigInt(head) })]);
  const secPerBlock = Math.max(Number(b.timestamp - a.timestamp) / sample, 0.01);
  const target = Math.max(0, head - Math.ceil((LOOKBACK_DAYS * 86_400) / secPerBlock));
  return { target, initial: Math.max(target, head - Math.floor(MAX_QUERIES_PER_RUN / 2) * range) };
}

const logsClients = new Map<ChainKey, PublicClient>();

/** Client for log history: a configured RPC (`*_RPC_URL`) if set, else the chain's history-serving public RPC, else the default. */
function logsClient(chain: ChainKey): PublicClient {
  const override = LOGS_RPC[chain];
  if (!override || process.env[CHAINS[chain].rpcEnv]) return evmClient(chain);
  let c = logsClients.get(chain);
  if (!c) {
    c = createPublicClient({ transport: http(override, { batch: true, retryCount: 2 }) }) as PublicClient;
    logsClients.set(chain, c);
  }
  return c;
}

async function getLogs(client: PublicClient, f: { fromBlock: number; toBlock: number; address: string[]; topics: (Hex | null)[] }): Promise<RawLog[]> {
  return client.request({
    method: 'eth_getLogs',
    params: [{ fromBlock: `0x${f.fromBlock.toString(16)}`, toBlock: `0x${f.toBlock.toString(16)}`, address: f.address as Hex[], topics: f.topics }],
  } as never) as Promise<RawLog[]>;
}

async function currentMultipliers(db: Db, tokenIds: number[]): Promise<Map<number, number>> {
  if (!tokenIds.length) return new Map();
  const rows = await db.select({ id: tokenQuotes.tokenId, m: tokenQuotes.multiplier }).from(tokenQuotes).where(inArray(tokenQuotes.tokenId, tokenIds));
  return new Map(rows.filter((r) => r.m != null).map((r) => [r.id, r.m!]));
}

/** Nasdaq/NYSE price closest before `ts` (within 3 days), else the latest one. */
async function referencePriceAt(db: Db, symbol: string, ts: Date): Promise<number | null> {
  const [h] = await db
    .select({ price: referencePriceHistory.price })
    .from(referencePriceHistory)
    .where(and(eq(referencePriceHistory.symbol, symbol), lte(referencePriceHistory.ts, ts), gte(referencePriceHistory.ts, new Date(ts.getTime() - 3 * 86_400_000))))
    .orderBy(desc(referencePriceHistory.ts))
    .limit(1);
  if (h) return h.price;
  const [r] = await db.select({ price: referencePrices.price }).from(referencePrices).where(eq(referencePrices.symbol, symbol));
  return r?.price ?? null;
}

function topicAddress(topic: Hex): string {
  return `0x${topic.slice(-40)}`;
}

/** The node doesn't serve old blocks. publicnode answers HTTP 403 ("Archive requests require a personal token"), which viem reports as "Forbidden". */
function isArchiveError(e: unknown): boolean {
  for (let c: unknown = e; c; c = (c as { cause?: unknown }).cause) {
    if ((c as { status?: number }).status === 403) return true;
  }
  return /archive|missing trie node|pruned|history.*(unavailable|not available)/i.test(errMsg(e));
}

function isRangeError(e: unknown): boolean {
  return /range|too large|exceed|too many|limit.*block|block.*limit|400|413/i.test(errMsg(e));
}

function errMsg(e: unknown): string {
  return (e instanceof Error ? (e as Error & { details?: string }).details || e.message : String(e)).split('\n')[0]!.slice(0, 300);
}
