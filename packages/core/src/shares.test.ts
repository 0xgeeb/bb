import { describe, expect, it } from 'vitest';
import { bigintToNumber, parseWadMultiplier, premium, rawToShares, tokenPriceToSharePrice } from './shares.ts';

describe('share math', () => {
  it('converts raw bigint balances', () => {
    expect(bigintToNumber(1_500_000_000_000_000_000n, 18)).toBe(1.5);
    expect(bigintToNumber(12345n, 2)).toBeCloseTo(123.45);
  });

  it('rebasing tokens ignore the multiplier', () => {
    expect(rawToShares(2n * 10n ** 18n, 18, 'rebasing', 1.5)).toBe(2);
  });

  it('ui_multiplier scales balance and price (4-for-1 split)', () => {
    expect(rawToShares(10n ** 18n, 18, 'ui_multiplier', 4)).toBe(4);
    expect(tokenPriceToSharePrice(400, 'ui_multiplier', 4)).toBe(100);
  });

  it('parses 1e18 multipliers', () => {
    expect(parseWadMultiplier(1_000_775_159_164_630_595n)).toBeCloseTo(1.000775159, 8);
  });

  it('computes premium', () => {
    expect(premium(101, 100)).toBeCloseTo(0.01);
    expect(premium(99, 100)).toBeCloseTo(-0.01);
    expect(premium(1, 0)).toBeNull();
  });
});
