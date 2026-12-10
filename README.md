# bb

One brokerage-style app for every onchain tokenized stock. See `CLAUDE.md` for project rules and `idea.txt` for the pitch.

## Layout

One Next.js project. Server-side modules live under `lib/` and are shared by the app and the worker.

```
app/               pages and API routes
components/        UI components
lib/core           chains, issuers (+ "what you own" badges), share math, http utils
lib/db             Drizzle schema + migrations (Postgres)
lib/registry       token registry: discovery, verification, persistence
lib/prices         on-chain quotes + NYSE/Nasdaq reference prices, premium calc
lib/auth           wallet-signature sign-in (EVM incl. ERC-1271/6492, Solana ed25519), sessions, profiles
lib/market         stock detail (wrappers, premiums, lowest price), search, Nasdaq/NYSE price history
lib/trade          router + execution: funds, LI.FI quotes, ranking, trade records
lib/portfolio      balance scanning (Multicall3 on EVM, token accounts on Solana) and unified positions
lib/activity       on-chain activity (buys, sells, transfers made outside bb) from Transfer logs
lib/server         server-only helpers for API routes
worker/            background loops: registry sync, price ticks, wallet rescans, activity scans -> Postgres + Redis
```

## Running

```sh
npm install
npm run dev                   # starts Docker services, applies migrations, runs web (:3000) + worker
```

Ctrl+C stops the web server, the worker and the Postgres/Redis containers (data is kept).

`.env` at the repo root holds `DATABASE_URL`, `REDIS_URL`, `NEXT_PUBLIC_REOWN_PROJECT_ID`, `SESSION_SECRET`, `HELIUS_API_KEY` and optional per-chain `*_RPC_URL` overrides.

Other scripts:

```sh
npm run registry:sync         # or: -- --tickers NVDA,TSLA --dry
npm run prices -- NVDA TSLA   # one tick + premium table
npm run dev:web               # web only, no worker (start services with `npm run services`)
npm run services:stop         # stop Postgres/Redis
npm test && npm run typecheck # tests use a separate `bb_test` database (or TEST_DATABASE_URL)
```

## Registry: how tokens get in

| Issuer | Source | Verification |
|---|---|---|
| xStocks | `api.xstocks.fi` public asset list (all chains) | official |
| Ondo | DexScreener (EVM), Solana mint-authority scan or Jupiter verified search | proxy beacon / mint authority must match an anchor token |
| Robinhood Stock Tokens | seed list + DexScreener on Robinhood Chain | beacon match |
| bStocks | Binance announcements (seed) + DexScreener on BSC | beacon match |
| Dinari | — (no public address list; Enterprise API needs a key) | — |

Anchors live in `packages/registry/src/anchors.ts`. A discovered token is accepted only if its ERC-1967 beacon (or impl / bytecode hash) or Solana mint authority equals its issuer's anchor on that chain, so copycat tokens with the same symbol are rejected.

## Share math

Each token has a `shareModel`:

- `rebasing`: `balanceOf` is already share-equivalent (xStocks EVM)
- `ui_multiplier`: shares = raw × `uiMultiplier()`/1e18 (Robinhood, bStocks)
- `scaled_ui`: Token-2022 Scaled UI Amount multiplier (xStocks/Ondo on Solana)
- `unit`: no on-chain multiplier (Ondo EVM)

Prices are normalized to **per share**, and premium is `pricePerShare / reference − 1`, where reference is the latest print including pre/post-market.

## Accounts

Wallet connect only. A profile is a set of wallets:

- **Connected** wallets proved ownership by signing a one-time challenge (`/api/auth/challenge` → `/api/auth/verify`). Any of them signs in to the same profile. Signing while signed in links the wallet.
- **Watched** addresses are pasted and read-only.

A verified address belongs to exactly one profile. The session is an httpOnly HS256 JWT cookie (`SESSION_SECRET`).

## Portfolio

`GET /api/portfolio` returns one position per stock, merged across every wallet, issuer and chain on the profile.

- **Scanning:** EVM wallets are read with Multicall3 (`balanceOf` for every registry token, ~800 calls per request) on all 11 EVM chains. Solana wallets via `getTokenAccountsByOwner` on both token programs. Balances are stored per (wallet, chain); a chain that fails keeps its last balances and is reported in `scanErrors`.
- **Shares:** computed at scan time. EVM `ui_multiplier` tokens read `uiMultiplier()` live; Solana uses the RPC's `uiAmount`, which already applies the active Scaled-UI multiplier.
- **Freshness:** stale-while-revalidate. Wallets never scanned are scanned before answering; balances older than 60s are served immediately and rescanned in the background (`refreshing: true`). `?refresh=1` forces a scan. The worker rescans wallets older than 5 minutes.
- **Value:** each holding at its on-chain price per share, falling back to the Nasdaq/NYSE price. Day change uses the reference price move. Premium is share-weighted across your wrappers.

## Pages

- `/` signed out: pitch, connect wallet, most-traded stocks. Signed in: portfolio (total, day change, one row per stock with a wrapper-mix bar; expand for per-wrapper detail).
- `/stock/[symbol]`: Nasdaq/NYSE price and chart (1D–1Y, hover crosshair, table view), your position, every on-chain token with price per share, premium, liquidity and the lowest-priced liquid one, plus plain-language "what each token gives you".
- `/wallets`: connected and watched wallets, plus the "Show contract details" (advanced) toggle.
- `/activity`: trade history with live status, and price alerts.
- `/how-it-works`: how tokens are verified and counted.
- `/issuers` and `/issuers/[issuer]`: every issuer side by side with the same standardized facts (`profile` + `badge` in `lib/core/issuers.ts`), live registry counts and DEX liquidity/venues (`token_pools`, refreshed daily by the worker from DexScreener), and a searchable list of every ticker with its addresses. `npm run tstocks:info` writes the same data to `tstocks_info/` (`issuers.txt` with your notes kept across runs, plus `<issuer>-tickers.txt`).
- `/leaderboard`: profiles ranked by the value of tokenized stocks in their signed wallets (`lib/portfolio/leaderboard.ts`, from stored balances, cached a minute). Watched addresses never count. Shows the top 100 plus your own rank.
- Header search (`/` to focus) over ticker and company name.

Issuer colors are fixed per issuer (`lib/display.ts`) and validated for colorblind safety and contrast.

## Trading

Non-custodial: the server builds and ranks routes; the user's wallet signs.

- **Funds:** stablecoins (USDC, USDG, USDT, from LI.FI's token list) and native gas in every connected wallet on every chain.
- **Buy routes:** the 5 most liquid wrappers × up to 2 funding sources (same-chain balance, largest balance anywhere). Each is quoted through LI.FI, which covers same-chain swaps (Jupiter, DEXes) and cross-chain moves (bridges, CCTP) to all 12 chains.
- **Ranking:** all-in price per share = (spend + gas + non-included fees) / shares, with shares from the token's live multiplier. Routes that need funds or gas the wallet doesn't have are marked not feasible with the reason. A cross-chain buy landing where the wallet has no gas swaps a small part of the amount into that chain's native coin with a second transaction signed right after the trade (`gasTopUp`). When that isn't possible (same-chain buys, no quote), leaving shares on a chain without gas to sell later costs a 0.2% ranking penalty and shows a warning.
- **Sell:** one holding in one connected wallet → the chain's main stablecoin.
- **Execution (client):** EVM: switch chain, approve if allowance is short, send. Solana: sign-and-send the prepared transaction. Quotes older than 40s are refreshed before signing. The trade is recorded (`trades` table) and polled via LI.FI status until done, then balances are rescanned.

## Polish features

- **Cost basis and return:** average cost from completed bb trades (`trades`) plus buys and sells found on-chain (`wallet_activity`, see Activity), applied only to the shares whose cost is known.
- **Portfolio chart:** the worker snapshots every profile's value every 15 minutes (`portfolio_snapshots`).
- **Dividends and splits:** from xStocks' published multiplier history, shown per stock with the trailing-year reinvested yield.
- **Price alerts:** on the Nasdaq/NYSE price; checked after every price tick; in-app bell + activity page.
- **Live updates:** the worker publishes on Redis (`bb:quotes` after every price tick, `bb:events` when alerts fire or new on-chain activity is saved); `/api/stream` forwards them to the browser as server-sent events, filtered to the viewer's profile and wallets, and `lib/useLive.ts` refreshes the affected queries. While the stream is open, polling drops to a 5-minute safety net.
- **Advanced mode:** per-browser toggle that adds token contract addresses (with explorer links) to portfolio and stock pages.

## Activity (trades made outside bb)

The activity page lists trades made in bb plus stock-token activity found on-chain for every EVM wallet on the profile: buys and sells made in any app (Uniswap, Aerodrome, aggregators), and plain transfers in and out. It runs on free public RPCs only, so it's deliberately narrow while testing.

**How it works** (`lib/activity`): the worker runs every 2 minutes. Per wallet address and chain it asks the node for ERC-20 `Transfer` logs of the tracked stock tokens to or from the address (`eth_getLogs`), keeping a cursor (`activity_cursors`) so each run only covers new blocks. For every transaction found it reads the receipt and classifies it from the wallet's net token flows (`classify.ts`, unit-tested):

| Stock | Stablecoin (USDC/USDT/USDG) | Wallet sent the tx | Result |
|---|---|---|---|
| in | out | – | **buy**, exact USD |
| out | in | – | **sell**, exact USD |
| in | – | yes, through an app | **buy**, USD from the native coin paid, else estimated |
| out | – | yes, through an app | **sell**, USD from the native coin received, else estimated |
| in | – | no | **receive** |
| out | – | called the token directly | **send** |

Entries go in `wallet_activity`, one per (wallet, chain, tx, token). A transaction bb itself recorded (same tx hash in `trades`) is shown once, as the bb trade. Opening the activity page starts the first scan of any wallet that has never been scanned.

**Tradeoffs we're making (all deliberate, revisit before launch):**

- **Only four stocks:** NVDA, SPY, GOOGL and AAPL (`ACTIVITY_TICKERS` in `lib/activity/scan.ts`), every issuer's version, 3–12 tokens per chain. Public nodes cap how many token addresses one log query may name (publicnode's BSC endpoint: 10), and scanning all ~1,500 tokens per chain would need one query per batch of 10. Activity in any other stock doesn't appear.
- **EVM only.** Solana activity needs Helius's parsed-transaction API (a real `HELIUS_API_KEY`); Solana wallets show only trades made in bb.
- **14-day lookback, where the node allows it.** Free nodes limit how far back and how wide one log query can go. Measured on 2026-12-01 for one wallet:

  | Chain | Node used for logs | Max blocks per query | History reached |
  |---|---|---|---|
  | Base, Mantle | publicnode | 50,000 | 14 days (Base after ~3 runs) |
  | Arbitrum | arb1.arbitrum.io (publicnode only keeps ~100 blocks) | 50,000 | 14 days |
  | Optimism | mainnet.optimism.io (publicnode only keeps recent blocks) | 10,000 | 14 days |
  | Robinhood Chain | rpc.mainnet.chain.robinhood.com | 50,000 | grows ~5 days per run, reaches 14 |
  | BSC | publicnode, 10 tokens per query | 5,000 | grows ~2 days per run |
  | Ink | rpc-gel.inkonchain.com | 1,000 | grows ~1 day per run |
  | Ethereum | publicnode (no free node tried serves old logs) | 5,000 | **~0.7 days**, then only new activity |
  | Monad | rpc.monad.xyz | ~100 | **minutes**; effectively new activity only |
  | HyperEVM | rpc.hyperliquid.xyz | 1,000 | **often rate-limited**; retried every run |

  Each run spends at most 40 log queries per wallet and chain: first on catching up to the newest block, then on extending history backwards until 14 days are covered or the node stops serving older blocks. Setting a paid `*_RPC_URL` (Alchemy etc.) for a chain lifts these limits; Ethereum, Monad and HyperEVM need it for real history.
- **USD values are sometimes estimates.** When a swap has a stablecoin leg (USDC/USDT/USDG), the amount is exact. When it was paid or received in the chain's native coin (ETH, BNB…), the amount of the coin is read from the transaction (value sent, wrapped-coin transfers, the wallet's balance change, or the router's WETH unwrap) and valued at the coin's price at that time (Yahoo 5-minute closes, `lib/prices/native.ts`). Otherwise (paid in another token, or the node has pruned the state needed) the value is shares × the Nasdaq/NYSE price at that time, marked "≈" on the page. The worker re-prices old estimated rows once per start (`repriceActivity`).
- **Classification is heuristic.** Buys through relayers or intent systems (the wallet didn't send the transaction) and Coinbase-app mints show as "received". Swaps of one stock for another get no USD value. Transfers between your own wallets show as a send and a receive.
- **App names** come from a short list of known router addresses (`VENUES` in `classify.ts`); anything else shows as "in another app".
- **Share counts use today's multiplier** for multiplier tokens (Robinhood, bStocks, Coinbase, xStocks on Solana), not the multiplier at the time of the trade; the difference is the dividends reinvested since (well under 1%).
- **Cost basis** now includes buys and sells found on-chain with a USD value (exact or estimated). Transfers in carry no cost, so shares received from elsewhere still have no return shown.
- **Load:** the first scan of one wallet takes about 1–2 minutes (all chains in parallel, mostly waiting on slow nodes); later runs take 15–20 seconds. Every EVM wallet on every profile is scanned every 2 minutes, including watched addresses.
