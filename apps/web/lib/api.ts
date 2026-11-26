export type WalletKind = 'evm' | 'solana';

export interface Wallet {
  id: number;
  kind: WalletKind;
  address: string;
  verified: boolean;
  label: string | null;
  createdAt: string;
}

export interface Profile {
  id: string;
  wallets: Wallet[];
}

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
  }
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? (init?.body ? 'POST' : 'GET'),
    headers: init?.body ? { 'content-type': 'application/json' } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? 'error', data.message ?? res.statusText, res.status);
  return data as T;
}

/** Guess the address family from its shape. */
export function detectKind(address: string): WalletKind | null {
  const a = address.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(a)) return 'evm';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)) return 'solana';
  return null;
}

export function shortAddress(a: string): string {
  return a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a;
}

export function explorerUrl(kind: WalletKind, address: string): string {
  return kind === 'evm' ? `https://etherscan.io/address/${address}` : `https://solscan.io/account/${address}`;
}
