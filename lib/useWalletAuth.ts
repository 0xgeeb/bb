'use client';

import bs58 from 'bs58';
import { useState } from 'react';
import { useSignMessage } from 'wagmi';
import { useAppKitAccount, useAppKitProvider } from '@reown/appkit/react';
import type { Provider as SolanaProvider } from '@reown/appkit-adapter-solana/react';
import { api, type Profile, type WalletKind } from './api';
import { forgetProfile, rememberProfile, useProfile, useRefreshProfile } from './useProfile';
import { setProfileConflict, type ProfileConflict } from './profileConflict';

export interface ConnectedAccount {
  kind: WalletKind;
  address: string;
  /** Already on the signed-in profile as a verified wallet. */
  linked: boolean;
}

/**
 * Wallet-signature auth. `prove(kind)` signs a server challenge with the
 * connected wallet: it signs in when signed out, or links the wallet to the
 * current profile when signed in.
 */
export function useWalletAuth() {
  const evm = useAppKitAccount({ namespace: 'eip155' });
  const sol = useAppKitAccount({ namespace: 'solana' });
  const { walletProvider: solProvider } = useAppKitProvider<SolanaProvider>('solana');
  const { signMessageAsync } = useSignMessage();
  const { data: profile } = useProfile();
  const refresh = useRefreshProfile();
  const [pending, setPending] = useState<WalletKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isLinked = (kind: WalletKind, address: string) =>
    !!profile?.wallets.some((w) => w.verified && w.kind === kind && w.address.toLowerCase() === address.toLowerCase());

  const connected: ConnectedAccount[] = [];
  if (evm.isConnected && evm.address) connected.push({ kind: 'evm', address: evm.address, linked: isLinked('evm', evm.address) });
  if (sol.isConnected && sol.address) connected.push({ kind: 'solana', address: sol.address, linked: isLinked('solana', sol.address) });

  async function prove(kind: WalletKind): Promise<Profile | null> {
    const acct = connected.find((c) => c.kind === kind);
    if (!acct) return null;
    setPending(kind);
    setError(null);
    try {
      const { nonce, message } = await api<{ nonce: string; message: string }>('/api/auth/challenge', { body: { kind, address: acct.address } });
      let signature: string;
      if (kind === 'evm') {
        signature = await signMessageAsync({ message, account: acct.address as `0x${string}` });
      } else {
        if (!solProvider) throw new Error('Solana wallet not ready');
        signature = bs58.encode(await solProvider.signMessage(new TextEncoder().encode(message)));
      }
      const res = await api<{ profile: Profile; resume?: string; conflict?: ProfileConflict }>('/api/auth/verify', { body: { nonce, signature } });
      rememberProfile(res.resume);
      // The wallet is on another profile too: ask which one to keep (ProfileConflictDialog).
      if (res.conflict) setProfileConflict(res.conflict);
      await refresh();
      return res.profile;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/reject|denied|cancel/i.test(msg) ? 'Signature request was cancelled.' : msg);
      return null;
    } finally {
      setPending(null);
    }
  }

  async function signOut() {
    forgetProfile();
    await api('/api/auth/logout', { method: 'POST' });
    await refresh();
  }

  return { profile, connected, prove, signOut, pending, error, clearError: () => setError(null) };
}
