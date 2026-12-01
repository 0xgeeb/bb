'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppKit } from '@reown/appkit/react';
import { api, detectKind, explorerUrl, shortAddress, type Wallet, type WalletKind } from '@/lib/api';
import { useRefreshProfile } from '@/lib/useProfile';
import { useWalletAuth } from '@/lib/useWalletAuth';
import { Button, ChainTag, Notice, SkeletonRows } from '@/components/ui';
import { useAdvanced } from '@/lib/useAdvanced';

export default function WalletsPage() {
  const router = useRouter();
  const { profile, connected, prove, pending, error, clearError } = useWalletAuth();
  const refresh = useRefreshProfile();
  const { open } = useAppKit();
  const [actionError, setActionError] = useState<string | null>(null);

  if (profile === null) {
    router.replace('/');
    return null;
  }
  if (!profile) {
    return (
      <div className="space-y-12" aria-busy="true">
        <header className="space-y-3">
          <h1 className="font-serif text-5xl tracking-tight">Wallets</h1>
          <p className="max-w-prose text-muted">Every wallet here counts toward your portfolio. Connected wallets can sign in; watched addresses are read-only.</p>
        </header>
        <SkeletonRows rows={2} className="h-14" />
      </div>
    );
  }

  const verified = profile.wallets.filter((w) => w.verified);
  const watched = profile.wallets.filter((w) => !w.verified);
  const unlinked = connected.filter((c) => !c.linked);

  async function run(fn: () => Promise<unknown>) {
    setActionError(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <h1 className="font-serif text-5xl tracking-tight">Wallets</h1>
        <p className="max-w-prose text-muted">Every wallet here counts toward your portfolio. Connected wallets can sign in; watched addresses are read-only.</p>
      </header>

      {(error || actionError) && (
        <Notice
          onDismiss={() => {
            clearError();
            setActionError(null);
          }}
        >
          {error ?? actionError}
        </Notice>
      )}

      {unlinked.length > 0 && (
        <section className="space-y-3 rounded-[3px] bg-cobalt/6 p-5">
          <h2 className="font-medium">Add the wallet you just connected</h2>
          <p className="text-sm text-muted">Sign a message to prove you own it. No transaction is sent.</p>
          <ul className="space-y-2">
            {unlinked.map((c) => (
              <li key={c.kind} className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-3">
                  <ChainTag kind={c.kind} />
                  <span className="font-medium">{shortAddress(c.address)}</span>
                </span>
                <Button onClick={() => prove(c.kind)} disabled={!!pending}>
                  {pending === c.kind ? 'Check your wallet…' : 'Add wallet'}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-xl font-medium">Connected</h2>
          <Button variant="secondary" onClick={() => open({ view: 'Connect' })}>
            Connect another wallet
          </Button>
        </div>
        <WalletList wallets={verified} canRemove={verified.length > 1} onRename={(w, l) => run(() => api(`/api/wallets/${w.id}`, { method: 'PATCH', body: { label: l } }))} onRemove={(w) => run(() => api(`/api/wallets/${w.id}`, { method: 'DELETE' }))} />
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-medium">Watched</h2>
        <WatchForm onAdd={(kind, address, label) => run(() => api('/api/wallets', { body: { kind, address, label } }))} />
        {watched.length > 0 && (
          <WalletList wallets={watched} canRemove onRename={(w, l) => run(() => api(`/api/wallets/${w.id}`, { method: 'PATCH', body: { label: l } }))} onRemove={(w) => run(() => api(`/api/wallets/${w.id}`, { method: 'DELETE' }))} />
        )}
      </section>
      <AdvancedToggle />
    </div>
  );
}

function AdvancedToggle() {
  const [on, setOn] = useAdvanced();
  return (
    <section className="space-y-2 border-t border-line pt-8">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="mt-1 size-4 accent-cobalt" />
        <span>
          <span className="font-medium">Show contract details</span>
          <span className="block text-sm text-muted">Adds token contract addresses to your portfolio and stock pages, for checking them on an explorer.</span>
        </span>
      </label>
    </section>
  );
}

function WalletList({ wallets, canRemove, onRename, onRemove }: { wallets: Wallet[]; canRemove: boolean; onRename: (w: Wallet, label: string | null) => void; onRemove: (w: Wallet) => void }) {
  return (
    <ul className="divide-y divide-line rounded-[3px] bg-surface ring-1 ring-line">
      {wallets.map((w) => (
        <WalletRow key={w.id} wallet={w} canRemove={canRemove} onRename={onRename} onRemove={onRemove} />
      ))}
    </ul>
  );
}

function WalletRow({ wallet: w, canRemove, onRename, onRemove }: { wallet: Wallet; canRemove: boolean; onRename: (w: Wallet, label: string | null) => void; onRemove: (w: Wallet) => void }) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(w.label ?? '');
  const [copied, setCopied] = useState(false);

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <ChainTag kind={w.kind} />
        <div className="min-w-0">
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onRename(w, label);
                setEditing(false);
              }}
              className="flex items-center gap-2"
            >
              <input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="Name this wallet" aria-label="Wallet name" className="w-44 rounded-[3px] px-2 py-1 text-sm ring-1 ring-line" />
              <Button type="submit" variant="quiet">
                Save
              </Button>
            </form>
          ) : (
            <button onClick={() => setEditing(true)} className="text-left font-medium hover:text-cobalt" title="Rename">
              {w.label || shortAddress(w.address)}
            </button>
          )}
          {w.label && !editing && <div className="text-xs text-muted">{shortAddress(w.address)}</div>}
        </div>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <button
          className="text-muted hover:text-ink"
          onClick={() => {
            navigator.clipboard.writeText(w.address);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
        <a className="text-muted hover:text-ink" href={explorerUrl(w.kind, w.address)} target="_blank" rel="noreferrer">
          Explorer
        </a>
        {canRemove && (
          <Button variant="danger" onClick={() => confirm(`Remove ${w.label || shortAddress(w.address)}?`) && onRemove(w)}>
            Remove
          </Button>
        )}
      </div>
    </li>
  );
}

function WatchForm({ onAdd }: { onAdd: (kind: WalletKind, address: string, label: string) => Promise<void> }) {
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const kind = detectKind(address);
  const invalid = address.trim().length > 0 && !kind;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!kind) return;
        await onAdd(kind, address.trim(), label);
        setAddress('');
        setLabel('');
      }}
      className="flex flex-wrap items-start gap-3"
    >
      <div className="min-w-64 flex-1">
        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Paste an EVM or Solana address"
          aria-label="Address to watch"
          aria-invalid={invalid}
          className="w-full rounded-[3px] bg-surface px-3 py-2.5 text-sm ring-1 ring-line placeholder:text-muted/70 aria-invalid:ring-loss"
        />
        <p className="mt-1.5 text-xs text-muted">{invalid ? 'That doesn’t look like an EVM (0x…) or Solana address.' : kind ? `Detected ${kind === 'evm' ? 'EVM' : 'Solana'} address` : 'Watched addresses are read-only.'}</p>
      </div>
      <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} placeholder="Name (optional)" aria-label="Name" className="w-44 rounded-[3px] bg-surface px-3 py-2.5 text-sm ring-1 ring-line placeholder:text-muted/70" />
      <Button type="submit" variant="secondary" disabled={!kind}>
        Watch address
      </Button>
    </form>
  );
}
