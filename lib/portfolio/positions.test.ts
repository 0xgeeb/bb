import { describe, expect, it } from 'vitest';
import { buildPortfolio, type HoldingRow } from './positions';

const base = {
  underlyingName: 'NVIDIA',
  logo: null,
  refPrice: 100,
  refPreviousClose: 98,
  refMarketState: 'regular',
  liquidityUsd: 1_000_000,
  quotedAt: new Date(),
  raw: '0',
  shareModel: 'scaled_ui',
  trust: 'official',
  multiplier: 1.01,
};

const row = (o: Partial<HoldingRow>): HoldingRow => ({
  ...base,
  walletId: 1,
  tokenId: 1,
  underlying: 'NVDA',
  issuer: 'xstocks',
  chain: 'solana',
  tokenSymbol: 'NVDAx',
  tokenAddress: 'x',
  shares: 1,
  pricePerShare: 100,
  ...o,
});

describe('buildPortfolio', () => {
  it('merges wrappers of one stock into a single position', () => {
    const p = buildPortfolio([
      row({ tokenId: 1, shares: 6, pricePerShare: 101 }),
      row({ tokenId: 2, issuer: 'robinhood', chain: 'robinhood', tokenSymbol: 'NVDA', shares: 4, pricePerShare: 99 }),
    ]);
    expect(p.positions).toHaveLength(1);
    const pos = p.positions[0]!;
    expect(pos.shares).toBe(10);
    expect(pos.value).toBeCloseTo(6 * 101 + 4 * 99);
    expect(pos.holdings.map((h) => h.weight)).toEqual([0.6, 0.4]);
    // share-weighted premium: (6 * 1% + 4 * -1%) / 10
    expect(pos.premium).toBeCloseTo(0.002);
    expect(pos.dayChange).toBeCloseTo(10 * 2);
    expect(p.value).toBeCloseTo(1002);
  });

  it('falls back to the reference price and flags unpriced holdings', () => {
    const p = buildPortfolio([
      row({ pricePerShare: null, shares: 2 }),
      row({ tokenId: 3, underlying: 'XYZ', refPrice: null, refPreviousClose: null, pricePerShare: null, shares: 5 }),
    ]);
    const nvda = p.positions.find((x) => x.symbol === 'NVDA')!;
    expect(nvda.value).toBe(200);
    expect(nvda.partiallyPriced).toBe(false);
    const xyz = p.positions.find((x) => x.symbol === 'XYZ')!;
    expect(xyz.value).toBe(0);
    expect(xyz.partiallyPriced).toBe(true);
  });

  it('sorts positions by value and skips empty balances', () => {
    const p = buildPortfolio([row({ underlying: 'A', shares: 1 }), row({ underlying: 'B', shares: 3 }), row({ underlying: 'C', shares: 0 })]);
    expect(p.positions.map((x) => x.symbol)).toEqual(['B', 'A']);
  });
});
