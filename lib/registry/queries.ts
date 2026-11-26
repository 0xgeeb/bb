import { eq } from 'drizzle-orm';
import { tokens, type Db } from '@/lib/db';
import type { ChainKey, IssuerKey, ShareModel } from '@/lib/core';

export interface ActiveToken {
  id: number;
  underlying: string;
  issuer: IssuerKey;
  chain: ChainKey;
  address: string;
  symbol: string;
  decimals: number;
  shareModel: ShareModel;
}

export async function listActiveTokens(db: Db): Promise<ActiveToken[]> {
  const rows = await db
    .select({
      id: tokens.id,
      underlying: tokens.underlying,
      issuer: tokens.issuer,
      chain: tokens.chain,
      address: tokens.address,
      symbol: tokens.symbol,
      decimals: tokens.decimals,
      shareModel: tokens.shareModel,
    })
    .from(tokens)
    .where(eq(tokens.active, true));
  return rows as ActiveToken[];
}
