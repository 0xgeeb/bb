'use client';

import { useQuery } from '@tanstack/react-query';
import { Skeleton } from './ui';
import { useState } from 'react';
import { useHydrated } from '@/lib/useHydrated';
import { api } from '@/lib/api';
import { fmtUsd } from '@/lib/format';
import { LineChart, type Point } from './LineChart';
import { RangeButtons } from './RangeButtons';

type Range = '1w' | '1m' | '1y' | 'all';
const RANGES: { key: Range; label: string }[] = [
  { key: '1w', label: '1W' },
  { key: '1m', label: '1M' },
  { key: '1y', label: '1Y' },
  { key: 'all', label: 'All' },
];

/** Portfolio value over time, from snapshots the worker takes every 15 minutes. */
export function PortfolioChart() {
  const [range, setRange] = useState<Range>('1m');
  const [hover, setHover] = useState<Point | null>(null);
  const { data } = useQuery({ queryKey: ['portfolio-history', range], queryFn: () => api<{ points: Point[] }>(`/api/portfolio/history?range=${range}`), refetchInterval: 5 * 60_000 });
  const points = data?.points ?? [];
  const hydrated = useHydrated();
  const fmtTime = (t: number) => (hydrated ? new Date(t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: range === '1w' ? 'numeric' : undefined }) : '');

  if (points.length < 2) {
    return data ? <p className="text-xs text-muted">Your value chart fills in as bb records your portfolio every 15 minutes.</p> : <Skeleton className="h-[180px] w-full" />;
  }
  return (
    <section className="space-y-3" aria-label="Portfolio value chart">
      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <span>{hover ? `${fmtUsd(hover.p)} ${fmtTime(hover.t)}` : 'Portfolio value'}</span>
        <RangeButtons ranges={RANGES} value={range} onChange={setRange} />
      </div>
      <LineChart points={points} fmtTime={fmtTime} label="Portfolio value" height={180} onHover={setHover} />
    </section>
  );
}
