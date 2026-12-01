import type { ButtonHTMLAttributes } from 'react';
import type { WalletKind } from '@/lib/api';
import { uniqueCaveats, type Caveat } from '@/lib/core/caveats';

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';

const variants: Record<Variant, string> = {
  primary: 'bg-cobalt text-white hover:bg-cobalt-dark disabled:bg-cobalt/50',
  secondary: 'bg-surface text-ink ring-1 ring-line hover:ring-ink/30 disabled:text-muted',
  quiet: 'text-muted hover:text-ink disabled:opacity-50',
  danger: 'text-loss hover:underline disabled:opacity-50',
};

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const pad = variant === 'quiet' || variant === 'danger' ? 'px-1 py-1' : 'px-4 py-2.5';
  return <button className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[3px] text-sm font-medium transition-colors ${pad} ${variants[variant]} ${className}`} {...props} />;
}

export function ChainTag({ kind }: { kind: WalletKind }) {
  return (
    <span className="inline-flex h-6 min-w-16 items-center justify-center rounded-[3px] bg-paper px-2 text-xs text-muted ring-1 ring-line">
      {kind === 'evm' ? 'EVM' : 'Solana'}
    </span>
  );
}

export function Notice({ tone = 'error', children, onDismiss }: { tone?: 'error' | 'info'; children: React.ReactNode; onDismiss?: () => void }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start justify-between gap-4 rounded-[3px] px-4 py-3 text-sm ${tone === 'error' ? 'bg-loss/8 text-loss' : 'bg-cobalt/8 text-cobalt-dark'}`}>
      <span>{children}</span>
      {onDismiss && (
        <button onClick={onDismiss} className="shrink-0 text-current/70 hover:text-current" aria-label="Dismiss">
          ✕
        </button>
      )}
    </div>
  );
}

/** Placeholder block for content that is still loading. Size it with className (height and width). */
export function Skeleton({ className = '' }: { className?: string }) {
  return <span aria-hidden className={`block animate-pulse rounded-[3px] bg-line/40 ${className}`} />;
}

/** Placeholder rows for a list that is still loading. */
export function SkeletonRows({ rows = 3, className = 'h-12' }: { rows?: number; className?: string }) {
  return (
    <div className="space-y-2" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={`w-full ${className}`} />
      ))}
    </div>
  );
}

/** Short labels for a token's caveats, inline after its issuer name. The full sentence is in the tooltip and in CaveatNotes. */
export function CaveatTags({ caveats }: { caveats: Caveat[] }) {
  if (!caveats.length) return null;
  return (
    <>
      {caveats.map((c) => (
        <span key={c.key} title={c.text} className="ml-1.5 cursor-help whitespace-nowrap text-caution underline decoration-dotted underline-offset-2">
          {c.label}
        </span>
      ))}
    </>
  );
}

/** The full sentence for each distinct caveat in a list, under it. */
export function CaveatNotes({ caveats }: { caveats: Caveat[][] }) {
  const notes = uniqueCaveats(caveats);
  if (!notes.length) return null;
  return (
    <ul className="space-y-1 text-xs text-muted">
      {notes.map((c) => (
        <li key={c.text}>
          <span className="text-caution">{c.label}:</span> {c.text}
        </li>
      ))}
    </ul>
  );
}
