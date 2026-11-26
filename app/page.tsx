'use client';

import Link from 'next/link';
import { useAppKit } from '@reown/appkit/react';
import { useWalletAuth } from '@/lib/useWalletAuth';
import { Button, Notice } from '@/components/ui';

const ISSUERS = ['xStocks', 'Ondo Global Markets', 'Robinhood Stock Tokens', 'Binance bStocks'];

export default function Home() {
  const { profile, connected, prove, pending, error, clearError } = useWalletAuth();
  const { open } = useAppKit();

  if (profile) {
    const watched = profile.wallets.filter((w) => !w.verified).length;
    return (
      <section className="space-y-6">
        <h1 className="font-serif text-5xl tracking-tight">Portfolio</h1>
        <p className="max-w-prose text-muted">
          Tracking {profile.wallets.length - watched} connected {profile.wallets.length - watched === 1 ? 'wallet' : 'wallets'}
          {watched ? ` and ${watched} watched ${watched === 1 ? 'address' : 'addresses'}` : ''}. Positions from every chain will be combined here by stock.
        </p>
        <Link href="/wallets" className="inline-block text-sm text-cobalt hover:underline">
          Manage wallets
        </Link>
      </section>
    );
  }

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

      <div className="border-t border-line pt-6">
        <p className="mb-3 text-sm text-muted">Reads tokens from</p>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {ISSUERS.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
