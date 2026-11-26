import { describe, expect, it } from 'vitest';
import { marketStateAt } from './reference.ts';

const p = { pre: { start: 100, end: 200 }, regular: { start: 200, end: 300 }, post: { start: 300, end: 400 } };

describe('marketStateAt', () => {
  it('classifies sessions', () => {
    expect(marketStateAt(150, p)).toBe('pre');
    expect(marketStateAt(250, p)).toBe('regular');
    expect(marketStateAt(350, p)).toBe('post');
    expect(marketStateAt(450, p)).toBe('closed');
    expect(marketStateAt(450)).toBe('closed');
  });
});
