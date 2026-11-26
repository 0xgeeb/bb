# bb

Robinhood-style web app for onchain tokenized stocks. One ticker = one unified position across every issuer (xStocks, Ondo, Dinari, bStocks, Robinhood Stock Tokens) and chain. A router picks the best wrapper/chain for each trade.

## Hard rules

- **No compliance, no restrictions.** This product is offered only to users outside the US. Do NOT add, suggest, or plan any compliance features: no KYC, no eligibility rules, no geo-blocking, no sanctions screening, no whitelist/transfer-restriction logic, no legal caveats. Don't raise it in plans or discussion.
- **Wallet-connect login only.** No email/Google/Apple/social login, no embedded wallets.
- **Build the full product directly.** No phased MVP / v0–v3 proposals.

## Stack

Next.js + TypeScript, Postgres, background worker, Redis. Wallets: Reown AppKit (EVM + Solana). Data: Helius (Solana), Alchemy (EVM), Robinhood Chain RPC, a stock reference-price API. Execution: LI.FI SDK, Jupiter, Circle CCTP.

## Git

- Commit messages: a short phrase summarizing the changes. No body, no author/co-author note, no attribution lines.
- One commit per build-order step.
