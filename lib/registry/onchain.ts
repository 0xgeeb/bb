import { createPublicClient, erc20Abi, getAddress, http, type PublicClient } from 'viem';
import { CHAINS, fetchJson, rpcUrl, type ChainKey } from '@/lib/core';

const BEACON_SLOT = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

const clients = new Map<ChainKey, PublicClient>();

export function evmClient(chain: ChainKey): PublicClient {
  let c = clients.get(chain);
  if (!c) {
    const def = CHAINS[chain];
    if (def.kind !== 'evm') throw new Error(`${chain} is not EVM`);
    c = createPublicClient({ transport: http(rpcUrl(chain), { batch: true, retryCount: 2 }) }) as PublicClient;
    clients.set(chain, c);
  }
  return c;
}

function slotToAddress(v: `0x${string}` | undefined): string | null {
  if (!v || /^0x0*$/.test(v)) return null;
  return ('0x' + v.slice(-40)).toLowerCase();
}

/**
 * Fingerprint for an EVM token: its ERC-1967 beacon if any, else its
 * implementation, else a hash of its bytecode.
 */
export async function evmFingerprint(chain: ChainKey, address: string): Promise<string | null> {
  const c = evmClient(chain);
  const addr = getAddress(address);
  const [beacon, impl] = await Promise.all([
    c.getStorageAt({ address: addr, slot: BEACON_SLOT }),
    c.getStorageAt({ address: addr, slot: IMPL_SLOT }),
  ]);
  const b = slotToAddress(beacon);
  if (b) return `beacon:${b}`;
  const i = slotToAddress(impl);
  if (i) return `impl:${i}`;
  const code = await c.getCode({ address: addr });
  if (!code || code === '0x') return null;
  const { createHash } = await import('node:crypto');
  return `code:${createHash('sha256').update(code).digest('hex').slice(0, 32)}`;
}

export interface Erc20Meta {
  name: string;
  symbol: string;
  decimals: number;
}

export async function erc20Meta(chain: ChainKey, address: string): Promise<Erc20Meta> {
  const c = evmClient(chain);
  const addr = getAddress(address);
  const [name, symbol, decimals] = await Promise.all([
    c.readContract({ address: addr, abi: erc20Abi, functionName: 'name' }),
    c.readContract({ address: addr, abi: erc20Abi, functionName: 'symbol' }),
    c.readContract({ address: addr, abi: erc20Abi, functionName: 'decimals' }),
  ]);
  return { name, symbol, decimals };
}

interface SolanaMintInfo {
  mintAuthority: string | null;
  decimals: number;
  program: string;
}

export async function solanaMintInfo(mint: string): Promise<SolanaMintInfo | null> {
  const res = await fetchJson<{
    result?: { value: null | { owner: string; data: { parsed?: { info: { mintAuthority: string | null; decimals: number } } } } };
  }>(rpcUrl('solana'), {
    body: { jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [mint, { encoding: 'jsonParsed' }] },
  });
  const v = res.result?.value;
  const info = v?.data.parsed?.info;
  if (!v || !info) return null;
  return { mintAuthority: info.mintAuthority, decimals: info.decimals, program: v.owner };
}

export async function solanaFingerprint(mint: string): Promise<string | null> {
  const info = await solanaMintInfo(mint);
  return info?.mintAuthority ? `mintAuthority:${info.mintAuthority}` : null;
}

export async function fingerprint(chain: ChainKey, address: string): Promise<string | null> {
  return CHAINS[chain].kind === 'evm' ? evmFingerprint(chain, address) : solanaFingerprint(address);
}

const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

/** All Token-2022 mints whose mint authority is `authority` (needs an RPC that allows getProgramAccounts). */
export async function mintsByAuthority(authority: string): Promise<string[]> {
  const res = await fetchJson<{ result?: { pubkey: string }[]; error?: { message: string } }>(rpcUrl('solana'), {
    timeoutMs: 60_000,
    retries: 0,
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'getProgramAccounts',
      params: [
        TOKEN_2022,
        { encoding: 'base64', dataSlice: { offset: 0, length: 0 }, filters: [{ memcmp: { offset: 4, bytes: authority } }] },
      ],
    },
  });
  if (!res.result) throw new Error(res.error?.message ?? 'getProgramAccounts failed');
  return res.result.map((r) => r.pubkey);
}
