'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, shortAddress, type Profile } from '@/lib/api';
import { setProfileConflict, useProfileConflict } from '@/lib/profileConflict';
import { rememberProfile } from '@/lib/useProfile';
import { Button, Notice } from './ui';

/** Shown when a wallet just signed for already belongs to another profile: pick the right one, the other merges into it. */
export function ProfileConflictDialog() {
  const conflict = useProfileConflict();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!conflict) return null;

  async function keep(which: 'current' | 'other') {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ profile: Profile; resume?: string }>('/api/auth/merge', { body: { ticket: conflict!.ticket, keep: which } });
      rememberProfile(r.resume);
      setProfileConflict(null);
      await qc.invalidateQueries();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-5" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
      <div className="w-full max-w-xl space-y-5 rounded-[3px] bg-surface p-6 shadow-xl ring-1 ring-line">
        <div className="space-y-1">
          <h2 id="conflict-title" className="text-lg font-medium">
            This wallet is on two profiles
          </h2>
          <p className="text-sm text-muted">Pick the profile that’s yours to keep. The other one’s wallets, trades and alerts move into it, and it goes away.</p>
        </div>
        {error && <Notice>{error}</Notice>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice title="Signed in now" profile={conflict.current} onPick={() => keep('current')} busy={busy} />
          <Choice title="Other profile with this wallet" profile={conflict.other} onPick={() => keep('other')} busy={busy} />
        </div>
        <div className="flex justify-end">
          <Button variant="quiet" onClick={() => setProfileConflict(null)} disabled={busy}>
            Decide later
          </Button>
        </div>
      </div>
    </div>
  );
}

function Choice({ title, profile, onPick, busy }: { title: string; profile: Profile; onPick: () => void; busy: boolean }) {
  return (
    <div className="flex flex-col justify-between gap-4 rounded-[3px] p-4 ring-1 ring-line">
      <div className="space-y-2">
        <div className="text-xs text-muted">{title}</div>
        <ul className="space-y-1 text-sm">
          {profile.wallets.map((w) => (
            <li key={w.id} className="flex justify-between gap-3">
              <span className="truncate" title={w.address}>
                {w.label ?? shortAddress(w.address)}
              </span>
              <span className="shrink-0 text-xs text-muted">{w.verified ? (w.kind === 'evm' ? 'EVM' : 'Solana') : 'Watched'}</span>
            </li>
          ))}
        </ul>
      </div>
      <Button onClick={onPick} disabled={busy}>
        Keep this one
      </Button>
    </div>
  );
}
