/**
 * Issuer metadata, including the "what you actually own" facts shown on each
 * wrapper's badge. Only facts sourced from issuer docs/announcements go here;
 * unknown fields stay null rather than guessed.
 */

export const ISSUER_KEYS = ['xstocks', 'ondo', 'robinhood', 'bstocks', 'dinari'] as const;
export type IssuerKey = (typeof ISSUER_KEYS)[number];

export interface Issuer {
  key: IssuerKey;
  name: string;
  /** Ticker suffix convention, e.g. NVDAx, NVDAon, NVDAB. */
  suffix: string;
  website: string;
  badge: {
    backing: string;
    dividends: string;
    splits: string;
    redemption: string | null;
    shareholderRights: string | null;
    sources: string[];
  };
}

export const ISSUERS: Record<IssuerKey, Issuer> = {
  xstocks: {
    key: 'xstocks',
    name: 'xStocks',
    suffix: 'x',
    website: 'https://xstocks.fi',
    badge: {
      backing: 'Tracker certificate backed by the underlying share (Backed Finance).',
      dividends: 'Reinvested via an on-chain multiplier, activated 00:30 UTC the day after ex-date.',
      splits: 'Multiplier adjusted proportionally; EVM balances rebase, Solana uses a scaled-UI multiplier.',
      redemption: 'Issuance and redemption via the issuer against stablecoins.',
      shareholderRights: 'No direct shareholder or voting rights.',
      sources: ['https://docs.xstocks.fi/docs/dividends-and-stock-splits'],
    },
  },
  ondo: {
    key: 'ondo',
    name: 'Ondo Global Markets',
    suffix: 'on',
    website: 'https://ondo.finance',
    badge: {
      backing: 'Economic exposure to the underlying; tokens are not shares.',
      dividends: 'Total-return token: dividends (net of withholding) accrue into the token.',
      splits: 'Scaled-UI multiplier on Solana; handled by issuer on EVM.',
      redemption: 'Holders have no right to receive the underlying asset.',
      shareholderRights: 'No shareholder or voting rights.',
      sources: ['https://docs.ondo.finance/ondo-global-markets/overview'],
    },
  },
  robinhood: {
    key: 'robinhood',
    name: 'Robinhood Stock Tokens',
    suffix: '',
    website: 'https://robinhood.com',
    badge: {
      backing: 'Stock Token issued on Robinhood Chain.',
      dividends: 'Reinvested via uiMultiplier (balanceOfUI reflects shares).',
      splits: 'uiMultiplier adjusted; raw balanceOf unchanged.',
      redemption: null,
      shareholderRights: null,
      sources: ['https://www.quicknode.com/guides/robinhood/read-stock-tokens-data-onchain'],
    },
  },
  bstocks: {
    key: 'bstocks',
    name: 'Binance bStocks',
    suffix: 'B',
    website: 'https://www.binance.com',
    badge: {
      backing: '1:1 backed by a US share held at a regulated custodian (BTech Holdings, a Binance affiliate).',
      dividends: 'Reinvested via the on-chain Multiplier (BEP-677 Scaled UI Amount), net of 30% US withholding.',
      splits: 'Processed via the Multiplier.',
      redemption: 'Convertible 1:1 with the underlying stock on Binance.',
      shareholderRights: null,
      sources: ['https://www.binance.com/en/support/announcement/detail/2c0c92ed15ac42d1b14bb1eac00d22bb'],
    },
  },
  dinari: {
    key: 'dinari',
    name: 'Dinari dShares',
    suffix: '.d',
    website: 'https://dinari.com',
    badge: {
      backing: '1:1 backed by a security; mint/burn only when the matching brokerage order completes.',
      dividends: 'Cash dividends paid in USD+ (wrapped dShares receive more dShares).',
      splits: 'Token paused, then balance-per-share rebased once.',
      redemption: null,
      shareholderRights: null,
      sources: ['https://docs.dinari.com/docs/what-is-dshare.md', 'https://docs.dinari.com/docs/dividend-payments.md'],
    },
  },
};
