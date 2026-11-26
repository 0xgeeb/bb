'use client';

import { useSyncExternalStore } from 'react';

const KEY = 'bb:advanced';
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener('storage', fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', fn);
  };
}

/** "Advanced" mode: show addresses, contracts and multipliers. Persisted per browser. */
export function useAdvanced(): [boolean, (v: boolean) => void] {
  const on = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) === '1', () => false);
  const set = (v: boolean) => {
    localStorage.setItem(KEY, v ? '1' : '0');
    listeners.forEach((l) => l());
  };
  return [on, set];
}
