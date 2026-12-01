import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'How it works · bb' };

export default function HowItWorks() {
  return (
    <article className="max-w-prose space-y-10">
      <header className="space-y-3">
        <h1 className="font-serif text-5xl tracking-tight">How bb counts your shares</h1>
        <p className="text-lg text-muted">The same stock exists as many different tokens. Here is how bb finds the real ones and turns them into one number.</p>
      </header>

      <section className="space-y-3">
        <h2 className="text-xl font-medium">Finding genuine tokens</h2>
        <p>
          Anyone can deploy a token called NVDAx. bb only lists a token when it can tie it to the issuer. xStocks and Coinbase tokens come straight from the issuers’ own lists. For Ondo, Robinhood and Binance, bb starts from an address the issuer published and reads its contract’s on-chain fingerprint. Newly found tokens are listed only if their fingerprint matches.{' '}
          <Link href="/issuers" className="text-cobalt hover:underline">
            Every issuer and token
          </Link>
          .
        </p>
        <dl className="space-y-2 text-sm">
          <div>
            <dt className="font-medium">Listed by issuer</dt>
            <dd className="text-muted">The issuer’s API or announcement names this exact address.</dd>
          </div>
          <div>
            <dt className="font-medium">Verified on-chain</dt>
            <dd className="text-muted">Its fingerprint matches a token the issuer published.</dd>
          </div>
          <div>
            <dt className="font-medium">Matched on-chain</dt>
            <dd className="text-muted">Its fingerprint matches a well-traded token from the same issuer, but the issuer hasn’t published an address on this chain.</dd>
          </div>
        </dl>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-medium">Turning tokens into shares</h2>
        <p>
          Issuers handle dividends and splits differently. Some raise your token balance, some keep the balance and change a multiplier, some pay dividends separately. bb reads each token’s live multiplier, so 1 NVDA on Robinhood Chain and 1 NVDAx on Solana are both counted in shares of NVIDIA, not in tokens.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-medium">Where the numbers are less exact</h2>
        <p>bb marks these cases wherever the token appears, with a short label you can hover for details.</p>
        <dl className="space-y-2 text-sm">
          <div>
            <dt className="font-medium text-caution">Counted 1:1</dt>
            <dd className="text-muted">
              Ondo tokens on EVM chains have no share ratio on-chain, so one token is counted as one share. Ondo reinvests dividends into the token, so over time one token can be worth slightly more than one share, which shows up as a small premium.
            </dd>
          </div>
          <div>
            <dt className="font-medium text-caution">Ratio not read yet</dt>
            <dd className="text-muted">The token has an on-chain share ratio, but bb hasn’t read it yet. It’s counted 1:1 until the next price update.</dd>
          </div>
          <div>
            <dt className="font-medium text-caution">Pinned token</dt>
            <dd className="text-muted">
              Ondo on Robinhood Chain and Solana, and Robinhood’s own stock tokens: the issuer hasn’t published these addresses, so bb pinned a well-traded token itself and matches the rest against it.
            </dd>
          </div>
          <div>
            <dt className="font-medium">≈ on activity</dt>
            <dd className="text-muted">
              A trade made outside bb with neither a stablecoin nor the chain’s coin (ETH, BNB…) visible in the transaction is valued at the Nasdaq/NYSE price at that time, not the amount actually paid.
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-medium">Premium and discount</h2>
        <p>
          Each token’s on-chain price per share is compared with the latest Nasdaq or NYSE price, including pre-market and after-hours. A positive premium means you pay more on-chain than the stock trades for. Gaps tend to widen at night and on weekends, when the stock market is closed and on-chain liquidity is thin.
        </p>
      </section>
    </article>
  );
}
