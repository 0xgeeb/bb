'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { ActivityItem } from '@/lib/activity/list';
import { api, shortAddress } from '@/lib/api';
import { chainName, issuerColor } from '@/lib/display';
import { fmtShares, fmtUsd } from '@/lib/format';
import { txExplorerUrl } from '@/lib/market/explorer';
import { useProfile } from '@/lib/useProfile';
import { pollEvery, useLiveConnected } from '@/lib/useLive';
import { useHydrated } from '@/lib/useHydrated';
import { useAlerts } from '@/components/AlertsBox';
import { SkeletonRows } from '@/components/ui';

const STATUS = { pending: 'In progress', done: 'Completed', failed: 'Failed' } as const;
const VERB = { buy: 'Bought', sell: 'Sold', receive: 'Received', send: 'Sent' } as const;
const fmtWhen = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function ActivityView() {
  const router = useRouter();
  const { data: profile } = useProfile();
  const live = useLiveConnected();
  // Local time zone: only once hydrated (the server doesn't know it).
  const hydrated = useHydrated();
  const when = (iso: string) => (hydrated ? fmtWhen(iso) : '');
  const { data } = useQuery({
    queryKey: ['activity'],
    queryFn: () => api<{ items: ActivityItem[]; scanning: boolean }>('/api/activity'),
    enabled: !!profile,
    // Poll quickly while a trade is pending or a wallet's first lookback is running.
    refetchInterval: (q) => (q.state.data?.scanning || q.state.data?.items.some((t) => t.status === 'pending') ? 5_000 : pollEvery(live, 60_000)),
  });
  const items = data?.items;
  const { data: alerts } = useAlerts(!!profile);

  if (profile === null) {
    router.replace('/');
    return null;
  }

  const fired = (alerts ?? []).filter((a) => a.triggeredAt);
  const open = (alerts ?? []).filter((a) => !a.triggeredAt);

  return (
    <div className="space-y-12">
      <h1 className="font-serif text-5xl tracking-tight">Activity</h1>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-medium">Trades and transfers</h2>
          <p className="mt-1 max-w-prose text-sm text-muted">
            Trades made in bb, plus NVDA, SPY, GOOGL and AAPL tokens bought, sold or moved anywhere else from your wallets (EVM chains, recent history).
          </p>
        </div>
        {!items ? (
          <SkeletonRows rows={3} className="h-14" />
        ) : items.length === 0 ? (
          <p className="text-muted">{data?.scanning ? 'Looking through your wallets’ recent history…' : 'Trades you make show up here. Find a stock with the search bar to make your first one.'}</p>
        ) : (
          <ul className="divide-y divide-line rounded-[3px] bg-surface ring-1 ring-line">
            {items.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="flex min-w-0 items-start gap-2">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: issuerColor(t.issuer) }} aria-hidden />
                  <div className="min-w-0">
                    <Link href={`/stock/${t.underlying}`} className="font-medium hover:text-cobalt">
                      {VERB[t.kind]} {fmtShares(t.shares)} {t.underlying}
                    </Link>
                    <span className="text-muted"> as {t.symbol}</span>
                    <div className="text-xs text-muted">
                      {when(t.ts)}. {t.fromChain === t.chain ? chainName(t.chain) : `${chainName(t.fromChain)} to ${chainName(t.chain)}`}
                      {t.source === 'bb' ? (t.venue ? ` via bb (${t.venue})` : ' via bb') : t.venue ? ` on ${t.venue}` : t.kind === 'buy' || t.kind === 'sell' ? ' in another app' : ''}
                      {t.walletAddress && (
                        <span title={t.walletAddress}>. {t.walletLabel ? `${t.walletLabel} (${shortAddress(t.walletAddress)})` : shortAddress(t.walletAddress)}</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div title={t.usdEstimated ? 'Shares × the Nasdaq/NYSE price at the time: the amount paid or received couldn’t be read from the transaction.' : undefined}>
                    {t.usd != null ? `${t.usdEstimated ? '≈ ' : ''}${fmtUsd(t.usd)}` : '—'}
                  </div>
                  <div className={`text-xs ${t.status === 'failed' ? 'text-loss' : 'text-muted'}`}>
                    {t.source === 'bb' ? STATUS[t.status] : t.usdEstimated ? 'Value at Nasdaq/NYSE price' : t.usd != null ? 'Completed' : ''}
                    {t.txHash && (
                      <a href={txExplorerUrl(t.fromChain, t.txHash)} target="_blank" rel="noreferrer" className="ml-2 text-cobalt hover:underline">
                        Transaction
                      </a>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-medium">Price alerts</h2>
        {!alerts ? (
          <SkeletonRows rows={2} className="h-5" />
        ) : !alerts.length ? (
          <p className="text-muted">Set alerts from any stock page.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {[...fired, ...open].map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-3">
                <Link href={`/stock/${a.symbol}`} className="font-medium hover:text-cobalt">
                  {a.symbol}
                </Link>
                <span>
                  {a.direction === 'above' ? 'rises to' : 'falls to'} {fmtUsd(a.price)}
                </span>
                <span className="text-muted">{a.triggeredAt ? `Reached ${when(a.triggeredAt)} at ${fmtUsd(a.triggeredPrice ?? a.price)}` : 'Waiting'}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
