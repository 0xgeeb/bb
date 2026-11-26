import { describe, expect, it } from 'vitest';
import { candidatesFromPairs, normalizeTicker, type DexPair } from './sources.ts';

const pair = (chainId: string, address: string, symbol: string): DexPair => ({
  chainId,
  dexId: 'x',
  pairAddress: '0x',
  baseToken: { address, symbol, name: symbol },
  quoteToken: { address: '0xq', symbol: 'USDC', name: 'USDC' },
});

describe('registry sources', () => {
  it('normalizes share-class tickers', () => {
    expect(normalizeTicker('brk.b')).toBe('BRK-B');
  });

  it('extracts exact-symbol candidates on allowed chains, deduped', () => {
    const c = candidatesFromPairs(
      [pair('bsc', '0xA', 'NVDAon'), pair('bsc', '0xa', 'NVDAon'), pair('pulsechain', '0xB', 'NVDAon'), pair('ethereum', '0xC', 'NVDAONX'), pair('base', '0xD', 'NVDAon')],
      'NVDAon',
      ['bsc', 'ethereum'],
    );
    expect(c).toEqual([{ chain: 'bsc', address: '0xA', symbol: 'NVDAon', name: 'NVDAon' }]);
  });
});
