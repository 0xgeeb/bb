'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { pollEvery, useLiveConnected } from '@/lib/useLive';
import { api } from '@/lib/api';
import { fmtUsd } from '@/lib/format';
import { Button } from './ui';

export interface Alert {
  id: number;
  symbol: string;
  direction: 'above' | 'below';
  price: number;
  createdAt: string;
  triggeredAt: string | null;
  triggeredPrice: number | null;
  seenAt: string | null;
}

export function useAlerts(enabled: boolean) {
  const live = useLiveConnected();
  return useQuery({ queryKey: ['alerts'], queryFn: () => api<{ alerts: Alert[] }>('/api/alerts').then((r) => r.alerts), enabled, refetchInterval: pollEvery(live, 60_000) });
}

/** Price alerts for one stock, on the Nasdaq/NYSE price. */
export function AlertsBox({ symbol, price }: { symbol: string; price: number | null }) {
  const qc = useQueryClient();
  const { data } = useAlerts(true);
  const [target, setTarget] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mine = (data ?? []).filter((a) => a.symbol === symbol);
  const n = Number(target.replace(/[$,]/g, ''));

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!(n > 0) || price == null) return;
    setError(null);
    try {
      await api('/api/alerts', { body: { symbol, direction: n >= price ? 'above' : 'below', price: n } });
      setTarget('');
      await qc.invalidateQueries({ queryKey: ['alerts'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function remove(id: number) {
    await api(`/api/alerts/${id}`, { method: 'DELETE' });
    await qc.invalidateQueries({ queryKey: ['alerts'] });
  }

  return (
    <section className="space-y-3">
      <h2 className="text-xl font-medium">Price alerts</h2>
      <form onSubmit={add} className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted">Tell me when {symbol} reaches</span>
        <span className="flex items-center rounded-[3px] bg-surface ring-1 ring-line focus-within:ring-cobalt">
          <span className="pl-3 text-muted">$</span>
          <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder={price ? price.toFixed(2) : ''} className="w-24 bg-transparent px-2 py-2 outline-none" aria-label="Alert price" />
        </span>
        <Button type="submit" variant="secondary" disabled={!(n > 0) || price == null}>
          Add alert
        </Button>
      </form>
      {error && <p className="text-sm text-loss">{error}</p>}
      {mine.length > 0 && (
        <ul className="space-y-1.5 text-sm">
          {mine.map((a) => (
            <li key={a.id} className="flex items-center gap-3">
              <span>
                {a.direction === 'above' ? 'Rises to' : 'Falls to'} {fmtUsd(a.price)}
              </span>
              <span className="text-muted">{a.triggeredAt ? `Reached ${new Date(a.triggeredAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : 'Waiting'}</span>
              <Button variant="quiet" className="text-xs" onClick={() => remove(a.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
