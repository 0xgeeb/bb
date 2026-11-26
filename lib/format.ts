const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdSigned = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtUsd = (n: number) => usd.format(n);
export const fmtUsdSigned = (n: number) => usdSigned.format(n);

export function fmtPct(n: number | null | undefined, signed = true): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const s = (n * 100).toFixed(2);
  return signed && n > 0 ? `+${s}%` : `${s}%`;
}

/** Shares with up to 4 decimals, trimming trailing zeros. */
export function fmtShares(n: number): string {
  return n.toLocaleString('en-US', { maximumFractionDigits: n >= 100 ? 2 : 4 });
}

export function fmtAgo(iso: string | null): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  return `${Math.floor(s / 3600)} h ago`;
}
