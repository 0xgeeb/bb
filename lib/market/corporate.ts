import { and, eq } from 'drizzle-orm';
import { fetchJson } from '@/lib/core';
import { tokens, type Db } from '@/lib/db';

export interface CorporateAction {
  date: string;
  kind: 'dividend' | 'split' | 'reverse_split' | 'other';
  /** Multiplier change as a fraction: 0.0005 = holders got 0.05% more shares. */
  change: number;
  /** Split ratio (new/old) for splits. */
  ratio: number | null;
}

const cache = new Map<string, { at: number; actions: CorporateAction[] }>();
const TTL = 6 * 3600_000;

interface MultiplierNode {
  reason: string | null;
  multiplier: number;
  previousMultiplier: number;
  activationDateTime: string;
}

/**
 * Dividends and splits for an underlying, from xStocks' published multiplier
 * history (every dividend is reinvested as a multiplier bump, net of fees and
 * withholding). Returns [] if xStocks doesn't list the stock.
 */
export async function getCorporateActions(db: Db, symbol: string): Promise<CorporateAction[]> {
  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < TTL) return hit.actions;
  const [x] = await db
    .select({ symbol: tokens.symbol })
    .from(tokens)
    .where(and(eq(tokens.underlying, symbol), eq(tokens.issuer, 'xstocks'), eq(tokens.chain, 'solana')));
  let actions: CorporateAction[] = [];
  if (x) {
    const res = await fetchJson<{ nodes: MultiplierNode[] }>(`https://api.xstocks.fi/api/v2/public/assets/${encodeURIComponent(x.symbol)}/multiplier/history?network=Solana`).catch(() => ({ nodes: [] }));
    actions = res.nodes
      .filter((n) => n.previousMultiplier > 0 && n.multiplier !== n.previousMultiplier && n.reason !== 'FeeAccrual')
      .map((n): CorporateAction => {
        const ratio = n.multiplier / n.previousMultiplier;
        const kind: CorporateAction['kind'] = n.reason === 'Dividend' ? 'dividend' : n.reason === 'Split' ? 'split' : n.reason === 'ReverseSplit' ? 'reverse_split' : 'other';
        return { date: n.activationDateTime, kind, change: ratio - 1, ratio: kind === 'split' || kind === 'reverse_split' ? ratio : null };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }
  cache.set(symbol, { at: Date.now(), actions });
  return actions;
}
