'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { CorporateAction } from '@/lib/market/corporate';
import { api } from '@/lib/api';

const KIND: Record<CorporateAction['kind'], string> = { dividend: 'Dividend', split: 'Stock split', reverse_split: 'Reverse split', other: 'Adjustment' };

/** Dividends and splits, as xStocks applied them to its multiplier. */
export function CorporateActions({ symbol }: { symbol: string }) {
  const [all, setAll] = useState(false);
  const { data } = useQuery({ queryKey: ['actions', symbol], queryFn: () => api<{ actions: CorporateAction[] }>(`/api/stocks/${symbol}/actions`), staleTime: 3600_000 });
  const actions = data?.actions ?? [];
  if (!actions.length) return null;
  const shown = all ? actions : actions.slice(0, 6);
  const yearAgo = Date.now() - 365 * 86400_000;
  const trailing = actions.filter((a) => a.kind === 'dividend' && Date.parse(a.date) > yearAgo).reduce((m, a) => m * (1 + a.change), 1) - 1;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-xl font-medium">Dividends and splits</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">
          {trailing > 0 ? `Reinvested dividends added ${(trailing * 100).toFixed(2)}% more shares over the past year. ` : ''}
          Dates and amounts as xStocks applied them; other issuers follow the same events on their own schedule.
        </p>
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="pb-2 font-normal">Date</th>
            <th className="pb-2 font-normal">Event</th>
            <th className="pb-2 text-right font-normal">Effect on your shares</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((a) => (
            <tr key={a.date} className="border-t border-line">
              <td className="py-2">{new Date(a.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</td>
              <td className="py-2">{KIND[a.kind]}</td>
              <td className="py-2 text-right">{a.ratio ? `${a.ratio >= 1 ? `${+a.ratio.toFixed(4)}-for-1` : `1-for-${+(1 / a.ratio).toFixed(4)}`}` : `+${(a.change * 100).toFixed(3)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {actions.length > 6 && (
        <button onClick={() => setAll(!all)} className="text-sm text-cobalt hover:underline">
          {all ? 'Show fewer' : `Show all ${actions.length}`}
        </button>
      )}
    </section>
  );
}
