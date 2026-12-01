'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import type { StockSummary } from '@/lib/market/stocks';
import { pollEvery, useLiveConnected } from '@/lib/useLive';
import { api } from '@/lib/api';
import { fmtPct, fmtUsd } from '@/lib/format';
import { SkeletonRows } from './ui';

const compactUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });

export function TopStocks({ limit = 8 }: { limit?: number }) {
  const live = useLiveConnected();
  const { data } = useQuery({ queryKey: ['top', limit], queryFn: () => api<{ results: StockSummary[] }>(`/api/search?limit=${limit}`), refetchInterval: pollEvery(live, 60_000) });
  if (data && !data.results.length) return null;
  return (
    <section>
      <div className="flex items-end justify-between border-b border-line pb-2 text-xs text-muted">
        <h2 className="text-base font-medium text-ink">Most traded on-chain</h2>
        <span>Liquidity across all tokens</span>
      </div>
      {!data && (
        <div className="pt-3">
          <SkeletonRows rows={limit} className="h-9" />
        </div>
      )}
      <ul className="divide-y divide-line">
        {data?.results.map((s) => (
          <li key={s.symbol}>
            <Link href={`/stock/${s.symbol}`} className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-6 py-3 hover:bg-surface sm:grid-cols-[1fr_auto_auto_6rem]">
              <span className="min-w-0 truncate">
                <span className="font-semibold">{s.symbol}</span>
                <span className="ml-2 text-sm text-muted">{s.name}</span>
              </span>
              <span className="text-right">{s.price != null ? fmtUsd(s.price) : '—'}</span>
              <span className={`w-16 text-right text-sm ${s.changePct == null ? 'text-muted' : s.changePct >= 0 ? 'text-gain' : 'text-loss'}`}>{fmtPct(s.changePct)}</span>
              <span className="hidden text-right text-sm text-muted sm:block">{compactUsd.format(s.liquidityUsd)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
