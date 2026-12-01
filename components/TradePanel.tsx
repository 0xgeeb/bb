'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAppKit } from '@reown/appkit/react';
import { CHAINS, type ChainKey } from '@/lib/core/chains';
import type { Route } from '@/lib/trade/router';
import { chainName, issuerColor } from '@/lib/display';
import { fmtPct, fmtShares, fmtUsd } from '@/lib/format';
import { useTrade, type TradeStep } from '@/lib/useTrade';
import { Button, Notice } from './ui';

export interface SellableHolding {
  walletId: number;
  tokenId: number;
  symbol: string;
  chain: ChainKey;
  shares: number;
  walletLabel: string;
}

const STEP_TEXT: Partial<Record<TradeStep, string>> = {
  switching: 'Switch network in your wallet…',
  approving: 'Approve spending in your wallet. This is a one-time permission for this token.',
  signing: 'Confirm the trade in your wallet…',
  gas: 'Confirm the small swap for network fees on the destination chain…',
  confirming: 'Sent. Waiting for it to settle…',
};

function txUrl(chain: ChainKey, hash: string) {
  return chain === 'solana' ? `https://solscan.io/tx/${hash}` : `${CHAINS[chain].explorer}/tx/${hash}`;
}

export function TradePanel({ symbol, signedIn, sellable }: { symbol: string; signedIn: boolean; sellable: SellableHolding[] }) {
  const { open } = useAppKit();
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [usd, setUsd] = useState('100');
  const [holdingKey, setHoldingKey] = useState<string>('');
  const [shares, setShares] = useState('');
  const t = useTrade();

  if (!signedIn) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-[3px] bg-surface p-5 ring-1 ring-line">
        <p className="text-sm text-muted">Connect a wallet to buy {symbol} on whichever chain has the best price.</p>
        <Button onClick={() => open({ view: 'Connect' })}>Connect wallet</Button>
      </section>
    );
  }

  const holding = sellable.find((h) => `${h.walletId}:${h.tokenId}` === holdingKey) ?? sellable[0];
  const busy = ['planning', 'switching', 'approving', 'signing', 'gas', 'confirming'].includes(t.step);
  const route = t.plan && t.selected != null ? t.plan.routes[t.selected] : null;

  function quote() {
    if (side === 'buy') {
      const n = Number(usd.replace(/[$,]/g, ''));
      if (!(n >= 1)) return;
      t.makePlan({ side: 'buy', symbol, usd: n });
    } else if (holding) {
      const all = !shares || Number(shares) >= holding.shares;
      t.makePlan({ side: 'sell', tokenId: holding.tokenId, walletId: holding.walletId, shares: all ? 'all' : Number(shares) });
    }
  }

  // ---------------------------------------------------------------- done
  if (t.step === 'done' && route) {
    return (
      <section className="space-y-3 rounded-[3px] bg-surface p-5 ring-1 ring-line" aria-live="polite">
        <h2 className="text-lg font-medium">
          {route.side === 'buy' ? 'Bought' : 'Sold'} about {fmtShares(route.shares)} {symbol}
        </h2>
        <p className="text-sm text-muted">
          {route.side === 'buy' ? `Held as ${route.symbol} on ${chainName(route.chain)}.` : `${fmtUsd(route.usd)} in ${route.to.symbol} on ${chainName(route.to.chain)}.`}{' '}
          {t.txHash && (
            <a className="text-cobalt hover:underline" href={txUrl(route.from.chain, t.txHash)} target="_blank" rel="noreferrer">
              View transaction
            </a>
          )}
        </p>
        {t.gasNote && <Notice tone="info">{t.gasNote}</Notice>}
        <div className="flex gap-3">
          <Button variant="secondary" onClick={t.reset}>
            Done
          </Button>
          <Link href="/" className="self-center text-sm text-cobalt hover:underline">
            Go to portfolio
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-5 rounded-[3px] bg-surface p-5 ring-1 ring-line">
      {/* ---------------------------------------------------------- input */}
      <div className="flex gap-1" role="tablist" aria-label="Trade side">
        {(['buy', 'sell'] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={side === s}
            disabled={busy || (s === 'sell' && !sellable.length)}
            onClick={() => {
              setSide(s);
              t.reset();
            }}
            className={`rounded-[3px] px-3 py-1.5 text-sm font-medium disabled:opacity-40 ${side === s ? 'bg-ink text-white' : 'text-muted hover:text-ink'}`}
          >
            {s === 'buy' ? `Buy ${symbol}` : `Sell ${symbol}`}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          quote();
        }}
        className="flex flex-wrap items-end gap-3"
      >
        {side === 'buy' ? (
          <>
            <label className="space-y-1.5">
              <span className="block text-xs text-muted">Amount in USD</span>
              <span className="flex items-center rounded-[3px] ring-1 ring-line focus-within:ring-cobalt">
                <span className="pl-3 text-muted">$</span>
                <input inputMode="decimal" value={usd} onChange={(e) => setUsd(e.target.value)} disabled={busy} className="w-32 bg-transparent px-2 py-2.5 text-lg outline-none" aria-label="Amount in USD" />
              </span>
            </label>
            <div className="flex gap-1 pb-1">
              {[100, 500, 1000].map((n) => (
                <button key={n} type="button" onClick={() => setUsd(String(n))} disabled={busy} className="rounded-[3px] px-2 py-1 text-xs text-muted ring-1 ring-line hover:text-ink">
                  ${n.toLocaleString()}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <label className="space-y-1.5">
              <span className="block text-xs text-muted">From</span>
              <select value={holding ? `${holding.walletId}:${holding.tokenId}` : ''} onChange={(e) => setHoldingKey(e.target.value)} disabled={busy} className="rounded-[3px] bg-surface px-3 py-2.5 text-sm ring-1 ring-line">
                {sellable.map((h) => (
                  <option key={`${h.walletId}:${h.tokenId}`} value={`${h.walletId}:${h.tokenId}`}>
                    {fmtShares(h.shares)} {h.symbol} on {chainName(h.chain)} ({h.walletLabel})
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="block text-xs text-muted">Shares</span>
              <span className="flex items-center rounded-[3px] ring-1 ring-line focus-within:ring-cobalt">
                <input inputMode="decimal" value={shares} placeholder={holding ? fmtShares(holding.shares) : ''} onChange={(e) => setShares(e.target.value)} disabled={busy} className="w-28 bg-transparent px-3 py-2.5 outline-none" aria-label="Shares to sell" />
                <button type="button" onClick={() => setShares('')} className="px-2 text-xs text-cobalt">
                  All
                </button>
              </span>
            </label>
          </>
        )}
        <Button type="submit" variant={t.plan ? 'secondary' : 'primary'} disabled={busy}>
          {t.step === 'planning' ? 'Finding the best price…' : t.plan ? 'Update quote' : 'Get quote'}
        </Button>
      </form>

      {t.error && <Notice>{t.error}</Notice>}

      {/* ---------------------------------------------------------- review */}
      {t.plan && route && (
        <div className="space-y-4 border-t border-line pt-5">
          <RouteSummary route={route} best={t.selected === t.plan.best} />

          {route.issues.length > 0 && <Notice>{route.issues.join(' ')}</Notice>}
          {route.feasible && route.warnings.length > 0 && <Notice tone="info">{route.warnings.join(' ')}</Notice>}

          {t.plan.routes.length > 1 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted hover:text-ink">Compare {t.plan.routes.length} routes</summary>
              <ul className="mt-2 divide-y divide-line rounded-[3px] ring-1 ring-line">
                {t.plan.routes.map((r, i) => (
                  <li key={r.id + i}>
                    <label className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 ${r.feasible ? '' : 'text-muted'}`}>
                      <input type="radio" name="route" checked={t.selected === i} onChange={() => t.setSelected(i)} disabled={busy} />
                      <span className="size-2 shrink-0 rounded-full" style={{ background: issuerColor(r.issuer) }} aria-hidden />
                      <span className="flex-1">
                        {r.symbol} on {chainName(r.chain)}
                        <span className="block text-xs text-muted">{r.from.symbol ? `Pay with ${r.from.symbol} on ${chainName(r.from.chain)}` : r.issues[0]}</span>
                      </span>
                      <span className="text-right">
                        {r.effectivePrice != null ? fmtUsd(r.effectivePrice) : '—'}
                        <span className="block text-xs text-muted">{fmtPct(r.premium)}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {busy && t.step !== 'planning' ? (
            <p className="text-sm" aria-live="polite">
              {STEP_TEXT[t.step]}{' '}
              {t.txHash && (
                <a className="text-cobalt hover:underline" href={txUrl(route.from.chain, t.txHash)} target="_blank" rel="noreferrer">
                  View transaction
                </a>
              )}
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={t.execute} disabled={!route.feasible}>
                {route.side === 'buy' ? `Buy ${symbol}` : `Sell ${symbol}`}
              </Button>
              {t.plan.funds && (
                <span className="text-xs text-muted">
                  {t.plan.funds.length
                    ? `Available: ${fmtUsd(t.plan.funds.reduce((a, f) => a + f.usd, 0))} in stablecoins across ${new Set(t.plan.funds.map((f) => f.chain)).size} ${new Set(t.plan.funds.map((f) => f.chain)).size === 1 ? 'chain' : 'chains'}`
                    : 'No stablecoins found in your connected wallets.'}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function RouteSummary({ route: r, best }: { route: Route; best: boolean }) {
  const rows: [string, string][] =
    r.side === 'buy'
      ? [
          ['You pay', r.from.symbol ? `${fmtUsd(r.usd + (r.gasTopUp?.usd ?? 0))} ${r.from.symbol} on ${chainName(r.from.chain)}` : fmtUsd(r.usd)],
          ['You get', r.shares ? `≈ ${fmtShares(r.shares)} shares as ${r.symbol} on ${chainName(r.chain)}` : '—'],
        ]
      : [
          ['You sell', `${fmtShares(r.shares)} shares of ${r.symbol} on ${chainName(r.chain)}`],
          ['You get', r.usd ? `≈ ${fmtUsd(r.usd)} ${r.to.symbol}` : '—'],
        ];
  rows.push(
    ['Price per share', r.effectivePrice != null ? `${fmtUsd(r.effectivePrice)} (${fmtPct(r.premium)} vs Nasdaq/NYSE)` : '—'],
    ['Network fees', r.gasUsd ? fmtUsd(r.gasUsd) : '—'],
  );
  if (r.gasTopUp) rows.push(['Gas included', `${fmtUsd(r.gasTopUp.usd)} of it as ${r.gasTopUp.symbol} on ${chainName(r.chain)}, for fees when you sell (a second, smaller confirmation)`]);
  if (r.tool) rows.push(['Route', `${r.issuerName} via ${r.tool}${r.durationSec ? `, about ${Math.max(1, Math.round(r.durationSec))}s` : ''}`]);

  return (
    <div className="space-y-2">
      {best && <span className="inline-block rounded-[3px] bg-cobalt/10 px-1.5 py-0.5 text-xs text-cobalt-dark">Best price</span>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted">Price per share includes fees. Quotes allow up to 0.5% slippage.</p>
    </div>
  );
}
