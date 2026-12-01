import bs58 from 'bs58';
import nacl from 'tweetnacl';
import { privateKeyToAccount } from 'viem/accounts';
import { describe, expect, it } from 'vitest';
import { buildChallengeMessage, normalizeWalletAddress, verifyWalletSignature } from './signature.ts';
import { createMergeTicket, createResumeToken, createSessionToken, readMergeTicket, readResumeToken, readSessionToken } from './session.ts';

const msg = buildChallengeMessage({
  kind: 'evm',
  address: '0x0000000000000000000000000000000000000001',
  domain: 'localhost:3000',
  uri: 'http://localhost:3000',
  nonce: 'abc',
  issuedAt: new Date(0),
  expiresAt: new Date(1000),
});

describe('addresses', () => {
  it('checksums EVM and validates Solana', () => {
    expect(normalizeWalletAddress('evm', '0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec')).toBe('0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC');
    expect(normalizeWalletAddress('evm', '0x123')).toBeNull();
    expect(normalizeWalletAddress('solana', 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh')).toBe('Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh');
    expect(normalizeWalletAddress('solana', 'not-base58!')).toBeNull();
  });
});

describe('signatures', () => {
  it('verifies an EOA signature', async () => {
    const acct = privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d');
    const sig = await acct.signMessage({ message: msg });
    expect(await verifyWalletSignature('evm', acct.address, msg, sig)).toBe(true);
    expect(await verifyWalletSignature('evm', acct.address, msg + 'x', sig)).toBe(false);
  });

  it('verifies a Solana ed25519 signature', async () => {
    const kp = nacl.sign.keyPair();
    const address = bs58.encode(kp.publicKey);
    const sig = bs58.encode(nacl.sign.detached(new TextEncoder().encode(msg), kp.secretKey));
    expect(await verifyWalletSignature('solana', address, msg, sig)).toBe(true);
    expect(await verifyWalletSignature('solana', bs58.encode(nacl.sign.keyPair().publicKey), msg, sig)).toBe(false);
  });
});

describe('session', () => {
  it('round-trips a profile id', async () => {
    process.env.SESSION_SECRET = 'x'.repeat(32);
    const t = await createSessionToken('p1');
    expect(await readSessionToken(t)).toBe('p1');
    expect(await readSessionToken(t + 'x')).toBeNull();
  });

  it('keeps session, resume and merge tokens apart', async () => {
    process.env.SESSION_SECRET = 'x'.repeat(32);
    const resume = await createResumeToken('p1');
    expect(await readResumeToken(resume)).toBe('p1');
    expect(await readSessionToken(resume)).toBeNull();
    expect(await readResumeToken(await createSessionToken('p1'))).toBeNull();
    const ticket = await createMergeTicket('p1', 'p2');
    expect(await readMergeTicket(ticket)).toEqual({ profileId: 'p1', otherProfileId: 'p2' });
    expect(await readSessionToken(ticket)).toBeNull();
  });
});
