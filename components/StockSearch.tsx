'use client';

import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { StockSummary } from '@/lib/market/stocks';
import { api } from '@/lib/api';
import { fmtPct, fmtUsd } from '@/lib/format';

/** Header search: ticker or company name. "/" focuses it. */
export function StockSearch() {
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 120);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const { data } = useQuery({
    queryKey: ['search', debounced],
    queryFn: () => api<{ results: StockSummary[] }>(`/api/search?q=${encodeURIComponent(debounced)}`),
    enabled: open,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
  const results = data?.results ?? [];

  function go(symbol: string) {
    setOpen(false);
    setQ('');
    inputRef.current?.blur();
    router.push(`/stock/${symbol}`);
  }

  return (
    <div className="relative w-full md:max-w-64">
      <input
        ref={inputRef}
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && results[active]) {
            go(results[active]!.symbol);
          } else if (e.key === 'Escape') {
            setOpen(false);
            inputRef.current?.blur();
          }
        }}
        placeholder="Search stocks"
        aria-label="Search stocks"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        className="w-full rounded-[3px] bg-paper px-3 py-2 text-sm ring-1 ring-line placeholder:text-muted/80 focus:bg-surface"
      />
      {open && results.length > 0 && (
        <ul id={listId} role="listbox" className="absolute left-0 right-0 top-full z-20 mt-1 min-w-72 overflow-hidden rounded-[3px] bg-surface py-1 shadow-lg ring-1 ring-line sm:right-auto">
          {!debounced.trim() && <li className="px-3 pb-1 pt-1.5 text-xs text-muted">Most traded on-chain</li>}
          {results.map((r, i) => (
            <li
              key={r.symbol}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                go(r.symbol);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center justify-between gap-4 px-3 py-2 text-sm ${i === active ? 'bg-paper' : ''}`}
            >
              <span className="min-w-0">
                <span className="font-semibold">{r.symbol}</span>
                <span className="ml-2 truncate text-muted">{r.name}</span>
              </span>
              <span className="shrink-0 text-right">
                {r.price != null ? fmtUsd(r.price) : ''}
                {r.changePct != null && <span className={`ml-2 ${r.changePct >= 0 ? 'text-gain' : 'text-loss'}`}>{fmtPct(r.changePct)}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
