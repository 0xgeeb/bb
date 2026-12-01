'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { ChainKey } from '@/lib/core/chains';
import { api } from '@/lib/api';
import { chainName } from '@/lib/display';
import { fmtShares, fmtUsd } from '@/lib/format';
import { txExplorerUrl } from '@/lib/market/explorer';
import { useProfile } from '@/lib/useProfile';
import { useAlerts } from '@/components/AlertsBox';
import { SkeletonRows } from '@/components/ui';

interface Trade {
  id: string;
  side: 'buy' | 'sell';
  underlying: string;
  fromChain: ChainKey;
  toChain: ChainKey;
  shares: number;
  usd: number;
  feesUsd: number | null;
  tool: string | null;
  txHash: string | null;
  status: 'pending' | 'done' | 'failed';
  createdAt: string;
}

const STATUS = { pending: 'In progress', done: 'Completed', failed: 'Failed' } as const;
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function ActivityPage() {
  const router = useRouter();
  const { data: profile } = useProfile();
  const { data: trades } = useQuery({
    queryKey: ['trades'],
    queryFn: () => api<{ trades: Trade[] }>('/api/trades').then((r) => r.trades),
    enabled: !!profile,
    refetchInterval: (q) => (q.state.data?.some((t) => t.status === 'pending') ? 5_000 : 60_000),
  });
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
        <h2 className="text-xl font-medium">Trades</h2>
        {!trades ? (
          <SkeletonRows rows={3} className="h-14" />
        ) : trades.length === 0 ? (
          <p className="text-muted">Trades you make in bb show up here. Find a stock with the search bar to make your first one.</p>
        ) : (
          <ul className="divide-y divide-line rounded-[3px] bg-surface ring-1 ring-line">
            {trades.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <Link href={`/stock/${t.underlying}`} className="font-medium hover:text-cobalt">
                    {t.side === 'buy' ? 'Bought' : 'Sold'} {fmtShares(t.shares)} {t.underlying}
                  </Link>
                  <div className="text-xs text-muted">
                    {when(t.createdAt)}. {t.fromChain === t.toChain ? chainName(t.toChain) : `${chainName(t.fromChain)} to ${chainName(t.toChain)}`}
                    {t.tool ? ` via ${t.tool}` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div>{fmtUsd(t.usd)}</div>
                  <div className={`text-xs ${t.status === 'failed' ? 'text-loss' : 'text-muted'}`}>
                    {STATUS[t.status]}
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
