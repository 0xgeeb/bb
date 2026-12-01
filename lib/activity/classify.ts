/**
 * Turns one transaction's token transfers into activity entries for one wallet.
 * Pure: no I/O, so it's unit-tested directly. See README "Activity" for the tradeoffs.
 */

export interface TransferLog {
  token: string;
  from: string;
  to: string;
  value: bigint;
}

export interface TxInfo {
  hash: string;
  from: string;
  to: string | null;
  /** Native value sent with the transaction (wei). */
  value: bigint;
}

export type ActivityKind = 'buy' | 'sell' | 'receive' | 'send';

export interface Classified {
  /** Stock token address (lowercase). */
  token: string;
  kind: ActivityKind;
  /** Absolute token units moved. */
  raw: bigint;
  /** Exact USD from a stablecoin leg, when there is one. */
  usd: number | null;
}

/**
 * @param wallet       wallet address
 * @param stocks       tracked stock token addresses on this chain (lowercase)
 * @param stables      stablecoin address (lowercase) → decimals, all treated as $1
 */
export function classifyTx(wallet: string, tx: TxInfo, logs: TransferLog[], stocks: Set<string>, stables: Map<string, number>): Classified[] {
  const me = wallet.toLowerCase();
  const stockNet = new Map<string, bigint>();
  let stableUsd = 0;

  for (const l of logs) {
    const token = l.token.toLowerCase();
    const from = l.from.toLowerCase();
    const to = l.to.toLowerCase();
    if (from === to || (from !== me && to !== me)) continue;
    const signed = to === me ? l.value : -l.value;
    if (stocks.has(token)) stockNet.set(token, (stockNet.get(token) ?? 0n) + signed);
    else if (stables.has(token)) stableUsd += Number(signed) / 10 ** stables.get(token)!;
  }

  const moved = [...stockNet].filter(([, net]) => net !== 0n);
  // A stablecoin leg can only be attributed when exactly one stock moved.
  const attributable = moved.length === 1;
  const initiated = tx.from.toLowerCase() === me;
  const calledToken = (token: string) => (tx.to ?? '').toLowerCase() === token;

  return moved.map(([token, net]) => {
    const raw = net > 0n ? net : -net;
    if (net > 0n) {
      if (attributable && stableUsd < -0.000001) return { token, kind: 'buy', raw, usd: -stableUsd };
      // Paid with the native coin, or swapped through an app without a stablecoin leg (e.g. via WETH).
      if (initiated && !calledToken(token)) return { token, kind: 'buy', raw, usd: null };
      return { token, kind: 'receive', raw, usd: null };
    }
    if (attributable && stableUsd > 0.000001) return { token, kind: 'sell', raw, usd: stableUsd };
    // Sold through an app for something other than a stablecoin (proceeds in ETH aren't visible in token logs).
    if (initiated && !calledToken(token)) return { token, kind: 'sell', raw, usd: null };
    return { token, kind: 'send', raw, usd: null };
  });
}

/** Swap apps recognized by the contract the wallet called (lowercase address → name). Unknown ones show as "another app". */
export const VENUES: Record<string, string> = {
  // Uniswap Universal Routers
  '0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad': 'Uniswap',
  '0x66a9893cc07d91d95644aedd05d03f95e1dba8af': 'Uniswap',
  '0x6ff5693b99212da76ad316178a184ab56d299b43': 'Uniswap',
  '0xa51afafe0263b40edaef0df8781ea9aa03e381a3': 'Uniswap',
  '0x1906c1d672b88cd1b9ac7593301ca990f94eae07': 'Uniswap',
  '0x851116d9223fabed8e56c0e6b8ad0c31d98b3507': 'Uniswap',
  '0x5e325eda8064b456f4781070c0738d849c824258': 'Uniswap',
  '0x2626664c2603336e57b271c5c0b26f421741e481': 'Uniswap',
  '0xd6145b2d3f379919e8cdeda7b97e37c4b2ca9c40': 'Uniswap',
  // Aerodrome (Base)
  '0xcf77a3ba9a5ca399b7c97c74d54e5b1beb874e43': 'Aerodrome',
  '0x6cb442acf35158d5eda88fe602221b67b400be3e': 'Aerodrome',
  // PancakeSwap
  '0x13f4ea83d0bd40e75c8222255bc855a974568dd4': 'PancakeSwap',
  '0x1b81d678ffb9c0263b24a97847620c99d213eb14': 'PancakeSwap',
  '0x1a0a18ac4becddbd6389559687d1a73d8927e416': 'PancakeSwap',
  // Aggregators
  '0x1231deb6f5749ef6ce6943a275a1d3e7486f4eae': 'LI.FI',
  '0x111111125421ca6dc452d289314280a0f8842a65': '1inch',
  '0x6131b5fae19ea4f9d964eac0408e4408b66337b5': 'KyberSwap',
  '0x6a000f20005980200259b80c5102003040001068': 'ParaSwap',
  '0x19ceead7105607cd444f5ad10dd51356436095a1': 'Odos',
  '0xcf5540fffcdc3d510b18bfca6d2b9987b0772559': 'Odos',
  '0x9008d19f58aabd9ed0d60971565aa8510560ab41': 'CoW Swap',
  '0xdef1c0ded9bec7f1a1670819833240f027b25eff': '0x',
};
