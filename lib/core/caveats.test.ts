import { describe, expect, it } from 'vitest';
import { tokenCaveats, uniqueCaveats } from './caveats';

describe('tokenCaveats', () => {
  it('flags tokens counted 1:1 and pinned tokens', () => {
    expect(tokenCaveats({ issuer: 'ondo', shareModel: 'unit', trust: 'observed' }).map((c) => c.key)).toEqual(['unit', 'pinned']);
  });

  it('flags a ratio token whose multiplier is missing, not one that has it', () => {
    expect(tokenCaveats({ issuer: 'robinhood', shareModel: 'ui_multiplier', trust: 'official', multiplier: null }).map((c) => c.key)).toEqual(['ratio_pending']);
    expect(tokenCaveats({ issuer: 'robinhood', shareModel: 'ui_multiplier', trust: 'official', multiplier: 1.002 })).toEqual([]);
  });

  it('nothing to say about an issuer-listed rebasing token', () => {
    expect(tokenCaveats({ issuer: 'xstocks', shareModel: 'rebasing', trust: 'official' })).toEqual([]);
  });

  it('dedupes notes across a list', () => {
    const a = tokenCaveats({ issuer: 'ondo', shareModel: 'unit', trust: 'official' });
    expect(uniqueCaveats([a, a, []])).toHaveLength(1);
  });
});
