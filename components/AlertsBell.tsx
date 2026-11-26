'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { fmtUsd } from '@/lib/format';
import { useAlerts } from './AlertsBox';

/** Header inbox for triggered price alerts. Opening it marks them seen. */
export function AlertsBell() {
  const qc = useQueryClient();
  const { data } = useAlerts(true);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const fired = (data ?? []).filter((a) => a.triggeredAt).slice(0, 8);
  const unseen = fired.filter((a) => !a.seenAt).length;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  async function toggle() {
    setOpen(!open);
    if (!open && unseen) {
      await api('/api/alerts/seen', { method: 'POST' });
      qc.invalidateQueries({ queryKey: ['alerts'] });
    }
  }

  return (
    <div ref={ref} className="relative">
      <button onClick={toggle} aria-expanded={open} aria-label={unseen ? `${unseen} new price alerts` : 'Price alerts'} className="relative grid size-9 place-items-center rounded-[3px] text-muted hover:text-ink">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unseen > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-cobalt px-1 text-[10px] leading-4 text-white">{unseen}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-72 rounded-[3px] bg-surface py-2 text-sm shadow-lg ring-1 ring-line">
          {fired.length === 0 ? (
            <p className="px-3 py-2 text-muted">No alerts have gone off yet. Set one from any stock page.</p>
          ) : (
            fired.map((a) => (
              <Link key={a.id} href={`/stock/${a.symbol}`} onClick={() => setOpen(false)} className="block px-3 py-2 hover:bg-paper">
                <span className="font-medium">{a.symbol}</span> {a.direction === 'above' ? 'rose to' : 'fell to'} {fmtUsd(a.triggeredPrice ?? a.price)}
                <span className="block text-xs text-muted">Your alert at {fmtUsd(a.price)}</span>
              </Link>
            ))
          )}
          <Link href="/activity" onClick={() => setOpen(false)} className="mt-1 block border-t border-line px-3 pt-2 text-cobalt hover:underline">
            All activity
          </Link>
        </div>
      )}
    </div>
  );
}
