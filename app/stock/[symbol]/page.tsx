'use client';

import Link from 'next/link';
import { use, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { StockDetail, Wrapper } from '@/lib/market/stocks';
import { ApiError, api, shortAddress } from '@/lib/api';
import { chainName, issuerColor } from '@/lib/display';
import { fmtPct, fmtShares, fmtUsd, fmtUsdSigned } from '@/lib/format';
import { useProfile } from '@/lib/useProfile';
import { usePortfolio } from '@/lib/usePortfolio';
import { PriceChart } from '@/components/PriceChart';
import { CaveatNotes, CaveatTags, Notice, Skeleton, SkeletonRows } from '@/components/ui';
import { TradePanel, type SellableHolding } from '@/components/TradePanel';
import { CorporateActions } from '@/components/CorporateActions';
import { AlertsBox } from '@/components/AlertsBox';
import { useAdvanced } from '@/lib/useAdvanced';
import { pollEvery, useLiveConnected } from '@/lib/useLive';

const MARKET_STATE: Record<string, string> = {
  regular: 'Market open',
  pre: 'Pre-market',
  post: 'After hours',
  closed: 'Market closed',
};

const TRUST: Record<string, string> = {
  official: 'Listed by issuer',
  fingerprint: 'Verified on-chain',
  observed: 'Matched on-chain',
};

const compactUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });

export default function StockPage({ params }: { params: Promise<{ symbol: string }> }) {
  const symbol = decodeURIComponent(use(params).symbol).toUpperCase();
  const live = useLiveConnected();
  const { data: stock, isPending, error } = useQuery({
    queryKey: ['stock', symbol],
    queryFn: () => api<StockDetail>(`/api/stocks/${symbol}`),
    refetchInterval: pollEvery(live, 30_000),
  });

  if (error instanceof ApiError && error.status === 404) {
    return (
      <section className="space-y-3">
        <h1 className="font-serif text-5xl">{symbol}</h1>
        <p className="text-muted">No tokenized version of {symbol} is listed on any chain we track.</p>
      </section>
    );
  }

  // Everything below renders right away; sections that need the stock detail show placeholders until it arrives.
  const ref = stock?.reference;
  const dayPct = ref?.previousClose ? ref.price / ref.previousClose - 1 : null;
  const dayAbs = ref?.previousClose ? ref.price - ref.previousClose : null;

  return (
    <div className="space-y-12">
      <header className="space-y-2">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-semibold">{symbol}</h1>
          {stock ? <span className="text-muted">{stock.name}</span> : isPending && <Skeleton className="h-4 w-40 self-center" />}
        </div>
        {isPending ? <Skeleton className="h-[60px] w-56" /> : <p className="font-serif text-6xl leading-none tracking-tight">{ref ? fmtUsd(ref.price) : '—'}</p>}
        <p className="text-sm">
          {dayPct != null && (
            <span className={dayPct >= 0 ? 'text-gain' : 'text-loss'}>
              {fmtUsdSigned(dayAbs!)} ({fmtPct(dayPct)}) today
            </span>
          )}
          {ref?.marketState && <span className="ml-3 text-muted">{MARKET_STATE[ref.marketState] ?? ref.marketState}</span>}
        </p>
      </header>

      {error && <Notice>{error.message}</Notice>}

      <PriceChart symbol={symbol} />

      <Trade symbol={symbol} />

      <YourPosition symbol={symbol} />

      {stock ? (
        <WrapperTable stock={stock} />
      ) : (
        isPending && (
          <section className="space-y-4" aria-busy="true">
            <h2 className="text-xl font-medium">Where it trades on-chain</h2>
            <SkeletonRows rows={4} className="h-12" />
          </section>
        )
      )}

      <CorporateActions symbol={symbol} />

      <SignedIn>
        <AlertsBox symbol={symbol} price={ref?.price ?? null} />
      </SignedIn>

      {stock && <IssuerCards stock={stock} />}
    </div>
  );
}

function IssuerCards({ stock }: { stock: StockDetail }) {
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-medium">What each token gives you</h2>
      <p className="max-w-prose text-sm text-muted">None of these tokens are the share itself. They differ in what backs them, how dividends reach you, and what you can redeem.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {stock.issuers.map((i) => (
          <article key={i.key} className="space-y-3 rounded-[3px] bg-surface p-4 ring-1 ring-line">
            <h3 className="flex items-center gap-2 font-medium">
              <span className="size-2.5 rounded-full" style={{ background: issuerColor(i.key) }} aria-hidden />
              {i.name}
            </h3>
            <dl className="space-y-2 text-sm">
              {(
                [
                  ['Backing', i.badge.backing],
                  ['Dividends', i.badge.dividends],
                  ['Splits', i.badge.splits],
                  ['Redemption', i.badge.redemption],
                  ['Shareholder rights', i.badge.shareholderRights],
                ] as const
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-muted">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
            <p className="text-xs">
              {i.badge.sources.map((s, n) => (
                <a key={s} href={s} target="_blank" rel="noreferrer" className="mr-3 text-cobalt hover:underline">
                  Source{i.badge.sources.length > 1 ? ` ${n + 1}` : ''}
                </a>
              ))}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

function SignedIn({ children }: { children: React.ReactNode }) {
  const { data: profile } = useProfile();
  return profile ? <>{children}</> : null;
}

function Trade({ symbol }: { symbol: string }) {
  const { data: profile } = useProfile();
  const { data } = usePortfolio(!!profile);
  const pos = data?.positions.find((p) => p.symbol === symbol);
  const verified = new Map((profile?.wallets ?? []).filter((w) => w.verified).map((w) => [w.id, w]));
  const sellable: SellableHolding[] = (pos?.holdings ?? [])
    .filter((h) => verified.has(h.walletId))
    .map((h) => {
      const w = verified.get(h.walletId)!;
      return { walletId: h.walletId, tokenId: h.tokenId, symbol: h.symbol, chain: h.chain, shares: h.shares, walletLabel: w.label || shortAddress(w.address) };
    });
  return <TradePanel symbol={symbol} signedIn={!!profile} sellable={sellable} />;
}

function YourPosition({ symbol }: { symbol: string }) {
  const { data: profile } = useProfile();
  const { data } = usePortfolio(!!profile);
  const pos = data?.positions.find((p) => p.symbol === symbol);
  if (!pos) return null;
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-medium">Your position</h2>
      <div className="flex flex-wrap gap-x-10 gap-y-3">
        <Stat label="Shares" value={fmtShares(pos.shares)} />
        <Stat label="Market value" value={fmtUsd(pos.value)} />
        <Stat label="Today" value={pos.dayChange != null ? fmtUsdSigned(pos.dayChange) : '—'} tone={pos.dayChange == null ? undefined : pos.dayChange >= 0 ? 'gain' : 'loss'} />
        <Stat label="Premium vs Nasdaq/NYSE" value={fmtPct(pos.premium)} />
      </div>
      <ul className="space-y-1.5 text-sm">
        {pos.holdings.map((h) => (
          <li key={`${h.walletId}-${h.tokenId}`} className="flex items-center gap-2">
            <span className="size-2 rounded-full" style={{ background: issuerColor(h.issuer) }} aria-hidden />
            <span className="w-14 text-right tabular-nums">{Math.round(h.weight * 100)}%</span>
            <span>
              {fmtShares(h.shares)} {h.symbol}
            </span>
            <span className="text-muted">
              {h.issuerName} on {chainName(h.chain)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'gain' | 'loss' }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className={`text-lg ${tone === 'gain' ? 'text-gain' : tone === 'loss' ? 'text-loss' : ''}`}>{value}</div>
    </div>
  );
}

function WrapperTable({ stock }: { stock: StockDetail }) {
  const [showAll, setShowAll] = useState(false);
  const traded = stock.wrappers.filter((w) => (w.liquidityUsd ?? 0) > 0);
  const untraded = stock.wrappers.length - traded.length;
  const rows = showAll || !traded.length ? stock.wrappers : traded;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-medium">Where it trades on-chain</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">
          {stock.wrappers.length} {stock.wrappers.length === 1 ? 'token' : 'tokens'} across {new Set(stock.wrappers.map((w) => w.issuer)).size} issuers. Prices are per share, compared with the Nasdaq/NYSE price.
        </p>
      </div>
      {/* Small screens: stacked list. */}
      <ul className="divide-y divide-line rounded-[3px] bg-surface ring-1 ring-line sm:hidden">
        {rows.map((w) => (
          <li key={w.tokenId} className="flex justify-between gap-4 px-4 py-3 text-sm">
            <span className="flex min-w-0 items-start gap-2">
              <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: issuerColor(w.issuer) }} aria-hidden />
              <span className="min-w-0">
                <a href={w.explorerUrl} target="_blank" rel="noreferrer" className="font-medium">
                  {w.symbol}
                </a>
                <span className="text-muted"> on {w.chainName}</span>
                <span className="block text-xs text-muted">
                  {w.issuerName}. {TRUST[w.trust]}
                  <CaveatTags caveats={w.caveats} />
                </span>
                {w.tokenId === stock.bestWrapperId && <span className="mt-1 inline-block rounded-[3px] bg-cobalt/10 px-1.5 py-0.5 text-xs text-cobalt-dark">Lowest price</span>}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block">{w.pricePerShare != null ? fmtUsd(w.pricePerShare) : '—'}</span>
              <span className="block text-xs text-muted">{w.premium != null ? `${fmtPct(w.premium)} premium` : 'No price'}</span>
              {w.liquidityUsd ? <span className="block text-xs text-muted">{compactUsd.format(w.liquidityUsd)} liquidity</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-[3px] bg-surface ring-1 ring-line sm:block">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2.5 font-normal">Token</th>
              <th className="px-4 py-2.5 font-normal">Chain</th>
              <th className="px-4 py-2.5 text-right font-normal">Price</th>
              <th className="px-4 py-2.5 text-right font-normal">Premium</th>
              <th className="px-4 py-2.5 text-right font-normal">Liquidity</th>
              <th className="hidden px-4 py-2.5 text-right font-normal md:table-cell">24h volume</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((w) => (
              <WrapperRow key={w.tokenId} w={w} best={w.tokenId === stock.bestWrapperId} />
            ))}
          </tbody>
        </table>
      </div>
      {traded.length > 0 && untraded > 0 && (
        <button onClick={() => setShowAll(!showAll)} className="text-sm text-cobalt hover:underline">
          {showAll ? 'Hide tokens with no trading' : `Show ${untraded} more ${untraded === 1 ? 'token' : 'tokens'} with no trading`}
        </button>
      )}
      <CaveatNotes caveats={rows.map((w) => w.caveats)} />
      <p className="text-xs text-muted">
        <Link href="/how-it-works" className="hover:text-ink">
          How tokens are verified
        </Link>
      </p>
    </section>
  );
}

function WrapperRow({ w, best }: { w: Wrapper; best: boolean }) {
  const [advanced] = useAdvanced();
  return (
    <tr className="border-t border-line align-top">
      <td className="px-4 py-3">
        <span className="flex items-start gap-2">
          <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: issuerColor(w.issuer) }} aria-hidden />
          <span>
            <a href={w.explorerUrl} target="_blank" rel="noreferrer" className="font-medium hover:text-cobalt">
              {w.symbol}
            </a>
            {best && <span className="ml-2 whitespace-nowrap rounded-[3px] bg-cobalt/10 px-1.5 py-0.5 text-xs text-cobalt-dark">Lowest price</span>}
            <span className="block text-xs text-muted">
              {w.issuerName}. {TRUST[w.trust]}
                  <CaveatTags caveats={w.caveats} />
            </span>
            {advanced && <span className="block break-all font-mono text-[11px] text-muted">{w.address}</span>}
          </span>
        </span>
      </td>
      <td className="px-4 py-3">{w.chainName}</td>
      <td className="px-4 py-3 text-right">{w.pricePerShare != null ? fmtUsd(w.pricePerShare) : '—'}</td>
      <td className="px-4 py-3 text-right">{fmtPct(w.premium)}</td>
      <td className="px-4 py-3 text-right">{w.liquidityUsd ? compactUsd.format(w.liquidityUsd) : '—'}</td>
      <td className="hidden px-4 py-3 text-right md:table-cell">{w.volume24hUsd ? compactUsd.format(w.volume24hUsd) : '—'}</td>
    </tr>
  );
}
