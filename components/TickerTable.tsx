'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import type { IssuerKey } from '@/lib/core/issuers';
import type { IssuerTicker } from '@/lib/market/issuers';
import { chainName } from '@/lib/display';
import { tokenExplorerUrl } from '@/lib/market/explorer';

const compactUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const PAGE = 100;

/** Every stock one issuer has a token for, searchable by ticker, name or address. */
export function TickerTable({ issuer, tickers }: { issuer: IssuerKey; tickers: IssuerTicker[] }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'ticker' | 'liquidity'>('ticker');
  const [shown, setShown] = useState(PAGE);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const hit = needle
      ? tickers.filter(
          (t) =>
            t.underlying.toLowerCase().includes(needle) ||
            t.symbol.toLowerCase().includes(needle) ||
            (t.name ?? '').toLowerCase().includes(needle) ||
            t.addresses.some((a) => a.address.toLowerCase() === needle),
        )
      : tickers;
    // Exact ticker first when searching.
    return [...hit].sort((a, b) =>
      needle && (a.underlying.toLowerCase() === needle) !== (b.underlying.toLowerCase() === needle)
        ? Number(b.underlying.toLowerCase() === needle) - Number(a.underlying.toLowerCase() === needle)
        : sort === 'liquidity'
          ? b.liquidityUsd - a.liquidityUsd || a.underlying.localeCompare(b.underlying)
          : a.underlying.localeCompare(b.underlying),
    );
  }, [tickers, q, sort]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xl font-medium">Tickers</h2>
        <div className="flex items-center gap-3 text-sm">
          <label className="sr-only" htmlFor={`${issuer}-search`}>
            Search tickers
          </label>
          <input
            id={`${issuer}-search`}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Ticker, company or address"
            className="w-60 rounded-[3px] bg-surface px-3 py-2 ring-1 ring-line focus:outline-none focus:ring-cobalt"
          />
          <select value={sort} onChange={(e) => setSort(e.target.value as 'ticker' | 'liquidity')} className="rounded-[3px] bg-surface px-2 py-2 ring-1 ring-line">
            <option value="ticker">A–Z</option>
            <option value="liquidity">Most liquid</option>
          </select>
        </div>
      </div>
      <p className="text-xs text-muted">
        {rows.length === tickers.length ? `${tickers.length.toLocaleString('en-US')} stocks` : `${rows.length.toLocaleString('en-US')} of ${tickers.length.toLocaleString('en-US')} stocks`}. An address listed with several chains is the same contract on each.
      </p>
      {rows.length === 0 ? (
        <p className="text-muted">No ticker matches “{q}”.</p>
      ) : (
        <ul className="divide-y divide-line rounded-[3px] bg-surface ring-1 ring-line">
          {rows.slice(0, shown).map((t) => (
            <li key={t.underlying} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-[9rem_1fr_6rem]">
              <div>
                <Link href={`/stock/${encodeURIComponent(t.underlying)}`} className="font-medium hover:text-cobalt">
                  {t.underlying}
                </Link>
                <span className="ml-2 text-muted">{t.symbol}</span>
              </div>
              <div className="min-w-0">
                <div className="truncate">{t.name}</div>
                {t.addresses.map((a) => (
                  <div key={a.address} className="flex flex-wrap gap-x-2 text-xs text-muted">
                    <span>{a.chains.length > 2 ? `${a.chains.length} EVM chains` : a.chains.map(chainName).join(', ')}:</span>
                    <a
                      href={tokenExplorerUrl(a.chains[0]!, a.address)}
                      target="_blank"
                      rel="noreferrer"
                      title={a.chains.length > 2 ? a.chains.map(chainName).join(', ') : undefined}
                      className="break-all font-mono hover:text-cobalt"
                    >
                      {a.address}
                    </a>
                  </div>
                ))}
              </div>
              <div className="text-right text-muted sm:text-ink">{t.liquidityUsd > 0 ? compactUsd.format(t.liquidityUsd) : <span className="text-muted">No pool</span>}</div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > shown && (
        <button onClick={() => setShown(rows.length)} className="text-sm text-cobalt hover:underline">
          Show all {rows.length.toLocaleString('en-US')}
        </button>
      )}
    </section>
  );
}
