import { CHAINS, type ChainKey } from '@/lib/core/chains';

export function tokenExplorerUrl(chain: ChainKey, address: string): string {
  return chain === 'solana' ? `https://solscan.io/token/${address}` : `${CHAINS[chain].explorer}/token/${address}`;
}

export function txExplorerUrl(chain: ChainKey, hash: string): string {
  return chain === 'solana' ? `https://solscan.io/tx/${hash}` : `${CHAINS[chain].explorer}/tx/${hash}`;
}
