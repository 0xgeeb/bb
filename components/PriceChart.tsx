'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Chart, ChartRange } from '@/lib/market/chart';
import { api } from '@/lib/api';
import { fmtPct, fmtUsd } from '@/lib/format';
import { LineChart, type Point } from './LineChart';
import { RangeButtons } from './RangeButtons';

const RANGES: { key: ChartRange; label: string; span: string }[] = [
  { key: '1d', label: '1D', span: 'today' },
  { key: '5d', label: '1W', span: 'past week' },
  { key: '1mo', label: '1M', span: 'past month' },
  { key: '6mo', label: '6M', span: 'past 6 months' },
  { key: '1y', label: '1Y', span: 'past year' },
];

function fmtTime(t: number, range: ChartRange) {
  const d = new Date(t);
  if (range === '1d') return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (range === '5d') return d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: range === '1y' ? 'numeric' : undefined });
}

/** Nasdaq/NYSE price history for one stock. */
export function PriceChart({ symbol }: { symbol: string }) {
  const [range, setRange] = useState<ChartRange>('1d');
  const [hover, setHover] = useState<Point | null>(null);
  const { data, isPending, error } = useQuery({
    queryKey: ['chart', symbol, range],
    queryFn: () => api<Chart>(`/api/stocks/${symbol}/chart?range=${range}`),
    refetchInterval: range === '1d' ? 60_000 : false,
  });

  const points = data?.points ?? [];
  const baseline = range === '1d' ? data?.previousClose ?? null : points[0]?.p ?? null;
  const last = points[points.length - 1];
  const change = last && baseline ? last.p / baseline - 1 : null;

  return (
    <section className="space-y-3" aria-label={`${symbol} Nasdaq/NYSE price chart`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted">
          {hover ? (
            <>
              <span className="text-ink">{fmtUsd(hover.p)}</span> {fmtTime(hover.t, range)}
            </>
          ) : change != null ? (
            <>
              <span className={change >= 0 ? 'text-gain' : 'text-loss'}>{fmtPct(change)}</span> {RANGES.find((r) => r.key === range)!.span}
            </>
          ) : (
            'Nasdaq/NYSE price'
          )}
        </div>
        <RangeButtons ranges={RANGES} value={range} onChange={setRange} />
      </div>
      {isPending && <div className="h-[220px] animate-pulse rounded-[3px] bg-line/40" />}
      {error && <p className="py-16 text-center text-sm text-muted">Price history isn’t available right now.</p>}
      {!isPending && !error && (
        <LineChart
          points={points}
          baseline={baseline}
          baselineLabel={range === '1d' ? 'previous close' : 'start of range'}
          fmtTime={(t) => fmtTime(t, range)}
          label={`${symbol} price`}
          onHover={setHover}
        />
      )}
    </section>
  );
}
