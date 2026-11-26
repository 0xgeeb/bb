/**
 * Share-equivalent math. Each wrapper encodes corporate actions differently,
 * so "how many NVDA shares does this balance represent" depends on the model.
 */

export const SHARE_MODELS = [
  /** balanceOf() already reflects dividends/splits (xStocks EVM). */
  'rebasing',
  /** Raw balance × uiMultiplier()/1e18 (Robinhood Stock Tokens, bStocks / BEP-677). */
  'ui_multiplier',
  /** Token-2022 Scaled UI Amount: raw UI amount × mint multiplier (xStocks/Ondo on Solana). */
  'scaled_ui',
  /** No on-chain multiplier known: one token = one unit (Ondo EVM, Dinari). */
  'unit',
] as const;
export type ShareModel = (typeof SHARE_MODELS)[number];

/** Multiplier for a token; 1 for models that don't use one. */
export function effectiveMultiplier(model: ShareModel, multiplier: number | null | undefined): number {
  if (model === 'ui_multiplier' || model === 'scaled_ui') return multiplier && multiplier > 0 ? multiplier : 1;
  return 1;
}

/** Convert a raw integer balance to share-equivalents. */
export function rawToShares(raw: bigint, decimals: number, model: ShareModel, multiplier?: number | null): number {
  const tokens = bigintToNumber(raw, decimals);
  return tokens * effectiveMultiplier(model, multiplier);
}

/**
 * Convert a price quoted per whole raw token (e.g. DexScreener priceUsd) to a
 * price per share-equivalent.
 */
export function tokenPriceToSharePrice(pricePerToken: number, model: ShareModel, multiplier?: number | null): number {
  return pricePerToken / effectiveMultiplier(model, multiplier);
}

/** Premium (+) or discount (−) of an on-chain share price vs the reference price, as a fraction. */
export function premium(sharePrice: number, referencePrice: number): number | null {
  if (!(referencePrice > 0) || !(sharePrice > 0)) return null;
  return sharePrice / referencePrice - 1;
}

export function bigintToNumber(raw: bigint, decimals: number): number {
  const neg = raw < 0n;
  const abs = neg ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = abs / base;
  const frac = abs % base;
  const n = Number(whole) + Number(frac) / Number(base);
  return neg ? -n : n;
}

/** Parse a 1e18-scaled on-chain multiplier. */
export function parseWadMultiplier(wad: bigint): number {
  return bigintToNumber(wad, 18);
}
