'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Position } from '@/lib/portfolio/positions';
import { chainName, issuerColor } from '@/lib/display';
import { fmtAgo, fmtPct, fmtShares, fmtUsd, fmtUsdSigned } from '@/lib/format';
import { usePortfolio } from '@/lib/usePortfolio';
import { Button, CaveatNotes, CaveatTags, Notice, Skeleton, SkeletonRows } from './ui';
import { PortfolioChart } from './PortfolioChart';
import { useAdvanced } from '@/lib/useAdvanced';
import { useHydrated } from '@/lib/useHydrated';
import { tokenExplorerUrl } from '@/lib/market/explorer';

/** `walletCount` is null while the profile is still loading. */
export function PortfolioView({ walletCount }: { walletCount: number | null }) {
  const { data, isPending, error, refresh, forcing } = usePortfolio(true);
  const hydrated = useHydrated();
  const wallets = walletCount == null ? 'your wallets' : `${walletCount} ${walletCount === 1 ? 'wallet' : 'wallets'}`;

  if (isPending) {
    return (
      <div className="space-y-12" aria-busy="true">
        <section className="space-y-3">
          <h1 className="sr-only">Portfolio</h1>
          <Skeleton className="h-[60px] w-64 sm:h-[72px]" />
          <Skeleton className="h-4 w-40" />
        </section>
        <PortfolioChart />
        <PositionsSkeleton />
      </div>
    );
  }
  if (error || !data) return <Notice>{error instanceof Error ? error.message : 'Couldn’t load your portfolio.'}</Notice>;

  const up = (data.dayChange ?? 0) >= 0;
  const filling = data.firstScan && data.refreshing;

  return (
    <div className="space-y-12">
      <section className="space-y-2">
        <h1 className="sr-only">Portfolio</h1>
        <p className="font-serif text-6xl leading-none tracking-tight sm:text-7xl">{fmtUsd(data.value)}</p>
        {data.dayChange != null && (
          <p className={`text-sm ${up ? 'text-gain' : 'text-loss'}`}>
            {fmtUsdSigned(data.dayChange)} ({fmtPct(data.dayChangePct)}) today
          </p>
        )}
        <div className="flex items-center gap-3 pt-2 text-xs text-muted">
          <span>{filling ? `Reading ${wallets} on every chain…` : data.refreshing || forcing ? 'Updating balances…' : hydrated ? `Balances updated ${fmtAgo(data.scannedAt)}` : 'Balances updated'}</span>
          <Button variant="quiet" className="text-xs" onClick={refresh} disabled={forcing}>
            Refresh
          </Button>
        </div>
      </section>

      <PortfolioChart />

      {data.scanErrors.length > 0 && (
        <Notice tone="info">
          Couldn’t read {[...new Set(data.scanErrors.map((e) => chainName(e.chain)))].join(', ')} just now. Those balances are from the last successful read.
        </Notice>
      )}

      {data.positions.length === 0 && filling ? (
        <PositionsSkeleton />
      ) : data.positions.length === 0 ? (
        <section className="space-y-3 border-t border-line pt-8">
          <h2 className="text-xl font-medium">No tokenized stocks found</h2>
          <p className="max-w-prose text-muted">
            None of {walletCount == null ? 'your wallets hold' : `your ${walletCount} ${walletCount === 1 ? 'wallet holds' : 'wallets hold'}`} xStocks, Ondo, Robinhood, Coinbase or bStocks tokens. Add the wallet that does, or watch any address to see its holdings.
          </p>
          <Link href="/wallets" className="inline-block text-sm text-cobalt hover:underline">
            Add a wallet
          </Link>
        </section>
      ) : (
        <section>
          <div className="flex items-end justify-between border-b border-line pb-2 text-xs text-muted">
            <h2 className="text-base font-medium text-ink">Stocks</h2>
            <span>Value</span>
          </div>
          <ul className="divide-y divide-line">
            {data.positions.map((p) => (
              <PositionRow key={p.symbol} p={p} />
            ))}
          </ul>
          {filling && <p className="pt-3 text-xs text-muted">Still reading some chains. More positions may appear.</p>}
        </section>
      )}
    </div>
  );
}

function PositionsSkeleton() {
  return (
    <section aria-busy="true">
      <div className="flex items-end justify-between border-b border-line pb-2 text-xs text-muted">
        <h2 className="text-base font-medium text-ink">Stocks</h2>
        <span>Value</span>
      </div>
      <div className="pt-3">
        <SkeletonRows rows={4} className="h-14" />
      </div>
    </section>
  );
}

function PositionRow({ p }: { p: Position }) {
  const [open, setOpen] = useState(false);
  const [advanced] = useAdvanced();
  const up = (p.dayChangePct ?? 0) >= 0;
  const wrappers = new Set(p.holdings.map((h) => `${h.issuer}:${h.chain}`)).size;

  return (
    <li>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 py-4 text-left">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-lg font-semibold">{p.symbol}</span>
            <span className="truncate text-sm text-muted">{p.name}</span>
          </div>
          <div className="text-sm text-muted">
            {fmtShares(p.shares)} shares{wrappers > 1 ? ` in ${wrappers} wrappers` : ''}
          </div>
        </div>
        <div className="text-right">
          <div className="text-lg">{fmtUsd(p.value)}</div>
          <div className={`text-sm ${p.dayChangePct == null ? 'text-muted' : up ? 'text-gain' : 'text-loss'}`}>{fmtPct(p.dayChangePct)}</div>
        </div>
        {/* Wrapper mix: one segment per holding, sized by share count. */}
        <div className="col-span-2 flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
          {p.holdings.map((h) => (
            <span key={`${h.walletId}-${h.tokenId}`} style={{ width: `${h.weight * 100}%`, background: issuerColor(h.issuer) }} />
          ))}
        </div>
      </button>

      {open && (
        <div className="mb-5 rounded-[3px] bg-surface p-4 ring-1 ring-line">
          <div className="mb-3 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
            <span>
              <span className="text-muted">Nasdaq/NYSE </span>
              {p.price != null ? fmtUsd(p.price) : '—'}
            </span>
            <span>
              <span className="text-muted">Your avg premium </span>
              {fmtPct(p.premium)}
            </span>
            {p.basis && (
              <span>
                <span className="text-muted">Avg cost </span>
                {fmtUsd(p.basis.avgCost)}
                <span className={`ml-2 ${p.basis.totalReturn >= 0 ? 'text-gain' : 'text-loss'}`}>
                  {fmtUsdSigned(p.basis.totalReturn)} ({fmtPct(p.basis.totalReturnPct)})
                </span>
              </span>
            )}
            <Link href={`/stock/${p.symbol}`} className="ml-auto text-cobalt hover:underline">
              {p.symbol} details
            </Link>
          </div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-normal">Wrapper</th>
                <th className="hidden pb-2 font-normal sm:table-cell">Chain</th>
                <th className="pb-2 text-right font-normal">Shares</th>
                <th className="hidden pb-2 text-right font-normal sm:table-cell">Price</th>
                <th className="pb-2 pl-3 text-right font-normal">Premium</th>
                <th className="pb-2 pl-3 text-right font-normal">Value</th>
              </tr>
            </thead>
            <tbody>
              {p.holdings.map((h) => (
                <tr key={`${h.walletId}-${h.tokenId}`} className="border-t border-line">
                  <td className="py-2">
                    <span className="flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ background: issuerColor(h.issuer) }} aria-hidden />
                      <span>
                        {h.symbol}
                        <span className="block text-xs text-muted">
                          {h.issuerName}
                          <span className="sm:hidden"> on {chainName(h.chain)}</span>
                          <CaveatTags caveats={h.caveats} />
                        </span>
                        {advanced && (
                          <a href={tokenExplorerUrl(h.chain, h.address)} target="_blank" rel="noreferrer" className="block break-all font-mono text-[11px] text-muted hover:text-cobalt">
                            {h.address}
                          </a>
                        )}
                      </span>
                    </span>
                  </td>
                  <td className="hidden py-2 sm:table-cell">{chainName(h.chain)}</td>
                  <td className="py-2 text-right">{fmtShares(h.shares)}</td>
                  <td className="hidden py-2 text-right sm:table-cell">{h.pricePerShare != null ? fmtUsd(h.pricePerShare) : '—'}</td>
                  <td className={`py-2 pl-3 text-right ${h.premium == null ? 'text-muted' : ''}`}>{fmtPct(h.premium)}</td>
                  <td className="py-2 pl-3 text-right">{h.value != null ? fmtUsd(h.value) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3">
            <CaveatNotes caveats={p.holdings.map((h) => h.caveats)} />
          </div>
          {p.partiallyPriced && <p className="mt-3 text-xs text-muted">Some holdings have no price yet and are counted as $0.</p>}
          {p.basis && p.basis.shares < p.shares - 1e-9 && (
            <p className="mt-3 text-xs text-muted">Cost and return cover the {fmtShares(p.basis.shares)} shares bought through bb. The rest came from outside bb.</p>
          )}
        </div>
      )}
    </li>
  );
}
