'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAppKit } from '@reown/appkit/react';
import { useWalletAuth } from '@/lib/useWalletAuth';
import { Button } from './ui';
import { StockSearch } from './StockSearch';
import { AlertsBell } from './AlertsBell';
import { ProfileConflictDialog } from './ProfileConflictDialog';

export function Header() {
  const pathname = usePathname();
  const { profile, connected, prove, pending, signOut } = useWalletAuth();
  const { open } = useAppKit();
  const signedIn = !!profile;

  const nav = [
    { href: '/', label: 'Portfolio' },
    { href: '/activity', label: 'Activity' },
    { href: '/wallets', label: 'Wallets' },
    { href: '/leaderboard', label: 'Leaderboard' },
    { href: '/issuers', label: 'Issuers' },
  ];

  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-5">
        <div className="flex items-center gap-5 sm:gap-8">
          <Link href="/" className="font-serif text-3xl leading-none tracking-tight" aria-label="bb home">
            bb
          </Link>
          {signedIn && (
            <nav className="flex gap-3 text-sm sm:gap-5">
              {nav.map((n) => (
                <Link key={n.href} href={n.href} aria-current={pathname === n.href ? 'page' : undefined} className={pathname === n.href || (n.href !== '/' && pathname.startsWith(n.href + '/')) ? 'text-ink' : 'text-muted hover:text-ink'}>
                  {n.label}
                </Link>
              ))}
            </nav>
          )}
        </div>

        <div className="hidden flex-1 justify-center md:flex">
          <StockSearch />
        </div>

        <div className="flex items-center gap-3">
          {signedIn ? (
            <>
              <AlertsBell />
              <button onClick={() => open({ view: 'Account' })} className="hidden text-sm text-muted hover:text-ink sm:inline">
                {profile.wallets.length} {profile.wallets.length === 1 ? 'wallet' : 'wallets'}
              </button>
              <Button variant="secondary" onClick={signOut}>
                Sign out
              </Button>
            </>
          ) : connected.length ? (
            <Button onClick={() => prove(connected[0]!.kind)} disabled={!!pending}>
              {pending ? 'Check your wallet…' : 'Sign in'}
            </Button>
          ) : (
            <Button onClick={() => open({ view: 'Connect' })}>Connect wallet</Button>
          )}
        </div>
      </div>
      <div className="border-t border-line px-5 py-2 md:hidden">
        <StockSearch />
      </div>
      <ProfileConflictDialog />
    </header>
  );
}
