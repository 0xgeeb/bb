import bs58 from 'bs58';
import nacl from 'tweetnacl';
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts';
import { afterAll, describe, expect, it } from 'vitest';
import { createDb } from '@/lib/db';
import { addWatchWallet, createChallenge, getProfile, mergeProfiles, removeWallet, verifyAndSignIn } from './profiles.ts';

const url = process.env.DATABASE_URL;
const ctx = { domain: 'localhost:3000', uri: 'http://localhost:3000' };

describe.skipIf(!url)('profiles (db)', () => {
  const db = createDb(url);
  afterAll(() => db.$client.end());

  const evm = privateKeyToAccount(generatePrivateKey());
  const sol = nacl.sign.keyPair();
  const solAddr = bs58.encode(sol.publicKey);

  const signEvm = async () => {
    const c = await createChallenge(db, { kind: 'evm', address: evm.address, ...ctx });
    return { nonce: c.nonce, sig: await evm.signMessage({ message: c.message }) };
  };
  const signSol = async (kp = sol) => {
    const c = await createChallenge(db, { kind: 'solana', address: bs58.encode(kp.publicKey), ...ctx });
    return { nonce: c.nonce, sig: bs58.encode(nacl.sign.detached(new TextEncoder().encode(c.message), kp.secretKey)) };
  };

  let profileId = '';

  it('creates a profile on first sign-in and returns it again later', async () => {
    const a = await signEvm();
    profileId = (await verifyAndSignIn(db, a.nonce, a.sig, null)).profileId;
    const b = await signEvm();
    expect(await verifyAndSignIn(db, b.nonce, b.sig, null)).toEqual({ profileId });
  });

  it('rejects a replayed challenge', async () => {
    const a = await signEvm();
    await verifyAndSignIn(db, a.nonce, a.sig, null);
    await expect(verifyAndSignIn(db, a.nonce, a.sig, null)).rejects.toMatchObject({ code: 'invalid_challenge' });
  });

  it('links a Solana wallet to the signed-in profile', async () => {
    const s = await signSol();
    expect(await verifyAndSignIn(db, s.nonce, s.sig, profileId)).toEqual({ profileId });
    const s2 = await signSol();
    expect(await verifyAndSignIn(db, s2.nonce, s2.sig, null)).toEqual({ profileId });
    const p = await getProfile(db, profileId);
    expect(p!.wallets.map((w) => [w.kind, w.address, w.verified])).toEqual([
      ['evm', evm.address, true],
      ['solana', solAddr, true],
    ]);
  });

  it('reports a wallet owned by another profile, then merges the two into the one picked', async () => {
    const other = nacl.sign.keyPair();
    const o = await signSol(other);
    const otherId = (await verifyAndSignIn(db, o.nonce, o.sig, null)).profileId;
    await addWatchWallet(db, otherId, 'evm', evm.address, 'same address, watched');
    const o2 = await signSol(other);
    expect(await verifyAndSignIn(db, o2.nonce, o2.sig, profileId)).toEqual({ profileId, conflictWith: otherId });

    await mergeProfiles(db, profileId, otherId);
    expect(await getProfile(db, otherId)).toBeNull();
    const p = await getProfile(db, profileId);
    expect(p!.wallets.map((w) => [w.kind, w.address, w.verified, w.label])).toEqual([
      ['evm', evm.address, true, 'same address, watched'],
      ['solana', solAddr, true, null],
      ['solana', bs58.encode(other.publicKey), true, null],
    ]);
    // The moved wallet now signs in to the kept profile.
    const o3 = await signSol(other);
    expect(await verifyAndSignIn(db, o3.nonce, o3.sig, null)).toEqual({ profileId });
    // Put the test back the way the next case expects: one more verified wallet to remove.
    await removeWallet(db, profileId, p!.wallets[2]!.id);
  });

  it('adds watch-only wallets and protects the last verified wallet', async () => {
    const w = await addWatchWallet(db, profileId, 'evm', '0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec', 'cold');
    expect(w.verified).toBe(false);
    await removeWallet(db, profileId, w.id);
    const p = await getProfile(db, profileId);
    const [first, second] = p!.wallets;
    await removeWallet(db, profileId, second!.id);
    await expect(removeWallet(db, profileId, first!.id)).rejects.toMatchObject({ code: 'last_wallet' });
  });
});
