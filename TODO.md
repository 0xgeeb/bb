# TODO

What's left after the six build steps. Status as of 2026-12-01.

## Registry

All four discovery slices have run (2026-12-01). The worker now continues from the last saved slice, one every 6h, so it covers everything every 24h even across restarts.

Tokens in the registry: xStocks 13,615 deployments (1,520 stocks on 9 chains); Coinbase 435 (Base); Ondo 418; Robinhood Stock Tokens 120; bStocks 97.

About 15 tickers were skipped in slices 2–3 because Jupiter rate-limited Ondo-on-Solana searches (HTTP 429). The next pass of each slice picks them up; a Helius key removes the per-ticker search entirely.

## Bugs and fixes

- [x] **Worker slice counter resets on restart.** The slice is now stored in `registry_runs`; runs that collect nothing aren't recorded.
- [x] **Tests write to the dev database.** Tests now use `bb_test` (or `TEST_DATABASE_URL`), created, migrated and emptied by `test/global-setup.ts`.
- [x] **Node requests fail behind a VPN.** Node's 250ms per-address connect timeout broke every outbound request on high-latency links; `lib/server/network.ts` raises it to 2s.
- [ ] **Test data in the local database.** Profiles from my end-to-end tests are still there (some watch public holder wallets, and the worker scans them). `docker compose down -v` wipes everything.

## Not verified yet

- [ ] **Sign-in with a real browser wallet** (Phantom, MetaMask). Tested only with generated keys against the API.
- [ ] **A real trade.** Routing and quotes are tested live, but nothing has been signed and sent. Do one small buy (~$5) and one sell on EVM, Solana, and one cross-chain route, then check the trade settles, the activity entry, and the portfolio update.
- [ ] **Smart-contract wallets** (Safe, Coinbase Smart Wallet) for sign-in and approvals.

## Keys and infrastructure

- [ ] **Helius API key** (`HELIUS_API_KEY`, now `REPLACE_ME`). Lets the registry list every Ondo Solana token straight from the chain instead of searching one ticker at a time, and speeds up Solana reads.
- [ ] **Paid EVM RPCs** (Alchemy or similar, via `*_RPC_URL`). The first balance scan of a new wallet takes ~10s on public RPCs; Monad, HyperEVM and Ink are the slowest.
- [ ] **LI.FI API key.** No key is used now, so limits are the shared public ones.
- [ ] **Reference prices** come from Yahoo's unofficial endpoint. Use a paid feed before launch (Finnhub works as a fallback via `FINNHUB_API_KEY`, regular hours only).
- [ ] **Deployment:** hosting for the web app, worker, Postgres and Redis; production `SESSION_SECRET`; secure cookies over HTTPS.

## Product gaps

- [x] **Pages wait for data before showing anything.** Every page now renders its layout immediately with skeletons where data is loading; the portfolio no longer blocks on a new wallet's first scan (chains are saved as they finish and fill in while polling); the home page picks portfolio vs. landing on the server from the session cookie.
  - [ ] Still client-fetched: sections load in the browser after the page appears. Server-rendering the data itself would remove the remaining round trip.
  - [ ] Check production speed with `npm run build && npm start` (dev compiles each page on first visit).

- [x] **Coinbase Tokenized Stocks (Base)** added from Coinbase's official list (`api.coinbase.com/v1/tokenized-stocks`), share ratio via on-chain `uiMultiplier()`.
- [ ] **Dinari dShares** aren't included: no public token list, and their API needs an enterprise key.
- [ ] **Ondo on EVM chains** has no on-chain multiplier, so tokens are counted 1:1 with shares, which can show a small false premium. Find Ondo's ratio source (their oracle or API).
- [ ] **Solana routes need a connected Solana wallet before they show a price.** Quote with a placeholder address so users can compare prices before connecting one.
- [ ] **Gas refuel:** when a buy lands on a chain where the wallet has no gas, add a small native-token top-up to the route instead of only warning.
- [ ] **Unknown tokens in wallets:** scans only check registry tokens. Fingerprint-check unfamiliar tokens found in a wallet and add the genuine ones.
- [x] **Activity from outside bb** (first version): buys, sells and transfers of NVDA, SPY, GOOGL and AAPL tokens on EVM chains, 14-day lookback where free nodes allow, and they count toward cost basis. Tradeoffs are listed in README "Activity".
  - [ ] Widen beyond four stocks: needs an indexer (Alchemy `alchemy_getAssetTransfers`) or paid RPCs without the address-per-query limits.
  - [ ] Ethereum, Monad and HyperEVM history: free nodes serve almost none; needs paid `*_RPC_URL`s.
  - [ ] Solana activity via Helius parsed transactions.
  - [ ] Exact USD for ETH-paid trades (read the ETH leg from traces or the WETH unwrap) instead of the reference-price estimate.
- [ ] **Alerts** are in-app only (no email by design). Consider browser push notifications.
- [ ] **Live updates** use polling. Redis pub/sub is already published by the worker (`bb:quotes`); add server-sent events.
- [ ] **Trust levels:** Ondo on Robinhood Chain and Solana, and Robinhood Stock Tokens, are matched against pinned tokens rather than issuer-published addresses. Replace them with official anchors when issuers publish them.
