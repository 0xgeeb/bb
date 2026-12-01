import { cookieStorage, createStorage } from 'wagmi';
import { baseAccount, coinbaseWallet } from 'wagmi/connectors';
import { WagmiAdapter } from '@reown/appkit-adapter-wagmi';
import { SolanaAdapter } from '@reown/appkit-adapter-solana/react';
import {
  arbitrum,
  avalanche,
  base,
  bsc,
  hyperEvm,
  ink,
  mainnet,
  mantle,
  monad,
  optimism,
  robinhood,
  solana,
  type AppKitNetwork,
} from '@reown/appkit/networks';

export const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID ?? '';
if (!projectId) console.warn('NEXT_PUBLIC_REOWN_PROJECT_ID is not set');

/** Every chain the registry covers. */
export const evmNetworks = [mainnet, bsc, arbitrum, base, optimism, avalanche, mantle, monad, hyperEvm, ink, robinhood] as [AppKitNetwork, ...AppKitNetwork[]];
export const networks = [...evmNetworks, solana] as [AppKitNetwork, ...AppKitNetwork[]];

export const wagmiAdapter = new WagmiAdapter({
  storage: createStorage({ storage: cookieStorage }),
  ssr: true,
  projectId,
  networks: evmNetworks,
  // AppKit adds these two itself with Coinbase telemetry on (it posts to cca-lite.coinbase.com, which ad blockers
  // and VPN DNS filters block, logging "AnalyticsSDKApiError: Failed to fetch"). Passing them here turns it off.
  connectors: [baseAccount({ appName: 'bb', preference: { telemetry: false } }), coinbaseWallet({ appName: 'bb', preference: { options: 'all', telemetry: false } })],
});

export const solanaAdapter = new SolanaAdapter();

export const metadata = {
  name: 'bb',
  description: 'Every tokenized stock, one portfolio.',
  url: typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000',
  icons: [],
};
