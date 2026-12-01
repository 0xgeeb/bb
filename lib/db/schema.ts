import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  uuid,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/** One row per real-world stock/ETF (NVDA, SPY, ...). */
export const underlyings = pgTable('underlyings', {
  symbol: text('symbol').primaryKey(),
  name: text('name'),
  isin: text('isin'),
  exchange: text('exchange'),
  logo: text('logo'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/** One row per wrapper deployment: (issuer, chain, address). */
export const tokens = pgTable(
  'tokens',
  {
    id: serial('id').primaryKey(),
    underlying: text('underlying')
      .notNull()
      .references(() => underlyings.symbol),
    issuer: text('issuer').notNull(),
    chain: text('chain').notNull(),
    address: text('address').notNull(),
    symbol: text('symbol').notNull(),
    name: text('name').notNull(),
    decimals: integer('decimals').notNull(),
    shareModel: text('share_model').notNull(),
    trust: text('trust').notNull(),
    source: text('source').notNull(),
    fingerprint: text('fingerprint'),
    active: boolean('active').notNull().default(true),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('tokens_chain_address_uq').on(t.chain, t.address),
    index('tokens_underlying_idx').on(t.underlying),
  ],
);

/** Latest-known on-chain quote per token (overwritten each price tick). */
export const tokenQuotes = pgTable('token_quotes', {
  tokenId: integer('token_id')
    .primaryKey()
    .references(() => tokens.id, { onDelete: 'cascade' }),
  pricePerToken: doublePrecision('price_per_token'),
  pricePerShare: doublePrecision('price_per_share'),
  multiplier: doublePrecision('multiplier'),
  liquidityUsd: doublePrecision('liquidity_usd'),
  volume24hUsd: doublePrecision('volume_24h_usd'),
  source: text('source').notNull(),
  quotedAt: timestamp('quoted_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Every DEX pool a token trades in (DexScreener snapshot, refreshed daily): where each token trades and how deep.
 * Feeds the issuers page and tstocks_info/. Replaced wholesale on each refresh.
 */
export const tokenPools = pgTable(
  'token_pools',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tokenId: integer('token_id')
      .notNull()
      .references(() => tokens.id, { onDelete: 'cascade' }),
    pairAddress: text('pair_address').notNull(),
    /** DexScreener's dex id, e.g. uniswap, raydium, aero. */
    dex: text('dex').notNull(),
    /** Symbol of the other side of the pool, e.g. USDC. */
    quoteSymbol: text('quote_symbol').notNull(),
    liquidityUsd: doublePrecision('liquidity_usd'),
    volume24hUsd: doublePrecision('volume_24h_usd'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('token_pools_token_pair_uq').on(t.tokenId, t.pairAddress)],
);

/** Time series of on-chain share prices, sampled for charts and premium history. */
export const tokenPriceHistory = pgTable(
  'token_price_history',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    tokenId: integer('token_id')
      .notNull()
      .references(() => tokens.id, { onDelete: 'cascade' }),
    pricePerShare: doublePrecision('price_per_share').notNull(),
    liquidityUsd: doublePrecision('liquidity_usd'),
    ts: timestamp('ts', { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [index('tph_token_ts_idx').on(t.tokenId, t.ts)],
);

/** Reference (NYSE/Nasdaq) prices per underlying. */
export const referencePrices = pgTable('reference_prices', {
  symbol: text('symbol')
    .primaryKey()
    .references(() => underlyings.symbol),
  /** Latest print including pre/post-market. */
  price: doublePrecision('price').notNull(),
  /** Last regular-session price. */
  regularPrice: doublePrecision('regular_price'),
  previousClose: doublePrecision('previous_close'),
  marketState: text('market_state'),
  source: text('source').notNull(),
  marketTime: timestamp('market_time', { withTimezone: true }),
  quotedAt: timestamp('quoted_at', { withTimezone: true }).notNull().defaultNow(),
});

export const referencePriceHistory = pgTable(
  'reference_price_history',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    symbol: text('symbol').notNull(),
    price: doublePrecision('price').notNull(),
    ts: timestamp('ts', { withTimezone: true }).notNull().default(sql`now()`),
  },
  (t) => [index('rph_symbol_ts_idx').on(t.symbol, t.ts)],
);

/** Audit log of registry sync runs. */
export const registryRuns = pgTable('registry_runs', {
  id: serial('id').primaryKey(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  stats: jsonb('stats'),
  errors: jsonb('errors'),
  /** Discovery slice this run covered (e.g. 2 of 4); null for full or no-discovery runs. */
  sliceIndex: integer('slice_index'),
  sliceOf: integer('slice_of'),
});

// ------------------------------------------------------------------ profiles & wallets

/** A user. Identified only by the wallets linked to it. */
export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Wallets on a profile. `verified` wallets were proven by signature and can
 * sign in; unverified ones are watch-only (pasted addresses).
 * A verified address belongs to exactly one profile.
 */
export const wallets = pgTable(
  'wallets',
  {
    id: serial('id').primaryKey(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // 'evm' | 'solana'
    address: text('address').notNull(),
    verified: boolean('verified').notNull().default(false),
    label: text('label'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('wallets_profile_addr_uq').on(t.profileId, t.kind, t.address),
    uniqueIndex('wallets_verified_addr_uq').on(t.kind, t.address).where(sql`${t.verified}`),
    index('wallets_addr_idx').on(t.kind, t.address),
  ],
);

/** One-time sign-in challenges. */
export const authChallenges = pgTable('auth_challenges', {
  nonce: text('nonce').primaryKey(),
  kind: text('kind').notNull(),
  address: text('address').notNull(),
  message: text('message').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
});

// ------------------------------------------------------------------ balances

/** Latest non-zero balance of a registry token in a wallet. Replaced per (wallet, chain) on each scan. */
export const walletBalances = pgTable(
  'wallet_balances',
  {
    walletId: integer('wallet_id')
      .notNull()
      .references(() => wallets.id, { onDelete: 'cascade' }),
    tokenId: integer('token_id')
      .notNull()
      .references(() => tokens.id, { onDelete: 'cascade' }),
    /** Raw integer balance as a decimal string. */
    raw: text('raw').notNull(),
    /** Share-equivalent at scan time (multiplier applied). */
    shares: doublePrecision('shares').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.walletId, t.tokenId] })],
);

/** When each wallet was last scanned on each chain, and whether it failed. */
export const walletScans = pgTable(
  'wallet_scans',
  {
    walletId: integer('wallet_id')
      .notNull()
      .references(() => wallets.id, { onDelete: 'cascade' }),
    chain: text('chain').notNull(),
    scannedAt: timestamp('scanned_at', { withTimezone: true }).notNull().defaultNow(),
    error: text('error'),
  },
  (t) => [primaryKey({ columns: [t.walletId, t.chain] })],
);

// ------------------------------------------------------------------ trades

/** Every trade submitted through the app, for status tracking and cost basis. */
export const trades = pgTable(
  'trades',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    side: text('side').notNull(), // 'buy' | 'sell'
    underlying: text('underlying').notNull(),
    tokenId: integer('token_id')
      .notNull()
      .references(() => tokens.id),
    fromChain: text('from_chain').notNull(),
    toChain: text('to_chain').notNull(),
    fromAddress: text('from_address').notNull(),
    toAddress: text('to_address').notNull(),
    fromToken: text('from_token').notNull(),
    toToken: text('to_token').notNull(),
    fromAmount: text('from_amount').notNull(),
    toAmountEst: text('to_amount_est').notNull(),
    /** Shares bought or sold (estimated at quote time). */
    shares: doublePrecision('shares').notNull(),
    /** USD paid (buy) or received (sell), estimated at quote time. */
    usd: doublePrecision('usd').notNull(),
    feesUsd: doublePrecision('fees_usd'),
    tool: text('tool'),
    txHash: text('tx_hash'),
    status: text('status').notNull().default('pending'), // pending | done | failed
    statusDetail: jsonb('status_detail'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trades_profile_idx').on(t.profileId, t.createdAt)],
);

// ------------------------------------------------------------------ history & alerts

/** Periodic portfolio value per profile, for the portfolio chart. */
export const portfolioSnapshots = pgTable(
  'portfolio_snapshots',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    value: doublePrecision('value').notNull(),
    ts: timestamp('ts', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('psnap_profile_ts_idx').on(t.profileId, t.ts)],
);

/** Price alerts on the Nasdaq/NYSE price. Triggered once, then kept for the inbox. */
export const alerts = pgTable(
  'alerts',
  {
    id: serial('id').primaryKey(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    symbol: text('symbol')
      .notNull()
      .references(() => underlyings.symbol),
    direction: text('direction').notNull(), // 'above' | 'below'
    price: doublePrecision('price').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    triggeredAt: timestamp('triggered_at', { withTimezone: true }),
    triggeredPrice: doublePrecision('triggered_price'),
    seenAt: timestamp('seen_at', { withTimezone: true }),
  },
  (t) => [index('alerts_profile_idx').on(t.profileId), index('alerts_open_idx').on(t.symbol).where(sql`${t.triggeredAt} is null`)],
);

// ------------------------------------------------------------------ wallet activity (outside bb)

/**
 * Stock-token movements found on-chain for a wallet: buys and sells made anywhere (Uniswap, other apps)
 * and plain transfers. One row per (wallet, chain, tx, token). Trades made in bb are in `trades`.
 */
export const walletActivity = pgTable(
  'wallet_activity',
  {
    id: serial('id').primaryKey(),
    walletId: integer('wallet_id')
      .notNull()
      .references(() => wallets.id, { onDelete: 'cascade' }),
    chain: text('chain').notNull(),
    txHash: text('tx_hash').notNull(),
    tokenId: integer('token_id')
      .notNull()
      .references(() => tokens.id),
    underlying: text('underlying').notNull(),
    /** buy | sell | receive | send */
    kind: text('kind').notNull(),
    /** Token units moved (raw integer, as a string). */
    raw: text('raw').notNull(),
    shares: doublePrecision('shares').notNull(),
    /** USD paid or received. Null when it couldn't be determined. */
    usd: doublePrecision('usd'),
    /** Where `usd` came from: 'stablecoin' (exact, from the swap's stablecoin leg) or 'reference' (shares × Nasdaq/NYSE price then). */
    usdSource: text('usd_source'),
    /** App the transaction went through (e.g. Uniswap), when recognized. */
    venue: text('venue'),
    /** Contract the wallet called. */
    txTo: text('tx_to'),
    blockNumber: bigint('block_number', { mode: 'number' }).notNull(),
    ts: timestamp('ts', { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex('wallet_activity_uniq').on(t.walletId, t.chain, t.txHash, t.tokenId), index('wallet_activity_wallet_ts_idx').on(t.walletId, t.ts)],
);

/** Last block scanned for activity, per wallet and chain. */
export const activityCursors = pgTable(
  'activity_cursors',
  {
    walletId: integer('wallet_id')
      .notNull()
      .references(() => wallets.id, { onDelete: 'cascade' }),
    chain: text('chain').notNull(),
    lastBlock: bigint('last_block', { mode: 'number' }).notNull(),
    /** First block covered (the lookback start). Anything earlier isn't scanned. */
    firstBlock: bigint('first_block', { mode: 'number' }).notNull(),
    /** True once history back to the lookback start is covered, or the node can't serve older blocks. */
    backfillDone: boolean('backfill_done').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.walletId, t.chain] })],
);
