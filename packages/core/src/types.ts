import type { ChainKey } from './chains.ts';
import type { IssuerKey } from './issuers.ts';
import type { ShareModel } from './shares.ts';

/**
 * How we know a token is genuine:
 * - official:    listed by the issuer's own API or announcement
 * - fingerprint: discovered, and its proxy beacon / mint authority matches an official anchor
 * - observed:    discovered, matches a pinned fingerprint that has no official anchor yet
 */
export type TrustLevel = 'official' | 'fingerprint' | 'observed';

export interface TokenRecord {
  underlying: string;
  issuer: IssuerKey;
  chain: ChainKey;
  address: string;
  symbol: string;
  name: string;
  decimals: number;
  shareModel: ShareModel;
  trust: TrustLevel;
  source: string;
  fingerprint: string | null;
}

export interface UnderlyingRecord {
  symbol: string;
  name: string | null;
  isin: string | null;
  exchange: string | null;
  logo: string | null;
}
