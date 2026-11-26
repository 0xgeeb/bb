import { getAddress, parseAbi, erc20Abi } from 'viem';
import { bigintToNumber, CHAINS, fetchJson, rpcUrl, throttled, type ChainKey } from '@/lib/core';
import { evmClient } from '@/lib/registry';
import { lifiTokens, type LifiToken } from './lifi';

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11' as const;
const multicallAbi = parseAbi(['function getEthBalance(address addr) view returns (uint256 balance)']);

export interface StableBalance {
  chain: ChainKey;
  owner: string;
  token: LifiToken;
  raw: bigint;
  usd: number;
}

export interface NativeBalance {
  chain: ChainKey;
  owner: string;
  raw: bigint;
  amount: number;
  usd: number;
  symbol: string;
}

export interface Funds {
  stables: StableBalance[];
  natives: NativeBalance[];
}

/** Stablecoin and native gas balances of the given wallets on every chain. */
export async function getFunds(owners: { kind: 'evm' | 'solana'; address: string }[]): Promise<Funds> {
  const { stables, natives } = await lifiTokens();
  const out: Funds = { stables: [], natives: [] };
  const evmOwners = [...new Set(owners.filter((o) => o.kind === 'evm').map((o) => getAddress(o.address)))];
  const solOwners = [...new Set(owners.filter((o) => o.kind === 'solana').map((o) => o.address))];

  const evmChains = Object.values(CHAINS).filter((c) => c.kind === 'evm' && evmOwners.length);
  await throttled(
    evmChains,
    async (c) => {
      const chainStables = stables.get(c.key) ?? [];
      const native = natives.get(c.key);
      const calls = evmOwners.flatMap((owner) => [
        { address: MULTICALL3, abi: multicallAbi, functionName: 'getEthBalance' as const, args: [owner] as const, owner, token: null as LifiToken | null },
        ...chainStables.map((t) => ({ address: getAddress(t.address), abi: erc20Abi, functionName: 'balanceOf' as const, args: [owner] as const, owner, token: t as LifiToken | null })),
      ]);
      try {
        const res = await evmClient(c.key).multicall({
          multicallAddress: MULTICALL3,
          allowFailure: true,
          contracts: calls.map(({ address, abi, functionName, args }) => ({ address, abi, functionName, args }) as never),
        });
        res.forEach((r, i) => {
          if (r.status !== 'success') return;
          const call = calls[i]!;
          const raw = r.result as bigint;
          if (!call.token) {
            const amount = bigintToNumber(raw, 18);
            out.natives.push({ chain: c.key, owner: call.owner, raw, amount, usd: amount * Number(native?.priceUSD ?? 0), symbol: native?.symbol ?? c.nativeSymbol });
          } else if (raw > 0n) {
            out.stables.push({ chain: c.key, owner: call.owner, token: call.token, raw, usd: bigintToNumber(raw, call.token.decimals) * Number(call.token.priceUSD ?? 1) });
          }
        });
      } catch {
        /* chain unavailable: treat as no funds there */
      }
    },
    { concurrency: 6 },
  );

  const solStables = stables.get('solana') ?? [];
  const solPrice = Number(natives.get('solana')?.priceUSD ?? 0);
  await throttled(solOwners, async (owner) => {
    try {
      const rpc = rpcUrl('solana');
      const bal = await fetchJson<{ result: { value: number } }>(rpc, { body: { jsonrpc: '2.0', id: 1, method: 'getBalance', params: [owner] } });
      const lamports = BigInt(bal.result.value);
      out.natives.push({ chain: 'solana', owner, raw: lamports, amount: bigintToNumber(lamports, 9), usd: bigintToNumber(lamports, 9) * solPrice, symbol: 'SOL' });
      for (const t of solStables) {
        const res = await fetchJson<{ result?: { value: { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }[] } }>(rpc, {
          body: { jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [owner, { mint: t.address }, { encoding: 'jsonParsed' }] },
        });
        const raw = (res.result?.value ?? []).reduce((a, v) => a + BigInt(v.account.data.parsed.info.tokenAmount.amount), 0n);
        if (raw > 0n) out.stables.push({ chain: 'solana', owner, token: t, raw, usd: bigintToNumber(raw, t.decimals) * Number(t.priceUSD ?? 1) });
      }
    } catch {
      /* skip */
    }
  });

  out.stables.sort((a, b) => b.usd - a.usd);
  return out;
}
