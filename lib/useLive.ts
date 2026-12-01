'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { QuotesEvent } from './events';

let connected = false;
const subscribers = new Set<() => void>();
const setConnected = (v: boolean) => {
  if (v === connected) return;
  connected = v;
  subscribers.forEach((f) => f());
};

/**
 * Opens /api/stream once for the app and refreshes the affected queries when the worker reports a change:
 * new prices → that stock's page, the portfolio and top stocks; a fired alert → alerts; new on-chain activity → activity and portfolio.
 */
export function useLiveUpdates(qc: QueryClient) {
  useEffect(() => {
    const es = new EventSource('/api/stream');
    es.onopen = () => setConnected(true);
    // EventSource reconnects by itself; polling takes over meanwhile. A 204 (no Redis) closes it for good.
    es.onerror = () => setConnected(false);
    es.addEventListener('quotes', (e) => {
      const { symbols } = JSON.parse((e as MessageEvent<string>).data) as QuotesEvent;
      for (const s of symbols) void qc.invalidateQueries({ queryKey: ['stock', s] });
      void qc.invalidateQueries({ queryKey: ['portfolio'] });
      void qc.invalidateQueries({ queryKey: ['top'] });
    });
    es.addEventListener('alerts', () => void qc.invalidateQueries({ queryKey: ['alerts'] }));
    es.addEventListener('activity', () => {
      void qc.invalidateQueries({ queryKey: ['activity'] });
      void qc.invalidateQueries({ queryKey: ['portfolio'] });
    });
    return () => {
      es.close();
      setConnected(false);
    };
  }, [qc]);
}

/** True while the live stream is open: polling can fall back to a slow safety interval. */
export function useLiveConnected(): boolean {
  return useSyncExternalStore(
    (f) => {
      subscribers.add(f);
      return () => subscribers.delete(f);
    },
    () => connected,
    () => false,
  );
}

/** Polling interval: `ms` without the live stream, a slow safety net (5 min) with it. */
export function pollEvery(live: boolean, ms: number): number {
  return live ? Math.max(ms, 5 * 60_000) : ms;
}
