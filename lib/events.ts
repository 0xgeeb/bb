/** Live events the worker publishes on Redis and /api/stream forwards to browsers. */

/** Prices refreshed for these underlyings (published by the price service on `bb:quotes`). */
export interface QuotesEvent {
  symbols: string[];
  at: number;
}

/** Per-user changes, on `bb:events`. */
export type LiveEvent =
  /** Price alerts fired for these profiles. */
  | { type: 'alerts'; profileIds: string[] }
  /** New on-chain activity was saved for these wallets. */
  | { type: 'activity'; walletIds: number[] };

export const QUOTES_CHANNEL = 'bb:quotes';
export const EVENTS_CHANNEL = 'bb:events';
