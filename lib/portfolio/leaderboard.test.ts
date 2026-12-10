import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb, referencePrices, tokens, underlyings, walletBalances } from '@/lib/db';
import { addWatchWallet, createChallenge, getProfile, verifyAndSignIn } from '@/lib/auth/profiles';
import type { HoldingRow } from './positions';
import { leaderboard, rankProfiles, type VerifiedWallet } from './leaderboard';

const row = (o: Partial<HoldingRow>): HoldingRow => ({
  underlyingName: null,
  logo: null,
  refPrice: 100,
  refPreviousClose: 100,
  refMarketState: 'regular',
  liquidityUsd: null,
  quotedAt: null,
  raw: '0',
  shareModel: 'scaled_ui',
  trust: 'official',
  multiplier: 1,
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

const w = (id: number, profileId: string): VerifiedWallet => ({ id, profileId, kind: 'evm', address: `0x${id}` });

describe('rankProfiles', () => {
  it('ranks profiles by the total across their wallets', () => {
    const ranked = rankProfiles(
      [w(1, 'a'), w(2, 'a'), w(3, 'b')],
      [
        row({ walletId: 1, shares: 3 }),
        row({ walletId: 2, underlying: 'AAPL', tokenId: 2, shares: 4 }),
        row({ walletId: 3, shares: 5 }),
      ],
    );
    expect(ranked.map((e) => [e.rank, e.profileId, e.value, e.stocks])).toEqual([
      [1, 'a', 700, 2],
      [2, 'b', 500, 1],
    ]);
    // The wallet holding the most is listed first.
    expect(ranked[0]!.wallets.map((x) => x.address)).toEqual(['0x2', '0x1']);
    expect(ranked[0]!.top.map((t) => t.symbol)).toEqual(['AAPL', 'NVDA']);
  });

  it('ignores holdings of wallets not passed in (watch-only) and empty profiles', () => {
    const ranked = rankProfiles([w(1, 'a'), w(2, 'b')], [row({ walletId: 1, shares: 1 }), row({ walletId: 9, shares: 1000 })]);
    expect(ranked.map((e) => e.profileId)).toEqual(['a']);
  });
});

const url = process.env.DATABASE_URL;

describe.skipIf(!url)('leaderboard (db)', () => {
  const db = createDb(url);
  afterAll(() => db.$client.end());
  const ctx = { domain: 'localhost:3000', uri: 'http://localhost:3000' };

  it('counts signed wallets only, never watched addresses', async () => {
    const signIn = async () => {
      const acct = privateKeyToAccount(generatePrivateKey());
      const c = await createChallenge(db, { kind: 'evm', address: acct.address, ...ctx });
      return (await verifyAndSignIn(db, c.nonce, await acct.signMessage({ message: c.message }), null)).profileId;
    };
    const small = await signIn();
    const whale = await signIn();
    // `small` watches a huge holder; it must not lift them above `whale`.
    const watched = await addWatchWallet(db, small, 'evm', privateKeyToAccount(generatePrivateKey()).address, 'whale');

    await db.insert(underlyings).values({ symbol: 'LBTEST', name: 'Leaderboard test' }).onConflictDoNothing();
    await db.insert(referencePrices).values({ symbol: 'LBTEST', price: 100, source: 'test' }).onConflictDoNothing();
    const [t] = await db
      .insert(tokens)
      .values({ underlying: 'LBTEST', issuer: 'xstocks', chain: 'base', address: '0x00000000000000000000000000000000000000bb', symbol: 'LBTESTx', name: 'Leaderboard test xStock', decimals: 18, shareModel: 'fixed', trust: 'official', source: 'test' })
      .returning({ id: tokens.id });
    const walletOf = async (id: string) => (await getProfile(db, id))!.wallets.find((x) => x.verified)!.id;
    await db.insert(walletBalances).values([
      { walletId: await walletOf(small), tokenId: t!.id, raw: '1', shares: 1 },
      { walletId: await walletOf(whale), tokenId: t!.id, raw: '10', shares: 10 },
      { walletId: watched.id, tokenId: t!.id, raw: '1000', shares: 1000 },
    ]);

    const board = (await leaderboard(db, { fresh: true })).filter((e) => e.profileId === small || e.profileId === whale);
    expect(board.map((e) => e.profileId)).toEqual([whale, small]);
    expect(board[1]!.wallets).toHaveLength(1);
  });
});
