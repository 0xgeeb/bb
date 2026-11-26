# bb

One brokerage-style app for every onchain tokenized stock. See `CLAUDE.md` for project rules and `idea.txt` for the pitch.

## Layout

```
packages/core      chains, issuers (+ "what you own" badges), share math, http utils
packages/db        Drizzle schema + migrations (Postgres)
packages/registry  token registry: discovery, verification, persistence
packages/prices    on-chain quotes + NYSE/Nasdaq reference prices, premium calc
apps/worker        background loops: registry sync, price ticks → Postgres + Redis
```

## Running

```sh
cp .env.example .env          # optionally set dedicated RPCs (Helius for Solana enables full Ondo enumeration)
docker compose up -d          # Postgres :5433, Redis :6380
npm install
npm run db:migrate
npm run registry:sync         # or: -- --tickers NVDA,TSLA --dry
npm run prices -- NVDA TSLA   # one tick + premium table
npm run worker                # long-running loops
npm test && npm run typecheck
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
