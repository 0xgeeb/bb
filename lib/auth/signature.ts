import bs58 from 'bs58';
import nacl from 'tweetnacl';
import { createPublicClient, getAddress, http, isAddress, type Hex } from 'viem';
import { mainnet } from 'viem/chains';
import { rpcUrl } from '@/lib/core';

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

let evmClient: ReturnType<typeof createPublicClient> | undefined;

/**
 * Verifies a signature over `message`.
 * - EVM: hex signature; supports EOAs plus smart-contract wallets (ERC-1271 / ERC-6492) via an Ethereum RPC.
 * - Solana: base58 ed25519 signature.
 */
export async function verifyWalletSignature(kind: WalletKind, address: string, message: string, signature: string): Promise<boolean> {
  try {
    if (kind === 'evm') {
      evmClient ??= createPublicClient({ chain: mainnet, transport: http(rpcUrl('ethereum')) });
      return await evmClient.verifyMessage({ address: getAddress(address), message, signature: signature as Hex });
    }
    const sig = bs58.decode(signature);
    const pub = bs58.decode(address);
    if (sig.length !== 64 || pub.length !== 32) return false;
    return nacl.sign.detached.verify(new TextEncoder().encode(message), sig, pub);
  } catch {
    return false;
  }
}
