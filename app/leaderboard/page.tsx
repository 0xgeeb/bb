import type { Metadata } from 'next';
import Link from 'next/link';
import { shortAddress } from '@/lib/api';
import { fmtPct, fmtUsd } from '@/lib/format';
import { leaderboard, type LeaderboardEntry } from '@/lib/portfolio/leaderboard';
import { db } from '@/lib/server/db';
import { currentProfileId } from '@/lib/server/session';

export const metadata: Metadata = { title: 'Leaderboard · bb' };

const SHOWN = 100;

export default async function LeaderboardPage() {
  const [entries, me] = await Promise.all([leaderboard(db()), currentProfileId()]);
  const shown = entries.slice(0, SHOWN);
  const mine = me ? entries.find((e) => e.profileId === me) : undefined;

  return (
    <div className="space-y-10">
      <header className="space-y-3">
        <h1 className="font-serif text-5xl tracking-tight">Leaderboard</h1>
        <p className="max-w-prose text-lg text-muted">
          Profiles ranked by the value of the tokenized stocks they hold, across every issuer and chain. Only wallets the owner signed for count; watched addresses never do.
        </p>
      </header>

      {mine && (
        <p className="text-sm text-muted">
          You’re <span className="text-ink">#{mine.rank}</span> of {entries.length.toLocaleString('en-US')} with {fmtUsd(mine.value)}.
        </p>
      )}

      {shown.length === 0 ? (
        <section className="space-y-3 border-t border-line pt-8">
          <h2 className="text-xl font-medium">No one on the board yet</h2>
          <p className="max-w-prose text-muted">Sign in with a wallet that holds tokenized stocks to take the first spot.</p>
        </section>
      ) : (
        <section>
          <div className="grid grid-cols-[2.5rem_1fr_auto] gap-4 border-b border-line pb-2 text-xs text-muted">
            <span>Rank</span>
            <span>Profile</span>
            <span>Value</span>
          </div>
          <ol className="divide-y divide-line">
            {shown.map((e) => (
              <Row key={e.rank} e={e} you={e.profileId === me} />
            ))}
          </ol>
          {mine && mine.rank > SHOWN && (
            <ol className="mt-2 border-t-2 border-line">
              <Row e={mine} you />
            </ol>
          )}
        </section>
      )}

      <p className="text-xs text-muted">
        Values use on-chain prices where a token trades, otherwise the Nasdaq/NYSE price, from each wallet’s last balance read. Updated every minute.{' '}
        {!me && (
          <Link href="/" className="text-cobalt hover:underline">
            Sign in to join.
          </Link>
        )}
      </p>
    </div>
  );
}

function Row({ e, you }: { e: LeaderboardEntry; you: boolean }) {
  const [first, ...rest] = e.wallets;
  const up = (e.dayChangePct ?? 0) >= 0;
  return (
    <li className={`grid grid-cols-[2.5rem_1fr_auto] items-center gap-4 py-4 ${you ? '-mx-3 rounded-[3px] bg-surface px-3 ring-1 ring-line' : ''}`}>
      <span className={`font-serif text-2xl ${e.rank <= 3 ? 'text-ink' : 'text-muted'}`}>{e.rank}</span>
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="truncate font-mono text-sm" title={first?.address}>
            {first ? shortAddress(first.address) : '—'}
          </span>
          {rest.length > 0 && <span className="shrink-0 text-xs text-muted">+{rest.length} {rest.length === 1 ? 'wallet' : 'wallets'}</span>}
          {you && <span className="shrink-0 text-xs font-medium text-cobalt">You</span>}
        </div>
        <div className="truncate text-sm text-muted">
          {e.top.map((t, i) => (
            <span key={t.symbol}>
              {i > 0 && ', '}
              <Link href={`/stock/${t.symbol}`} className="hover:text-ink">
                {t.symbol}
              </Link>
            </span>
          ))}
          {e.stocks > e.top.length && ` +${e.stocks - e.top.length} more`}
        </div>
      </div>
      <div className="text-right">
        <div className="text-lg">{fmtUsd(e.value)}</div>
        <div className={`text-sm ${e.dayChangePct == null ? 'text-muted' : up ? 'text-gain' : 'text-loss'}`}>{fmtPct(e.dayChangePct)}</div>
      </div>
    </li>
  );
}
