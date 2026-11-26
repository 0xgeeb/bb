import { CHAINS, type ChainKey } from '@/lib/core/chains';
import type { IssuerKey } from '@/lib/core/issuers';

export const chainName = (c: string) => CHAINS[c as ChainKey]?.name ?? c;

/** Fixed issuer colors so a wrapper looks the same everywhere. */
export const ISSUER_COLORS: Record<IssuerKey, string> = {
  xstocks: '#2440e6',
  ondo: '#0d8c86',
  robinhood: '#c98a0b',
  bstocks: '#7c4ddb',
  dinari: '#d0456f',
};

export const issuerColor = (i: string) => ISSUER_COLORS[i as IssuerKey] ?? '#5b6474';
