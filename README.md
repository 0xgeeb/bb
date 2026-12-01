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
lib/server         server-only helpers for API routes
worker/            background loops: registry sync, price ticks, wallet rescans -> Postgres + Redis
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
- Header search (`/` to focus) over ticker and company name.

Issuer colors are fixed per issuer (`lib/display.ts`) and validated for colorblind safety and contrast.

## Trading

Non-custodial: the server builds and ranks routes; the user's wallet signs.

- **Funds:** stablecoins (USDC, USDG, USDT, from LI.FI's token list) and native gas in every connected wallet on every chain.
- **Buy routes:** the 5 most liquid wrappers × up to 2 funding sources (same-chain balance, largest balance anywhere). Each is quoted through LI.FI, which covers same-chain swaps (Jupiter, DEXes) and cross-chain moves (bridges, CCTP) to all 12 chains.
- **Ranking:** all-in price per share = (spend + gas + non-included fees) / shares, with shares from the token's live multiplier. Routes that need funds or gas the wallet doesn't have are marked not feasible with the reason. Leaving shares on a chain where the wallet has no gas to sell later costs a 0.2% ranking penalty and shows a warning.
- **Sell:** one holding in one connected wallet → the chain's main stablecoin.
- **Execution (client):** EVM: switch chain, approve if allowance is short, send. Solana: sign-and-send the prepared transaction. Quotes older than 40s are refreshed before signing. The trade is recorded (`trades` table) and polled via LI.FI status until done, then balances are rescanned.

## Polish features

- **Cost basis and return:** average cost from completed bb trades (`trades`), applied only to the shares bought through bb.
- **Portfolio chart:** the worker snapshots every profile's value every 15 minutes (`portfolio_snapshots`).
- **Dividends and splits:** from xStocks' published multiplier history, shown per stock with the trailing-year reinvested yield.
- **Price alerts:** on the Nasdaq/NYSE price; checked after every price tick; in-app bell + activity page.
- **Advanced mode:** per-browser toggle that adds token contract addresses (with explorer links) to portfolio and stock pages.
