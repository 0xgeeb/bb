/**
 * Issuer metadata, including the "what you actually own" facts shown on each
 * wrapper's badge. Only facts sourced from issuer docs/announcements go here;
 * unknown fields stay null rather than guessed.
 */

export const ISSUER_KEYS = ['xstocks', 'ondo', 'robinhood', 'bstocks', 'coinbase', 'dinari'] as const;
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
      backing: 'A tracker certificate from Backed Finance, backed by the real share.',
      dividends: 'Reinvested automatically: your share count grows the day after the ex-dividend date.',
      splits: 'Your share count adjusts automatically.',
      redemption: 'Can be redeemed with the issuer for stablecoins.',
      shareholderRights: 'No voting or other shareholder rights.',
      sources: ['https://docs.xstocks.fi/docs/dividends-and-stock-splits'],
    },
  },
  ondo: {
    key: 'ondo',
    name: 'Ondo Global Markets',
    suffix: 'on',
    website: 'https://ondo.finance',
    badge: {
      backing: 'Tracks the stock’s price. The token is not a share.',
      dividends: 'Dividends, after tax withholding, are added to the token’s value.',
      splits: 'Adjusted by the issuer.',
      redemption: 'You can’t exchange the token for the actual share.',
      shareholderRights: 'No voting or other shareholder rights.',
      sources: ['https://docs.ondo.finance/ondo-global-markets/overview'],
    },
  },
  robinhood: {
    key: 'robinhood',
    name: 'Robinhood Stock Tokens',
    suffix: '',
    website: 'https://robinhood.com',
    badge: {
      backing: 'Issued by Robinhood on Robinhood Chain.',
      dividends: 'Reinvested automatically: your share count grows.',
      splits: 'Your share count adjusts automatically.',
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
      backing: 'Backed 1:1 by a US share held at a regulated custodian (BTech Holdings, part of Binance).',
      dividends: 'Reinvested automatically after 30% US tax withholding: your share count grows.',
      splits: 'Your share count adjusts automatically.',
      redemption: 'Convertible 1:1 with the stock on Binance.',
      shareholderRights: null,
      sources: ['https://www.binance.com/en/support/announcement/detail/2c0c92ed15ac42d1b14bb1eac00d22bb'],
    },
  },
  coinbase: {
    key: 'coinbase',
    name: 'Coinbase Tokenized Stocks',
    suffix: 'c',
    website: 'https://www.base.org/stocks',
    badge: {
      backing: 'A certificate from Coinbase Onchain SPV Ltd (Abu Dhabi Global Market), backed by shares held at a regulated custodian.',
      dividends: 'Reinvested after taxes and fees: the shares behind each token grow.',
      splits: 'The shares behind each token adjust automatically.',
      redemption: null,
      shareholderRights: null,
      sources: ['https://docs.base.org/base-chain/asset-issuance/tokenized-stocks-on-base', 'https://docs.base.org/sdks/tokenized-stocks/overview'],
    },
  },
  dinari: {
    key: 'dinari',
    name: 'Dinari dShares',
    suffix: '.d',
    website: 'https://dinari.com',
    badge: {
      backing: 'Backed 1:1 by a share bought through a broker for each token minted.',
      dividends: 'Paid out separately in USD+.',
      splits: 'Trading pauses briefly while balances are adjusted.',
      redemption: null,
      shareholderRights: null,
      sources: ['https://docs.dinari.com/docs/what-is-dshare.md', 'https://docs.dinari.com/docs/dividend-payments.md'],
    },
  },
};
