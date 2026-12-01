import type { IssuerOverview } from '@/lib/market/issuers';
import { chainName } from '@/lib/display';

const compactUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
export const fmtCompactUsd = (n: number) => compactUsd.format(n);
const UNKNOWN = 'Unknown (not documented in bb’s sources).';

/** The standardized facts for one issuer: the same rows, in the same order, for every issuer (also in tstocks_info/issuers.txt). */
export function IssuerFacts({ o }: { o: IssuerOverview }) {
  const p = o.info.profile;
  const b = o.info.badge;
  const has = o.deployments > 0;
  const groups: [string, [string, string][]][] = [
    [
      'The tokens',
      [
        ['Issuer', p.entity],
        ['Token type', p.tokenType],
        ['Ticker format', p.tickerFormat],
        ['Chains', has ? o.chains.map((c) => `${chainName(c.chain)} (${c.tokens.toLocaleString('en-US')})`).join(', ') : 'None in bb yet.'],
        ['Stocks covered', has ? `${o.stocks.toLocaleString('en-US')} stocks, ${o.deployments.toLocaleString('en-US')} deployments` : 'None in bb yet.'],
        ['Token standard', p.standard],
        ['Share structure', p.structure],
      ],
    ],
    [
      'What you own',
      [
        ['Backing', b.backing],
        ['Dividends', b.dividends],
        ['Splits', b.splits],
        ['Redemption', b.redemption ?? UNKNOWN],
        ['Shareholder rights', b.shareholderRights ?? UNKNOWN],
      ],
    ],
    [
      'Trading',
      has
        ? [
            ['Liquidity', `${fmtCompactUsd(o.liquidityUsd)} in DEX pools, ${fmtCompactUsd(o.volume24hUsd)} traded in 24h. ${o.liquidTokens} tokens with at least $10K liquidity, ${o.pooledTokens} with any pool.`],
            ['By chain', o.chains.filter((c) => c.liquidityUsd >= 1).map((c) => `${chainName(c.chain)} ${fmtCompactUsd(c.liquidityUsd)}`).join(', ') || 'No pools.'],
            ['Most liquid', o.topStocks.map((s) => `${s.symbol} ${fmtCompactUsd(s.liquidityUsd)}`).join(', ') || 'None.'],
            ['DEX venues', o.venues.map((v) => `${v.dex} on ${chainName(v.chain)} (${fmtCompactUsd(v.liquidityUsd)})`).join(', ') || 'No pools.'],
            ['Paired against', o.pairedWith.map((q) => `${q.symbol} (${fmtCompactUsd(q.liquidityUsd)})`).join(', ') || '—'],
            ['Centralized venues', p.centralizedVenues],
          ]
        : [
            ['Liquidity', 'Not tracked.'],
            ['Centralized venues', p.centralizedVenues],
          ],
    ],
    [
      'How bb lists them',
      [
        ['Official list', p.officialList],
        ['Verification', p.verification],
        ['Known gaps', p.gaps],
      ],
    ],
  ];

  return (
    <div className="space-y-6">
      {groups.map(([heading, rows]) => (
        <section key={heading} className="space-y-2">
          <h3 className="text-xs font-medium uppercase tracking-wide text-muted">{heading}</h3>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p className="text-xs">
        {b.sources.map((s, n) => (
          <a key={s} href={s} target="_blank" rel="noreferrer" className="mr-3 text-cobalt hover:underline">
            Source{b.sources.length > 1 ? ` ${n + 1}` : ''}
          </a>
        ))}
      </p>
    </div>
  );
}
