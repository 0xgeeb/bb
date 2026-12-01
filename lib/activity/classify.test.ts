import { describe, expect, it } from 'vitest';
import { classifyTx, type TransferLog } from './classify';

const ME = '0x00000000000000000000000000000000000000aa';
const ROUTER = '0x00000000000000000000000000000000000000bb';
const POOL = '0x00000000000000000000000000000000000000cc';
const FRIEND = '0x00000000000000000000000000000000000000dd';
const NVDA = '0x00000000000000000000000000000000000000e1';
const AAPL = '0x00000000000000000000000000000000000000e2';
const USDC = '0x00000000000000000000000000000000000000f1';
const stocks = new Set([NVDA, AAPL]);
const stables = new Map([[USDC, 6]]);
const t = (token: string, from: string, to: string, value: bigint): TransferLog => ({ token, from, to, value });
const tx = (from: string, to: string | null, value = 0n) => ({ hash: '0x1', from, to, value });

describe('classifyTx', () => {
  it('stablecoin out, stock in: buy with exact USD', () => {
    const r = classifyTx(ME, tx(ME, ROUTER), [t(USDC, ME, POOL, 5_000_000n), t(NVDA, POOL, ME, 3_000_000n)], stocks, stables);
    expect(r).toEqual([{ token: NVDA, kind: 'buy', raw: 3_000_000n, usd: 5 }]);
  });

  it('stock out, stablecoin in: sell with exact USD', () => {
    const r = classifyTx(ME, tx(ME, ROUTER), [t(NVDA, ME, POOL, 3_000_000n), t(USDC, POOL, ME, 4_900_000n)], stocks, stables);
    expect(r).toEqual([{ token: NVDA, kind: 'sell', raw: 3_000_000n, usd: 4.9 }]);
  });

  it('bought with ETH through an app: buy without exact USD', () => {
    const r = classifyTx(ME, tx(ME, ROUTER, 10n ** 15n), [t(NVDA, POOL, ME, 1n)], stocks, stables);
    expect(r).toEqual([{ token: NVDA, kind: 'buy', raw: 1n, usd: null }]);
  });

  it('direct transfer out (wallet called the token): send', () => {
    const r = classifyTx(ME, tx(ME, NVDA), [t(NVDA, ME, FRIEND, 7n)], stocks, stables);
    expect(r).toEqual([{ token: NVDA, kind: 'send', raw: 7n, usd: null }]);
  });

  it('someone else sent it in: receive', () => {
    const r = classifyTx(ME, tx(FRIEND, NVDA), [t(NVDA, FRIEND, ME, 7n)], stocks, stables);
    expect(r).toEqual([{ token: NVDA, kind: 'receive', raw: 7n, usd: null }]);
  });

  it('two stocks in one swap: no USD attributed', () => {
    const r = classifyTx(ME, tx(ME, ROUTER), [t(NVDA, ME, POOL, 2n), t(AAPL, POOL, ME, 3n)], stocks, stables);
    expect(r).toEqual([
      { token: NVDA, kind: 'sell', raw: 2n, usd: null },
      { token: AAPL, kind: 'buy', raw: 3n, usd: null },
    ]);
  });

  it('ignores transfers that do not touch the wallet and untracked tokens', () => {
    const OTHER = '0x00000000000000000000000000000000000000ff';
    expect(classifyTx(ME, tx(ME, ROUTER), [t(NVDA, POOL, FRIEND, 5n), t(OTHER, POOL, ME, 5n)], stocks, stables)).toEqual([]);
  });
});
