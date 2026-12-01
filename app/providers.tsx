'use client';

import { createAppKit } from '@reown/appkit/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useLiveUpdates } from '@/lib/useLive';
import { useState, type ReactNode } from 'react';
import { cookieToInitialState, WagmiProvider, type Config } from 'wagmi';
import { metadata, networks, projectId, solanaAdapter, wagmiAdapter } from '@/lib/appkit';

createAppKit({
  adapters: [wagmiAdapter, solanaAdapter],
  networks,
  projectId,
  metadata,
  themeMode: 'light',
  // Multichain wallets first: one connection covers EVM and Solana.
  featuredWalletIds: [
    'a797aa35c0fadbfc1a53e7f675162ed5226968b44a19ee3d24385c64d1d3c393', // Phantom
    '2bd8c14e035c2d48f184aaa168559e86b0e3433228d3c4075900a221785019b0', // Backpack
    'c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96', // MetaMask
  ],
  themeVariables: { '--w3m-accent': '#2440e6', '--w3m-font-family': 'var(--font-sans)', '--w3m-border-radius-master': '3px' },
  // Wallet connections only.
  features: {
    email: false,
    socials: false,
    emailShowWallets: false,
    onramp: false,
    swaps: false,
    send: false,
    receive: false,
    history: false,
    analytics: false,
    pay: false,
  },
});

export function Providers({ children, cookies }: { children: ReactNode; cookies: string | null }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, refetchOnWindowFocus: false } } }));
  useLiveUpdates(queryClient);
  const initialState = cookieToInitialState(wagmiAdapter.wagmiConfig as Config, cookies);
  return (
    <WagmiProvider config={wagmiAdapter.wagmiConfig as Config} initialState={initialState}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
