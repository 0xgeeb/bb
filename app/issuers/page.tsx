import type { Metadata } from 'next';
import Link from 'next/link';
import { IssuerFacts, fmtCompactUsd } from '@/components/IssuerFacts';
import { chainName, issuerColor } from '@/lib/display';
import { issuerOverview, poolsUpdatedAt } from '@/lib/market/issuers';
import { db } from '@/lib/server/db';

export const metadata: Metadata = { title: 'Issuers · bb' };

export default async function IssuersPage() {
  const [issuers, updated] = await Promise.all([issuerOverview(db()), poolsUpdatedAt(db())]);
  const listed = issuers.filter((o) => o.deployments > 0);
  const total = listed.reduce((a, o) => a + o.deployments, 0);

  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <h1 className="font-serif text-5xl tracking-tight">Who issues tokenized stocks</h1>
        <p className="max-w-prose text-lg text-muted">
          Every issuer bb reads, on every chain: what the tokens are, what backs them, and where they trade. {total.toLocaleString('en-US')} tokens from {listed.length} issuers.
        </p>
      </header>

      <div className="overflow-x-auto rounded-[3px] bg-surface ring-1 ring-line">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2.5 font-normal">Issuer</th>
              <th className="px-4 py-2.5 text-right font-normal">Stocks</th>
              <th className="hidden px-4 py-2.5 font-normal sm:table-cell">Chains</th>
              <th className="px-4 py-2.5 text-right font-normal">Liquidity</th>
              <th className="hidden px-4 py-2.5 text-right font-normal md:table-cell">24h volume</th>
            </tr>
          </thead>
          <tbody>
            {issuers.map((o) => (
              <tr key={o.key} className="border-t border-line align-top">
                <td className="px-4 py-3">
                  <a href={`#${o.key}`} className="flex items-center gap-2 font-medium hover:text-cobalt">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: issuerColor(o.key) }} aria-hidden />
                    {o.info.name}
                  </a>
                </td>
                <td className="px-4 py-3 text-right">{o.stocks ? o.stocks.toLocaleString('en-US') : '—'}</td>
                <td className="hidden px-4 py-3 text-muted sm:table-cell">{o.chains.length ? o.chains.map((c) => chainName(c.chain)).join(', ') : 'Not tracked yet'}</td>
                <td className="px-4 py-3 text-right">{o.deployments ? fmtCompactUsd(o.liquidityUsd) : '—'}</td>
                <td className="hidden px-4 py-3 text-right md:table-cell">{o.deployments ? fmtCompactUsd(o.volume24hUsd) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="-mt-9 text-xs text-muted">Liquidity and volume: all DEX pools for each issuer’s tokens{updated ? `, as of ${updated.toISOString().slice(0, 10)}` : ''} (DexScreener).</p>

      {issuers.map((o) => (
        <section key={o.key} id={o.key} className="scroll-mt-6 space-y-5 border-t border-line pt-10">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="flex items-center gap-2.5 text-2xl font-medium">
              <span className="size-3 rounded-full" style={{ background: issuerColor(o.key) }} aria-hidden />
              {o.info.name}
            </h2>
            {o.deployments > 0 && (
              <Link href={`/issuers/${o.key}`} className="text-sm text-cobalt hover:underline">
                All {o.stocks.toLocaleString('en-US')} tickers and addresses
              </Link>
            )}
          </div>
          <IssuerFacts o={o} />
        </section>
      ))}
    </div>
  );
}
