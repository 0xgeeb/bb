export type ChainKind = 'evm' | 'solana';

export interface Chain {
  key: ChainKey;
  name: string;
  kind: ChainKind;
  /** EVM chain id; null for Solana. */
  chainId: number | null;
  /** Public fallback RPC. Override with <KEY>_RPC_URL. */
  defaultRpc: string;
  rpcEnv: string;
  /** DexScreener chain slug. */
  dexscreener: string;
  explorer: string;
  nativeSymbol: string;
}

export const CHAIN_KEYS = [
  'solana',
  'ethereum',
  'bsc',
  'arbitrum',
  'base',
  'optimism',
  'avalanche',
  'mantle',
  'monad',
  'hyperevm',
  'ink',
  'robinhood',
] as const;
export type ChainKey = (typeof CHAIN_KEYS)[number];

export const CHAINS: Record<ChainKey, Chain> = {
  solana: { key: 'solana', name: 'Solana', kind: 'solana', chainId: null, defaultRpc: 'https://api.mainnet-beta.solana.com', rpcEnv: 'SOLANA_RPC_URL', dexscreener: 'solana', explorer: 'https://solscan.io', nativeSymbol: 'SOL' },
  ethereum: { key: 'ethereum', name: 'Ethereum', kind: 'evm', chainId: 1, defaultRpc: 'https://ethereum-rpc.publicnode.com', rpcEnv: 'ETHEREUM_RPC_URL', dexscreener: 'ethereum', explorer: 'https://etherscan.io', nativeSymbol: 'ETH' },
  bsc: { key: 'bsc', name: 'BNB Chain', kind: 'evm', chainId: 56, defaultRpc: 'https://bsc-rpc.publicnode.com', rpcEnv: 'BSC_RPC_URL', dexscreener: 'bsc', explorer: 'https://bscscan.com', nativeSymbol: 'BNB' },
  arbitrum: { key: 'arbitrum', name: 'Arbitrum', kind: 'evm', chainId: 42161, defaultRpc: 'https://arbitrum-one-rpc.publicnode.com', rpcEnv: 'ARBITRUM_RPC_URL', dexscreener: 'arbitrum', explorer: 'https://arbiscan.io', nativeSymbol: 'ETH' },
  base: { key: 'base', name: 'Base', kind: 'evm', chainId: 8453, defaultRpc: 'https://base-rpc.publicnode.com', rpcEnv: 'BASE_RPC_URL', dexscreener: 'base', explorer: 'https://basescan.org', nativeSymbol: 'ETH' },
  optimism: { key: 'optimism', name: 'Optimism', kind: 'evm', chainId: 10, defaultRpc: 'https://optimism-rpc.publicnode.com', rpcEnv: 'OPTIMISM_RPC_URL', dexscreener: 'optimism', explorer: 'https://optimistic.etherscan.io', nativeSymbol: 'ETH' },
  avalanche: { key: 'avalanche', name: 'Avalanche', kind: 'evm', chainId: 43114, defaultRpc: 'https://avalanche-c-chain-rpc.publicnode.com', rpcEnv: 'AVALANCHE_RPC_URL', dexscreener: 'avalanche', explorer: 'https://snowtrace.io', nativeSymbol: 'AVAX' },
  mantle: { key: 'mantle', name: 'Mantle', kind: 'evm', chainId: 5000, defaultRpc: 'https://mantle-rpc.publicnode.com', rpcEnv: 'MANTLE_RPC_URL', dexscreener: 'mantle', explorer: 'https://mantlescan.xyz', nativeSymbol: 'MNT' },
  monad: { key: 'monad', name: 'Monad', kind: 'evm', chainId: 143, defaultRpc: 'https://rpc.monad.xyz', rpcEnv: 'MONAD_RPC_URL', dexscreener: 'monad', explorer: 'https://monadscan.com', nativeSymbol: 'MON' },
  hyperevm: { key: 'hyperevm', name: 'HyperEVM', kind: 'evm', chainId: 999, defaultRpc: 'https://rpc.hyperliquid.xyz/evm', rpcEnv: 'HYPEREVM_RPC_URL', dexscreener: 'hyperevm', explorer: 'https://hyperevmscan.io', nativeSymbol: 'HYPE' },
  ink: { key: 'ink', name: 'Ink', kind: 'evm', chainId: 57073, defaultRpc: 'https://rpc-gel.inkonchain.com', rpcEnv: 'INK_RPC_URL', dexscreener: 'ink', explorer: 'https://explorer.inkonchain.com', nativeSymbol: 'ETH' },
  robinhood: { key: 'robinhood', name: 'Robinhood Chain', kind: 'evm', chainId: 4663, defaultRpc: 'https://rpc.mainnet.chain.robinhood.com', rpcEnv: 'ROBINHOOD_RPC_URL', dexscreener: 'robinhood', explorer: 'https://robinhoodchain.blockscout.com', nativeSymbol: 'ETH' },
};

export function rpcUrl(chain: ChainKey): string {
  const c = CHAINS[chain];
  const explicit = process.env[c.rpcEnv];
  if (explicit) return explicit;
  if (chain === 'solana') {
    const helius = process.env.HELIUS_API_KEY;
    if (helius && helius !== 'REPLACE_ME') return `https://mainnet.helius-rpc.com/?api-key=${helius}`;
  }
  return c.defaultRpc;
}

export function isChainKey(x: string): x is ChainKey {
  return (CHAIN_KEYS as readonly string[]).includes(x);
}

export function chainByDexscreener(slug: string): ChainKey | undefined {
  return CHAIN_KEYS.find((k) => CHAINS[k].dexscreener === slug);
}

/** EVM addresses are stored lowercase; Solana mints are case-sensitive. */
export function normalizeAddress(chain: ChainKey, address: string): string {
  return CHAINS[chain].kind === 'evm' ? address.toLowerCase() : address;
}
