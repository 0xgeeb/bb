# TODO

What's left after the six build steps. Status as of 2026-12-01.

## Registry

All four discovery slices have run (2026-12-01). The worker now continues from the last saved slice, one every 6h, so it covers everything every 24h even across restarts.

Tokens in the registry: xStocks 13,615 deployments (1,520 stocks on 9 chains); Coinbase 435 (Base); Ondo 418; Robinhood Stock Tokens 120; bStocks 97.

About 15 tickers were skipped in slices 2–3 because Jupiter rate-limited Ondo-on-Solana searches (HTTP 429). The next pass of each slice picks them up; a Helius key removes the per-ticker search entirely.

## Activity system (trades made outside bb)

The activity tab lists trades made in bb plus stock-token activity found on-chain for every EVM wallet on the profile: buys and sells made in any app (Uniswap, Aerodrome, aggregators) and plain transfers in and out. A transaction bb itself recorded is shown once, as the bb trade. Code: `lib/activity`. Full write-up: README "Activity".

**How it works**

- Every 2 minutes the worker asks each chain's node for `Transfer` logs of the tracked stock tokens to or from each wallet (`eth_getLogs`), then reads each matching transaction's receipt.
- Each transaction is classified from the wallet's net token flows:
  - stablecoin out + stock in → **buy**, exact USD
  - stock out + stablecoin in → **sell**, exact USD
  - paid or received in ETH (or the chain's native coin) through an app → **buy/sell**, USD = the ETH amount × the ETH price at the time; when the ETH amount can't be read, shares × the Nasdaq/NYSE price, shown with "≈"
  - stock in, wallet didn't send the tx → **receive**; stock out sent straight to someone → **send**
- A cursor per wallet and chain (`activity_cursors`) means each run only covers new blocks. Leftover query budget (40 per wallet, chain and run) extends history backwards until 14 days are covered or the node runs out of history.
- Opening the activity tab starts the first scan of any wallet never scanned before.
- Outside buys and sells now count toward cost basis.

**Tradeoffs we're making**

- **Only four stocks:** NVDA, SPY, GOOGL, AAPL (every issuer's version; `ACTIVITY_TICKERS` in `lib/activity/scan.ts`). Free public nodes cap how many token addresses one log query may name.
- **EVM only.** Solana needs a real Helius key.
- **History depends on the chain's free node:**
  - 14 days: Base, Arbitrum, Optimism, Mantle
  - builds up to 14 days over a few runs: Robinhood Chain, BSC, Ink
  - ~0.7 days, then only new activity: Ethereum (no free node serves older logs)
  - minutes: Monad; HyperEVM is often rate-limited
  - A paid `*_RPC_URL` per chain lifts these limits.
- **ETH sales older than a few minutes can fall back to an estimate.** ETH a seller receives arrives as an internal transfer; it's read from the wallet's balance change (needs recent state on the node) or the router's WETH unwrap.
- **Some buys show as "received":** relayer or intent-based swaps and Coinbase-app mints, where the wallet didn't send the transaction itself.
- **App names** come from a short list of known router contracts; others show as "in another app" (the NVDAc test buy went through an unrecognized contract).
- **Share counts use today's multiplier**, not the one at trade time (difference well under 1%).
- **Load:** every EVM wallet in the database is scanned every 2 minutes, including watched addresses and the old test wallets. A wallet's first scan takes 1–2 minutes; later runs take 15–20 seconds.

**Next steps**

- [ ] Widen beyond four stocks: an indexer (Alchemy `alchemy_getAssetTransfers`) or paid RPCs without the address-per-query limits.
- [ ] Real history on Ethereum, Monad and HyperEVM: paid `*_RPC_URL`s.
- [ ] Solana activity via Helius parsed transactions.
- [x] Exact USD for ETH-paid trades: the ETH leg (value sent, WETH moved, balance change or WETH unwrap) × ETH price at the time. Your Base buy now shows $8.44 for 0.005 ETH instead of "≈".
- [x] Recognize more swap apps (`VENUES` in `lib/activity/classify.ts`): added Uniswap SwapRouter02/V2, older 1inch and ParaSwap routers, Odos v3, OpenOcean, Bebop, Velodrome, PancakeSwap V2. Add more as unrecognized routers show up.
- [x] Show the venue (app/router) and the wallet on each activity entry. Also added the Base Universal Router your Uniswap buy went through; routers added later now apply to rows already saved.

## Bugs and fixes

- [x] **Worker slice counter resets on restart.** The slice is now stored in `registry_runs`; runs that collect nothing aren't recorded.
- [x] **Tests write to the dev database.** Tests now use `bb_test` (or `TEST_DATABASE_URL`), created, migrated and emptied by `test/global-setup.ts`.
- [x] **Node requests fail behind a VPN.** Node's 250ms per-address connect timeout broke every outbound request on high-latency links; `lib/server/network.ts` raises it to 2s.
- [ ] **Test data in the local database.** Profiles from my end-to-end tests are still there (some watch public holder wallets, and the worker scans them). `docker compose down -v` wipes everything.

## Not verified yet

- [x] **Sign-in with a real browser wallet.** Confirmed by hand.
- [x] **Outside trade in activity.** A stock buy made on Base outside bb showed up on the activity page.
- [ ] **A real trade.** Routing and quotes are tested live, but nothing has been signed and sent. Do one small buy (~$5) and one sell on EVM, Solana, and one cross-chain route, then check the trade settles, the activity entry, and the portfolio update.
- [ ] **Smart-contract wallets** (Safe, Coinbase Smart Wallet) for sign-in and approvals.
  - [x] Sign-in now checks contract-wallet signatures (ERC-1271/6492) on every supported EVM chain, not just Ethereum, so a Safe that only exists on Base or Arbitrum can sign in. Ordinary wallets are checked locally with no RPC call. Still needs a try with a real Safe and Coinbase Smart Wallet.

## Keys and infrastructure

- [ ] **Helius API key** (`HELIUS_API_KEY`, now `REPLACE_ME`). Lets the registry list every Ondo Solana token straight from the chain instead of searching one ticker at a time, and speeds up Solana reads.
- [ ] **Paid EVM RPCs** (Alchemy or similar, via `*_RPC_URL`). The first balance scan of a new wallet takes ~10s on public RPCs; Monad, HyperEVM and Ink are the slowest.
- [ ] **LI.FI API key.** No key is used now, so limits are the shared public ones.
- [ ] **Reference prices** come from Yahoo's unofficial endpoint. Use a paid feed before launch (Finnhub works as a fallback via `FINNHUB_API_KEY`, regular hours only).
- [ ] **Deployment:** hosting for the web app, worker, Postgres and Redis; production `SESSION_SECRET`; secure cookies over HTTPS.

## Product gaps

- [x] **Pages wait for data before showing anything.** Every page now renders its layout immediately with skeletons where data is loading; the portfolio no longer blocks on a new wallet's first scan (chains are saved as they finish and fill in while polling); the home page picks portfolio vs. landing on the server from the session cookie.
  - [x] Server-render the data: the home page (portfolio + chart, or top stocks), stock page, activity page and the signed-in profile are now loaded on the server and arrive in the HTML (`lib/server/prefetch.tsx`, React Query hydration). Time-zone dependent text (dates, "updated 3 min ago") fills in right after load.
  - [x] Check production speed with `npm run build && npm start`. Measured 2026-12-01 against the local database: every page's HTML in ~10ms; APIs 3–30ms warm (`/api/stocks/[symbol]/chart` 0.44s and `/api/activity` 0.3s on their first call, while they fetch). The real cost is the browser: ~774KB of gzipped JavaScript (2.6MB raw) on first load, almost all of it the wallet stack (Reown AppKit, wagmi, Solana web3).
  - [ ] Load the wallet stack (AppKit, wagmi, Solana) only when it's needed, e.g. after the page is interactive or on "Connect wallet", to cut the first-load JavaScript.

- [x] **Coinbase Tokenized Stocks (Base)** added from Coinbase's official list (`api.coinbase.com/v1/tokenized-stocks`), share ratio via on-chain `uiMultiplier()`.
- [ ] **Dinari dShares** aren't included: no public token list, and their API needs an enterprise key.
- [ ] **Ondo on EVM chains** has no on-chain multiplier, so tokens are counted 1:1 with shares, which can show a small false premium. Find Ondo's ratio source (their oracle or API).
  - Found (2026-12-01): Ondo's GM API has it, `GET https://api.gm.ondo.finance/v1/assets/{symbol}/shares-multiplier?range=1day` → `history[].sharesMultiplier` (shares per token, changes in steps on dividends and splits), but it needs an `x-api-key` (request from onboarding@ondo.finance). The token contracts have no getter (checked `sharesMultiplier()`, `multiplier()`, `uiMultiplier()` etc. on AAPLon); the docs say an on-chain oracle is "in development". **Blocked on an Ondo API key**: with one, read the multiplier per symbol in the price tick and switch Ondo EVM tokens to a ratio share model.
- [x] **Solana routes need a connected Solana wallet before they show a price.** Routes to a chain with no connected wallet of its kind (Solana or EVM) are now quoted to a placeholder address: the price shows, the route asks to connect a wallet, and no transaction is returned.
- [x] **Gas refuel:** cross-chain buys landing where the wallet has no gas now include a native-coin top-up ($1.50, $5 on Ethereum, at most 10% of the buy) taken from the amount: a second small LI.FI swap signed right after the trade. LI.FI's built-in `fromAmountForGas` was tried first but Relay and LI.FI Intents, the usual winners, ignore it.
  - [ ] Not tried with a real wallet yet (part of the real-trade check below).
- [ ] **Unknown tokens in wallets:** scans only check registry tokens. Fingerprint-check unfamiliar tokens found in a wallet and add the genuine ones.
  - [x] Solana: each scan lists every Token-2022 mint the wallet holds; unlisted ones whose mint authority is an issuer's (xStocks `7pt9tkct…`, Ondo `9foMHsSD…`) and whose on-chain metadata names a known stock are added (source `wallet`) and counted right away (`lib/registry/wallet-discovery.ts`).
  - [ ] EVM: listing a wallet's unknown tokens needs an indexer (Alchemy `alchemy_getTokenBalances`). **Blocked on the Alchemy key.**
- [x] **Activity from outside bb**: first version done, see "Activity system" above.
- [x] **Leaderboard.** Rank profiles by the total value of tokenized stocks held across their signed (verified) wallets. Only wallets that signed a message count; watch-only addresses never do.
  - `/leaderboard` (in the nav): rank, the profile's top wallet address (+N more), top 3 stocks, value and day change; top 100 plus your own row if you're further down. Ranked from stored balances of verified wallets only, cached for a minute (`lib/portfolio/leaderboard.ts`, tested to ignore watched wallets).
- [x] **Wallets attach to a profile only by signing, never by connecting.** Someone can connect a wallet that isn't theirs (watch-only or impersonator wallet modes), so a connected-but-unsigned wallet must not be added to the profile, sign in, or count toward the leaderboard. Today linking already goes through `prove()` → `/api/auth/verify` (signature), and pasted addresses are stored `verified = false`; check every path (AppKit connect events, auto-reconnect, merge) keeps it that way, and keep watch-only wallets out of anything that ranks or credits a profile.
  - Checked: nothing on the client reacts to connect or reconnect events; the only way in is the "Sign in" / "Link" buttons calling `prove()`. On the server, `verified = true` is only ever written after `verifyAndSignIn` checks a signature over a one-time challenge; pasting an address can't verify it; a wallet already on another profile links nothing until the user picks a profile; merging keeps watched addresses watch-only. Placing trades (`recordTrade`, router) already only uses verified wallets. Tests for each case are in `lib/auth/profiles.test.ts`.
- [ ] **Alerts via Telegram.** Alerts are in-app only now; send them as Telegram messages (link a Telegram chat to the profile, deliver from the worker).
- [x] **Live updates** now arrive as server-sent events (`/api/stream`): new prices, fired alerts and new on-chain activity refresh the page right away; polling only runs as a 5-minute fallback while connected.
- [ ] **Trust levels:** Ondo on Robinhood Chain and Solana, and Robinhood Stock Tokens, are matched against pinned tokens rather than issuer-published addresses. Replace them with official anchors when issuers publish them.
- [x] **Show data caveats on the site.** Tokens now carry short labels ("Counted 1:1", "Ratio not read yet", "Pinned token") with a tooltip, on the stock page's token list and portfolio holdings, with full notes under each list; "≈" activity values have a tooltip; how-it-works has a section on them (`lib/core/caveats.ts`). Ondo EVM tokens counted 1:1 with shares, pinned-token trust levels, estimated (≈) USD values and similar cases should be visible on the relevant token, position and activity views, not just in this file.
- [x] the profile info in the db should associate all connected wallets with one profile, then keep the profile in local storage so you dont log out, then on another device any one of the connected wallets with that profile should load the profile, if 2 profiles with same wallet show both and ask user which one is correct
  - Every connected (signed) wallet belongs to exactly one profile, and signing in with any of them on any device opens that profile.
  - The browser keeps a 1-year resume token in localStorage; when the session cookie is missing it signs back in automatically. The 30-day cookie is also renewed daily while you use the site. Only "Sign out" forgets the profile.
  - Linking a wallet that's already on another profile opens "This wallet is on two profiles": both profiles' wallets side by side, pick one, and the other's wallets, trades and alerts merge into it (`mergeProfiles`).
- [x] all clickable actions should use the cursor-pointer, non clickable actions don't
  - One global rule in `app/globals.css`: buttons, options, selects, summaries, checkboxes/radios and their labels get the pointer (links already do); disabled controls get the normal arrow. Checked in Chrome on the stock, wallets and portfolio pages.