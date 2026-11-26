'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtUsd } from '@/lib/format';

export interface Point {
  t: number;
  p: number;
}

const PAD = { top: 12, right: 64, bottom: 22, left: 0 };
const LINE = '#2440e6';

/** Clean tick values (1, 2, 2.5, 5 × 10^n) covering [min, max]. */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

function fmtTick(v: number) {
  if (Math.abs(v) >= 10_000) return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
  return v.toLocaleString('en-US', { maximumFractionDigits: v < 10 ? 2 : 0 });
}

/**
 * Single-series line chart: 2px line, 8% area wash, hairline grid, optional
 * baseline, crosshair hover, and a table view. One series, so no legend.
 */
export function LineChart({
  points,
  baseline,
  baselineLabel,
  fmtTime,
  height = 220,
  label,
  onHover,
}: {
  points: Point[];
  baseline?: number | null;
  baselineLabel?: string;
  fmtTime: (t: number) => string;
  height?: number;
  label: string;
  onHover?: (p: Point | null) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const geo = useMemo(() => {
    if (points.length < 2) return null;
    const vals = points.map((p) => p.p).concat(baseline != null ? [baseline] : []);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = (hi - lo) * 0.08 || hi * 0.01 || 1;
    const yMin = lo - pad;
    const yMax = hi + pad;
    const t0 = points[0]!.t;
    const t1 = points[points.length - 1]!.t;
    const innerW = Math.max(width - PAD.left - PAD.right, 10);
    const innerH = height - PAD.top - PAD.bottom;
    const x = (t: number) => PAD.left + ((t - t0) / (t1 - t0 || 1)) * innerW;
    const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * innerH;
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.p).toFixed(1)}`).join('');
    const area = `${line}L${x(t1).toFixed(1)},${PAD.top + innerH}L${x(t0).toFixed(1)},${PAD.top + innerH}Z`;
    return { x, y, line, area, ticks: niceTicks(yMin, yMax), innerH, innerW };
  }, [points, width, baseline, height]);

  const hp = hover != null ? points[hover] ?? null : null;
  const last = points[points.length - 1];

  function setH(i: number | null) {
    setHover(i);
    onHover?.(i == null ? null : points[i] ?? null);
  }

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!geo) return;
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    let bestD = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(geo.x(p.t) - px);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    setH(best);
  }

  return (
    <div className="space-y-2">
      <div ref={wrapRef} style={{ height }}>
        {geo && (
          <svg width={width} height={height} className="block touch-none select-none" onPointerMove={onMove} onPointerLeave={() => setH(null)} role="img" aria-label={`${label}, ${points.length} points, latest ${last ? fmtUsd(last.p) : ''}`}>
            {geo.ticks.map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={PAD.left + geo.innerW} y1={geo.y(v)} y2={geo.y(v)} stroke="#e2e5ea" strokeWidth={1} />
                <text x={PAD.left + geo.innerW + 8} y={geo.y(v)} dy="0.32em" className="fill-muted text-[11px]">
                  {fmtTick(v)}
                </text>
              </g>
            ))}
            {baseline != null && <line x1={PAD.left} x2={PAD.left + geo.innerW} y1={geo.y(baseline)} y2={geo.y(baseline)} stroke="#5b6474" strokeWidth={1} strokeOpacity={0.5} />}
            <path d={geo.area} fill={LINE} fillOpacity={0.08} />
            <path d={geo.line} fill="none" stroke={LINE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            <text x={PAD.left} y={height - 6} className="fill-muted text-[11px]">
              {fmtTime(points[0]!.t)}
            </text>
            <text x={PAD.left + geo.innerW} y={height - 6} textAnchor="end" className="fill-muted text-[11px]">
              {fmtTime(last!.t)}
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
            {baseline != null && baselineLabel ? `Gray line: ${baselineLabel} at ${fmtUsd(baseline)}. ` : ''}Show as table
          </summary>
          <div className="mt-2 max-h-56 overflow-y-auto rounded-[3px] ring-1 ring-line">
            <table className="w-full">
              <thead className="sticky top-0 bg-surface text-left">
                <tr>
                  <th className="px-3 py-1.5 font-normal">Time</th>
                  <th className="px-3 py-1.5 text-right font-normal">Value</th>
                </tr>
              </thead>
              <tbody className="text-ink">
                {[...points].reverse().map((p) => (
                  <tr key={p.t} className="border-t border-line">
                    <td className="px-3 py-1">{fmtTime(p.t)}</td>
                    <td className="px-3 py-1 text-right">{fmtUsd(p.p)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
