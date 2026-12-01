import { erc20Abi, getAddress, parseAbi } from 'viem';
import { chunk, fetchJson, throttled, parseWadMultiplier, rawToShares, rpcUrl, type ChainKey } from '@/lib/core';
import { evmClient, type ActiveToken } from '@/lib/registry';

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11' as const;
/** Calls per multicall: each balanceOf is cheap, so large batches keep RPC round-trips low. */
const CALLS_PER_MULTICALL = 800;

export interface Holding {
  owner: string;
  tokenId: number;
  raw: bigint;
  shares: number;
}

const uiMultiplierAbi = parseAbi(['function uiMultiplier() view returns (uint256)']);

/**
 * Balances of every registry token on one EVM chain for several owners at once,
 * via Multicall3. Returns non-zero holdings with share-equivalents.
 */
export async function evmHoldings(chain: ChainKey, owners: string[], tokens: ActiveToken[]): Promise<Holding[]> {
  if (!owners.length || !tokens.length) return [];
  const client = evmClient(chain);
  const pairs = owners.flatMap((owner) => tokens.map((token) => ({ owner: getAddress(owner), token })));

  const found: { owner: string; token: ActiveToken; raw: bigint }[] = [];
  // Two batches at a time: more parallelism just gets throttled by public RPCs.
  await throttled(chunk(pairs, CALLS_PER_MULTICALL), async (batch) => {
    const res = await client.multicall({
      multicallAddress: MULTICALL3,
      allowFailure: true,
      batchSize: 0,
      contracts: batch.map((p) => ({ address: getAddress(p.token.address), abi: erc20Abi, functionName: 'balanceOf' as const, args: [p.owner] as const })),
    });
    res.forEach((r, i) => {
      if (r.status === 'success' && (r.result as bigint) > 0n) found.push({ ...batch[i]!, raw: r.result as bigint });
    });
  }, { concurrency: 2 });

  // Live multipliers for the (few) held ui_multiplier tokens.
  const needMult = [...new Map(found.filter((f) => f.token.shareModel === 'ui_multiplier').map((f) => [f.token.id, f.token])).values()];
  const mult = new Map<number, number>();
  if (needMult.length) {
    const res = await client.multicall({
      multicallAddress: MULTICALL3,
      allowFailure: true,
      contracts: needMult.map((t) => ({ address: getAddress(t.address), abi: uiMultiplierAbi, functionName: 'uiMultiplier' as const })),
    });
    res.forEach((r, i) => {
      if (r.status === 'success') mult.set(needMult[i]!.id, parseWadMultiplier(r.result as bigint));
    });
  }

  return found.map((f) => ({
    owner: f.owner,
    tokenId: f.token.id,
    raw: f.raw,
    shares: rawToShares(f.raw, f.token.decimals, f.token.shareModel, mult.get(f.token.id)),
  }));
}

const SPL_TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

interface ParsedTokenAccount {
  account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number; uiAmountString: string } } } } };
}

/**
 * Registry-token balances of one Solana owner. The RPC's uiAmount already
 * applies the active Scaled-UI multiplier, so it is the share-equivalent.
 * Non-zero Token-2022 mints the registry doesn't list are added to `unlisted` (stock tokens are Token-2022).
 */
export async function solanaHoldings(owner: string, tokensByMint: Map<string, ActiveToken>, unlisted?: string[]): Promise<Holding[]> {
  const out = new Map<number, Holding>();
  for (const programId of [TOKEN_2022, SPL_TOKEN]) {
    const res = await fetchJson<{ result?: { value: ParsedTokenAccount[] }; error?: { message: string } }>(rpcUrl('solana'), {
      body: { jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [owner, { programId }, { encoding: 'jsonParsed' }] },
    });
    if (!res.result) throw new Error(res.error?.message ?? 'getTokenAccountsByOwner failed');
    for (const acc of res.result.value) {
      const info = acc.account.data.parsed.info;
      const token = tokensByMint.get(info.mint);
      const raw = BigInt(info.tokenAmount.amount);
      if (!token && raw > 0n && programId === TOKEN_2022) unlisted?.push(info.mint);
      if (!token || raw === 0n) continue;
      const prev = out.get(token.id);
      // An owner can have several accounts for one mint; sum them.
      out.set(token.id, {
        owner,
        tokenId: token.id,
        raw: (prev?.raw ?? 0n) + raw,
        shares: (prev?.shares ?? 0) + Number(info.tokenAmount.uiAmountString),
      });
    }
  }
  return [...out.values()];
}
