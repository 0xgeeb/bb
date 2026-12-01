import { ISSUERS, type IssuerKey } from './issuers.ts';
import type { ShareModel } from './shares.ts';
import type { TrustLevel } from './types.ts';

export type CaveatKey = 'unit' | 'ratio_pending' | 'pinned';

export interface Caveat {
  key: CaveatKey;
  /** A few words, shown next to the token. */
  label: string;
  /** One sentence, shown in a tooltip and in the notes under a list. */
  text: string;
}

/** What to keep in mind about how a token's shares, price or identity are known. Shown wherever the token is listed. */
export function tokenCaveats(t: { issuer: string; shareModel: ShareModel | string; trust: TrustLevel | string; multiplier?: number | null }): Caveat[] {
  const issuer = ISSUERS[t.issuer as IssuerKey]?.name ?? t.issuer;
  const out: Caveat[] = [];
  if (t.shareModel === 'unit') {
    out.push({
      key: 'unit',
      label: 'Counted 1:1',
      text: `${issuer} doesn’t publish a share ratio on-chain for this token, so bb counts 1 token as 1 share. If dividends have changed the ratio, the share count and premium are slightly off.`,
    });
  } else if ((t.shareModel === 'ui_multiplier' || t.shareModel === 'scaled_ui') && !(t.multiplier && t.multiplier > 0)) {
    out.push({
      key: 'ratio_pending',
      label: 'Ratio not read yet',
      text: 'This token’s share ratio hasn’t been read from the chain yet, so it’s counted as 1 token = 1 share until it is.',
    });
  }
  if (t.trust === 'observed') {
    out.push({
      key: 'pinned',
      label: 'Pinned token',
      text: `${issuer} hasn’t published this token’s address. bb matched it to a well-traded ${issuer} token on the same chain that bb pinned itself.`,
    });
  }
  return out;
}

/** The distinct caveats across a list, for a notes block under it. */
export function uniqueCaveats(lists: Caveat[][]): Caveat[] {
  const seen = new Map<string, Caveat>();
  for (const c of lists.flat()) if (!seen.has(c.text)) seen.set(c.text, c);
  return [...seen.values()];
}
