'use client';

import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * False while rendering on the server and hydrating, true after. Text that depends on the browser's time zone or clock
 * (dates, "3 min ago") waits for it, so server-rendered HTML always matches the first client render.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
