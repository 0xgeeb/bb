'use client';

import Link from 'next/link';
import { useAppKit } from '@reown/appkit/react';
import { useWalletAuth } from '@/lib/useWalletAuth';
import { Button, Notice } from '@/components/ui';
import { PortfolioView } from '@/components/PortfolioView';
import { TopStocks } from '@/components/TopStocks';

const ISSUERS = ['xStocks', 'Ondo Global Markets', 'Robinhood Stock Tokens', 'Coinbase Tokenized Stocks', 'Binance bStocks'];

/** Portfolio for signed-in visitors, landing page otherwise. `signedIn` comes from the session cookie, so the right page renders before /api/me answers. */
export function Home({ signedIn }: { signedIn: boolean }) {
  const { profile, connected, prove, pending, error, clearError } = useWalletAuth();
  const { open } = useAppKit();

  if (profile || (profile === undefined && signedIn)) return <PortfolioView walletCount={profile?.wallets.length ?? null} />;

  return (
    <section className="space-y-10">
      <div className="space-y-5">
        <h1 className="max-w-xl font-serif text-5xl leading-[1.05] tracking-tight sm:text-6xl">One NVIDIA position, however many chains it lives on.</h1>
        <p className="max-w-prose text-lg text-muted">
          Tokenized stocks come in a dozen wrappers. bb finds every version you hold, values it per share against the Nasdaq or NYSE price, and shows it as one holding.
        </p>
      </div>

      {error && <Notice onDismiss={clearError}>{error}</Notice>}

      <div className="flex flex-wrap items-center gap-4">
        {connected.length ? (
          connected.map((c) => (
            <Button key={c.kind} onClick={() => prove(c.kind)} disabled={!!pending}>
              {pending === c.kind ? 'Check your wallet…' : `Sign in with ${c.kind === 'evm' ? 'EVM' : 'Solana'} wallet`}
            </Button>
          ))
        ) : (
          <Button onClick={() => open({ view: 'Connect' })}>Connect wallet</Button>
        )}
        <span className="text-sm text-muted">Signing in costs nothing and sends no transaction.</span>
      </div>

      <p className="text-sm text-muted">
        Reads tokens from {ISSUERS.slice(0, -1).join(', ')} and {ISSUERS[ISSUERS.length - 1]}.{' '}
        <Link href="/issuers" className="text-cobalt hover:underline">
          Compare the issuers
        </Link>
      </p>

      <TopStocks />
    </section>
  );
}
