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
  /**
   * The standardized facts shown on the issuers page and in tstocks_info/. Same fields for every issuer;
   * "Unknown" when bb's sources don't say.
   */
  profile: {
    /** Legal entity or company behind the tokens. */
    entity: string;
    tokenType: string;
    tickerFormat: string;
    /** Token standard and how share counts are stored. */
    standard: string;
    /** How a balance turns into shares. */
    structure: string;
    /** Where the authoritative list of addresses comes from. */
    officialList: string;
    /** How bb decides a token is genuine. */
    verification: string;
    centralizedVenues: string;
    gaps: string;
  };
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
    profile: {
      entity: 'Backed Finance',
      tokenType: 'Tracker certificate tokens',
      tickerFormat: '<TICKER>x, e.g. NVDAx, SPYx',
      standard: 'EVM: ERC-20, rebasing. Solana: Token-2022 with the Scaled UI Amount extension.',
      structure: 'EVM: the balance already includes dividends and splits (1 token = 1 share). Solana: shares = token amount × the mint’s multiplier.',
      officialList: 'api.xstocks.fi lists every token on every chain.',
      verification: 'Listed by the issuer: every address comes from its own list. Each stock uses the same address on every EVM chain; all Solana mints share mint authority 7pt9tkctJPK7PPNQJ77GKg8ZffSF6QxoMiCFYHxrtaCj.',
      centralizedVenues: 'Not tracked by bb.',
      gaps: 'Most EVM deployments have no DEX pool; on-chain trading is almost all on Solana.',
    },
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
    profile: {
      entity: 'Ondo Finance (Ondo Global Markets)',
      tokenType: 'Price-tracking tokens',
      tickerFormat: '<TICKER>on, e.g. NVDAon',
      standard: 'EVM: ERC-20 behind a beacon proxy, no share ratio on-chain. Solana: Token-2022 with the Scaled UI Amount extension.',
      structure: 'Total-return tracker: dividends raise the shares-per-token ratio in steps, so a token can be worth more than one share. bb counts EVM tokens 1:1 (the ratio isn’t on-chain); on Solana the mint multiplier gives it.',
      officialList: 'Ondo’s GM API (api.gm.ondo.finance) has every address and the shares multiplier, but needs an API key.',
      verification: 'Ethereum and BNB Chain: found on DexScreener and accepted only if the proxy beacon matches AAPLon from Ondo’s docs. Robinhood Chain and Solana: matched to a token bb pinned (Solana mint authority 9foMHsSDq7nMg4WPusSz9eY7tyxyukqborA8GyU5cUxD).',
      centralizedVenues: 'Not tracked by bb.',
      gaps: 'Incomplete: bb finds Ondo tokens one ticker at a time. An Ondo API key would give the full list and the share ratio.',
    },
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
    profile: {
      entity: 'Robinhood',
      tokenType: 'Stock tokens',
      tickerFormat: 'Plain ticker, e.g. NVDA',
      standard: 'ERC-20 with uiMultiplier() on Robinhood Chain.',
      structure: 'shares = balance × uiMultiplier().',
      officialList: 'None published. 10 addresses come from a QuickNode guide; the rest are found on DexScreener.',
      verification: 'Matched against the NVDA token from the QuickNode guide (same contract fingerprint). Shown as pinned until Robinhood publishes addresses.',
      centralizedVenues: 'Robinhood app (not tracked by bb).',
      gaps: 'Robinhood Chain only. Tokens without a DEX pool are missed.',
    },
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
    profile: {
      entity: 'BTech Holdings (part of Binance)',
      tokenType: '1:1 share-backed tokens',
      tickerFormat: '<TICKER>B, e.g. NVDAB',
      standard: 'BEP-20 / BEP-677 with uiMultiplier() on BNB Chain.',
      structure: 'shares = balance × uiMultiplier().',
      officialList: 'Binance announcements name some addresses; the rest are found on DexScreener.',
      verification: 'Accepted when the contract fingerprint matches IBITB from Binance’s announcement.',
      centralizedVenues: 'Binance (convertible 1:1 with the stock).',
      gaps: 'Tokens without a DEX pool are missed.',
    },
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
    profile: {
      entity: 'Coinbase Onchain SPV Ltd (Abu Dhabi Global Market)',
      tokenType: 'Share-backed certificate tokens',
      tickerFormat: '<TICKER>c, e.g. NVDAc',
      standard: 'ERC-20 with uiMultiplier() on Base.',
      structure: 'shares = balance × uiMultiplier().',
      officialList: 'api.coinbase.com/v1/tokenized-stocks lists every token.',
      verification: 'Listed by the issuer: every address comes from Coinbase’s list.',
      centralizedVenues: 'Coinbase (not tracked by bb).',
      gaps: 'Base only.',
    },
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
    profile: {
      entity: 'Dinari',
      tokenType: '1:1 share-backed tokens (dShares)',
      tickerFormat: '<TICKER>.d',
      standard: 'Not tracked by bb yet.',
      structure: '1 token = 1 share.',
      officialList: 'None public; Dinari’s API needs an enterprise key.',
      verification: 'None yet.',
      centralizedVenues: 'Not tracked by bb.',
      gaps: 'Not in bb’s registry.',
    },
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
