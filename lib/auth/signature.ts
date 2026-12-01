import bs58 from 'bs58';
import nacl from 'tweetnacl';
import { createPublicClient, getAddress, http, isAddress, recoverMessageAddress, type Hex, type PublicClient } from 'viem';
import { CHAINS, rpcUrl, type ChainKey } from '@/lib/core';

export type WalletKind = 'evm' | 'solana';

export function isWalletKind(x: unknown): x is WalletKind {
  return x === 'evm' || x === 'solana';
}

/** Validates and canonicalizes an address: checksummed EVM, base58 Solana pubkey. Returns null if invalid. */
export function normalizeWalletAddress(kind: WalletKind, address: string): string | null {
  const a = address.trim();
  if (kind === 'evm') return isAddress(a, { strict: false }) ? getAddress(a) : null;
  try {
    return bs58.decode(a).length === 32 ? a : null;
  } catch {
    return null;
  }
}

export interface ChallengeInput {
  kind: WalletKind;
  address: string;
  domain: string;
  uri: string;
  nonce: string;
  issuedAt: Date;
  expiresAt: Date;
}

/** Human-readable sign-in message (SIWE-style, chain-agnostic). */
export function buildChallengeMessage(c: ChallengeInput): string {
  const account = c.kind === 'evm' ? 'Ethereum' : 'Solana';
  return [
    `${c.domain} wants you to sign in with your ${account} account:`,
    c.address,
    '',
    'Sign in to bb. This only proves you own this wallet. It does not send a transaction or cost any fees.',
    '',
    `URI: ${c.uri}`,
    `Nonce: ${c.nonce}`,
    `Issued At: ${c.issuedAt.toISOString()}`,
    `Expiration Time: ${c.expiresAt.toISOString()}`,
  ].join('\n');
}

const clients = new Map<ChainKey, PublicClient>();
function client(chain: ChainKey): PublicClient {
  let c = clients.get(chain);
  if (!c) {
    c = createPublicClient({ transport: http(rpcUrl(chain), { retryCount: 1, timeout: 10_000 }) }) as PublicClient;
    clients.set(chain, c);
  }
  return c;
}

/** Contract wallets are checked on Ethereum first, then on every other EVM chain bb supports (a Safe often lives on one L2 only). */
const EVM_CHAINS = (Object.keys(CHAINS) as ChainKey[]).filter((c) => CHAINS[c].kind === 'evm');

async function verifyEvm(address: Hex, message: string, signature: Hex): Promise<boolean> {
  // Ordinary wallet: the signature recovers to the address, no network needed.
  try {
    if ((await recoverMessageAddress({ message, signature })) === address) return true;
  } catch {
    // not a plain 65-byte signature: a contract wallet's
  }
  // Contract wallet (ERC-1271), or one not deployed yet (ERC-6492, verifiable on any chain).
  const check = (chain: ChainKey) => client(chain).verifyMessage({ address, message, signature }).catch(() => false);
  if (await check('ethereum')) return true;
  const rest = await Promise.all(EVM_CHAINS.filter((c) => c !== 'ethereum').map(check));
  return rest.some(Boolean);
}

/**
 * Verifies a signature over `message`.
 * - EVM: hex signature; EOAs locally, smart-contract wallets (ERC-1271 / ERC-6492) on whichever supported chain they're deployed on.
 * - Solana: base58 ed25519 signature.
 */
export async function verifyWalletSignature(kind: WalletKind, address: string, message: string, signature: string): Promise<boolean> {
  try {
    if (kind === 'evm') {
      return await verifyEvm(getAddress(address), message, signature as Hex);
    }
    const sig = bs58.decode(signature);
    const pub = bs58.decode(address);
    if (sig.length !== 64 || pub.length !== 32) return false;
    return nacl.sign.detached.verify(new TextEncoder().encode(message), sig, pub);
  } catch {
    return false;
  }
}
