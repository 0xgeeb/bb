import { CHAINS, type ChainKey } from '@/lib/core/chains';
import type { IssuerKey } from '@/lib/core/issuers';

export const chainName = (c: string) => CHAINS[c as ChainKey]?.name ?? c;

/**
 * Fixed issuer colors (categorical, assigned once, never by rank) so a wrapper
 * looks the same everywhere. Validated with the dataviz palette checker on the
 * light surface: lightness band, chroma floor, CVD and contrast all pass.
 */
export const ISSUER_COLORS: Record<IssuerKey, string> = {
  xstocks: '#2440e6',
  ondo: '#00939c',
  robinhood: '#b07500',
  bstocks: '#7c4ddb',
  coinbase: '#0a7aa8',
  dinari: '#d43f6c',
};

export const issuerColor = (i: string) => ISSUER_COLORS[i as IssuerKey] ?? '#5b6474';
