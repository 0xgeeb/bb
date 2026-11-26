'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Chart, ChartRange } from '@/lib/market/chart';
import { api } from '@/lib/api';
import { fmtPct, fmtUsd } from '@/lib/format';

const RANGES: { key: ChartRange; label: string; span: string }[] = [
  { key: '1d', label: '1D', span: 'today' },
  { key: '5d', label: '1W', span: 'past week' },
  { key: '1mo', label: '1M', span: 'past month' },
  { key: '6mo', label: '6M', span: 'past 6 months' },
  { key: '1y', label: '1Y', span: 'past year' },
];

const H = 220;
const PAD = { top: 12, right: 56, bottom: 22, left: 0 };
const LINE = '#2440e6';

/** Clean tick values (1, 2, 2.5, 5 × 10^n) covering [min, max]. */
function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

function fmtTime(t: number, range: ChartRange) {
  const d = new Date(t);
  if (range === '1d') return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (range === '5d') return d.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: range === '1y' ? 'numeric' : undefined });
}

export function PriceChart({ symbol }: { symbol: string }) {
  const [range, setRange] = useState<ChartRange>('1d');
  const { data, isPending, error } = useQuery({
    queryKey: ['chart', symbol, range],
    queryFn: () => api<Chart>(`/api/stocks/${symbol}/chart?range=${range}`),
    refetchInterval: range === '1d' ? 60_000 : false,
  });

  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [hover, setHover] = useState<number | null>(null);
  const points = data?.points ?? [];
  const baseline = range === '1d' ? data?.previousClose ?? null : points[0]?.p ?? null;

  const geo = useMemo(() => {
    if (points.length < 2) return null;
    const vals = points.map((p) => p.p).concat(baseline != null ? [baseline] : []);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = (hi - lo) * 0.08 || hi * 0.01;
    const yMin = lo - pad;
    const yMax = hi + pad;
    const t0 = points[0]!.t;
    const t1 = points[points.length - 1]!.t;
    const innerW = width - PAD.left - PAD.right;
    const innerH = H - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0 || 1)) * innerW;
    const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.p).toFixed(1)}`).join('');
    const area = `${line}L${x(t1).toFixed(1)},${PAD.top + innerH}L${x(t0).toFixed(1)},${PAD.top + innerH}Z`;
    return { x, y, line, area, ticks: niceTicks(yMin, yMax), innerH, innerW };
  }, [points, width, baseline]);

  const last = points[points.length - 1];
  const change = last && baseline ? last.p / baseline - 1 : null;
  const hp = hover != null ? points[hover] : null;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!geo || !points.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    let best = 0;
    let bestD = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(geo.x(p.t) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    setHover(best);
  }

  return (
    <section className="space-y-3" aria-label={`${symbol} Nasdaq/NYSE price chart`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted">
          {hp ? (
            <>
              <span className="text-ink">{fmtUsd(hp.p)}</span> {fmtTime(hp.t, range)}
            </>
          ) : change != null ? (
            <>
              <span className={change >= 0 ? 'text-gain' : 'text-loss'}>{fmtPct(change)}</span> {RANGES.find((r) => r.key === range)!.span}
            </>
          ) : (
            'Nasdaq/NYSE price'
          )}
        </div>
        <div role="group" aria-label="Chart range" className="flex gap-1">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              aria-pressed={range === r.key}
              className={`rounded-[3px] px-2.5 py-1 text-xs ${range === r.key ? 'bg-ink text-white' : 'text-muted hover:text-ink'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={wrapRef} className="relative" style={{ height: H }}>
        {isPending && <div className="absolute inset-0 animate-pulse rounded-[3px] bg-line/40" />}
        {error && <p className="pt-16 text-center text-sm text-muted">Price history isn’t available right now.</p>}
        {geo && (
          <svg width={width} height={H} className="block touch-none select-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={`${symbol} price, ${points.length} points, last ${last ? fmtUsd(last.p) : ''}`}>
            {geo.ticks.map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={PAD.left + geo.innerW} y1={geo.y(v)} y2={geo.y(v)} stroke="#e2e5ea" strokeWidth={1} />
                <text x={width - PAD.right + 8} y={geo.y(v)} dy="0.32em" className="fill-muted text-[11px]">
                  {v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 2 : 0 })}
                </text>
              </g>
            ))}
            {baseline != null && (
              <g>
                <line x1={PAD.left} x2={PAD.left + geo.innerW} y1={geo.y(baseline)} y2={geo.y(baseline)} stroke="#5b6474" strokeWidth={1} strokeOpacity={0.5} />
              </g>
            )}
            <path d={geo.area} fill={LINE} fillOpacity={0.08} />
            <path d={geo.line} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <text x={PAD.left} y={H - 6} className="fill-muted text-[11px]">
              {fmtTime(points[0]!.t, range)}
            </text>
            <text x={PAD.left + geo.innerW} y={H - 6} textAnchor="end" className="fill-muted text-[11px]">
              {fmtTime(last!.t, range)}
            </text>
            {hp && (
              <g>
                <line x1={geo.x(hp.t)} x2={geo.x(hp.t)} y1={PAD.top} y2={PAD.top + geo.innerH} stroke="#121826" strokeOpacity={0.35} strokeWidth={1} />
                <circle cx={geo.x(hp.t)} cy={geo.y(hp.p)} r={4.5} fill={LINE} stroke="#ffffff" strokeWidth={2} />
              </g>
            )}
          </svg>
        )}
      </div>
      {geo && (
        <details className="text-xs text-muted">
          <summary className="cursor-pointer select-none hover:text-ink">
            {baseline != null ? `Gray line: ${range === '1d' ? 'previous close' : 'start of range'} at ${fmtUsd(baseline)}. ` : ''}Show as table
          </summary>
          <div className="mt-2 max-h-56 overflow-y-auto rounded-[3px] ring-1 ring-line">
            <table className="w-full">
              <thead className="sticky top-0 bg-surface text-left">
                <tr>
                  <th className="px-3 py-1.5 font-normal">Time</th>
                  <th className="px-3 py-1.5 text-right font-normal">Price</th>
                </tr>
              </thead>
              <tbody className="text-ink">
                {[...points].reverse().map((p) => (
                  <tr key={p.t} className="border-t border-line">
                    <td className="px-3 py-1">{fmtTime(p.t, range)}</td>
                    <td className="px-3 py-1 text-right">{fmtUsd(p.p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}
