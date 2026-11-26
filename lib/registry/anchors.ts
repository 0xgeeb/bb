import type { ChainKey, IssuerKey, ShareModel, TrustLevel } from '@/lib/core';

/**
 * Trust anchors: one known-genuine token per (issuer, chain). At sync time we
 * read the anchor's fingerprint (EVM proxy beacon/implementation, or Solana
 * mint authority) and only accept discovered tokens that share it. This stops
 * copycat tokens (same name/symbol, different deployer) from entering the registry.
 *
 * `trust` is the level granted to tokens that match the anchor.
 */
export interface Anchor {
  issuer: IssuerKey;
  chain: ChainKey;
  address: string;
  trust: TrustLevel;
  shareModel: ShareModel;
  source: string;
}

export const ANCHORS: Anchor[] = [
  // Ondo: anchors are AAPLon addresses from Ondo's API docs example.
  { issuer: 'ondo', chain: 'ethereum', address: '0x14c3abf95cb9c93a8b82c1cdcb76d72cb87b2d4c', trust: 'fingerprint', shareModel: 'unit', source: 'https://docs.ondo.finance/api-reference/assets/get-contract-addresses-for-an-asset' },
  { issuer: 'ondo', chain: 'bsc', address: '0x390a684ef9cade28a7ad0dfa61ab1eb3842618c4', trust: 'fingerprint', shareModel: 'unit', source: 'https://docs.ondo.finance/api-reference/assets/get-contract-addresses-for-an-asset' },
  // Ondo on Robinhood Chain / Solana: no official anchor yet; pinned from the highest-liquidity verified listing.
  { issuer: 'ondo', chain: 'robinhood', address: '0xf1b95ae4e7700b962714702ea53784dc8492a856', trust: 'observed', shareModel: 'unit', source: 'dexscreener NVDAon (pinned)' },
  { issuer: 'ondo', chain: 'solana', address: 'gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo', trust: 'observed', shareModel: 'scaled_ui', source: 'jupiter verified NVDAon (pinned)' },
  // Robinhood Stock Tokens: anchor is the NVDA token.
  { issuer: 'robinhood', chain: 'robinhood', address: '0xd0601ce157db5bdc3162bbac2a2c8af5320d9eec', trust: 'observed', shareModel: 'ui_multiplier', source: 'https://www.quicknode.com/guides/robinhood/read-stock-tokens-data-onchain' },
  // bStocks: anchor is IBITB from Binance's announcement.
  { issuer: 'bstocks', chain: 'bsc', address: '0x2480a1b8e5f68752fe880fba96e5517369a5f6a1', trust: 'fingerprint', shareModel: 'ui_multiplier', source: 'https://www.binance.com/en/support/announcement/detail/94eb40096c2d44179a3e48fd4e5bf3d4' },
];

export interface SeedToken {
  issuer: IssuerKey;
  chain: ChainKey;
  underlying: string;
  address: string;
  trust: TrustLevel;
  shareModel: ShareModel;
  source: string;
}

const RH_GUIDE = 'https://www.quicknode.com/guides/robinhood/read-stock-tokens-data-onchain';
const BSTOCKS_ANN = 'https://www.binance.com/en/support/announcement/detail/94eb40096c2d44179a3e48fd4e5bf3d4';

/** Tokens listed explicitly by a source; still verified against their anchor on sync. */
export const SEEDS: SeedToken[] = [
  ...(
    [
      ['TSLA', '0x322F0929c4625eD5bAd873c95208D54E1c003b2d'],
      ['AAPL', '0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9'],
      ['NVDA', '0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC'],
      ['AMZN', '0x12f190a9F9d7D37a250758b26824B97CE941bF54'],
      ['MSFT', '0xe93237C50D904957Cf27E7B1133b510C669c2e74'],
      ['GOOGL', '0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3'],
      ['META', '0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35'],
      ['MSTR', '0xec262a75e413fAfD0dF80480274532C79D42da09'],
      ['SPY', '0x117cc2133c37B721F49dE2A7a74833232B3B4C0C'],
      ['QCOM', '0x0f17206447090e464C277571124dD2688E48AEA9'],
    ] as const
  ).map(([underlying, address]) => ({ issuer: 'robinhood' as const, chain: 'robinhood' as const, underlying, address, trust: 'observed' as const, shareModel: 'ui_multiplier' as const, source: RH_GUIDE })),
  ...(
    [
      ['ARTY', '0x4c7Ae9c293641Cd1530Ba3ab1b14ef004193E928'],
      ['FRHC', '0x091D185E0702131A3047bEB6460454F43d667e80'],
      ['IBIT', '0x2480a1b8E5f68752Fe880FbA96E5517369A5F6A1'],
      ['IGV', '0x3F9550a5355e11C4C4e24a82e47b53A4A5d1E17D'],
      ['SOXX', '0xCd1e9a6d7416674347C44e7a95b1F5954540FfFD'],
    ] as const
  ).map(([underlying, address]) => ({ issuer: 'bstocks' as const, chain: 'bsc' as const, underlying, address, trust: 'official' as const, shareModel: 'ui_multiplier' as const, source: BSTOCKS_ANN })),
];
