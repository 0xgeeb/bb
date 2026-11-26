import { describe, expect, it } from 'vitest';
import { computeBasis } from './basis';

const t = (side: string, shares: number, usd: number, feesUsd = 0) => ({ underlying: 'NVDA', side, shares, usd, feesUsd });

describe('computeBasis (average cost)', () => {
  it('averages buys including fees', () => {
    const b = computeBasis([t('buy', 1, 100, 1), t('buy', 1, 120, 1)]).get('NVDA')!;
    expect(b.shares).toBe(2);
    expect(b.cost).toBeCloseTo(222);
  });

  it('removes sold shares at average cost', () => {
    const b = computeBasis([t('buy', 2, 200), t('buy', 2, 300), t('sell', 1, 999)]).get('NVDA')!;
    expect(b.shares).toBe(3);
    expect(b.cost).toBeCloseTo(375);
  });

  it('ignores sells of shares bought elsewhere', () => {
    const b = computeBasis([t('sell', 5, 500), t('buy', 1, 100)]).get('NVDA')!;
    expect(b).toEqual({ shares: 1, cost: 100 });
  });
});
