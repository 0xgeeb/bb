import { and, desc, eq, isNotNull, lt, sql } from 'drizzle-orm';
import { registryRuns, tokens, underlyings, type Db } from '@/lib/db';
import { chunk } from '@/lib/core';
import type { SyncResult } from './sync.ts';

const STALE_AFTER_DAYS = 7;

/** Upserts a sync result; tokens unseen for STALE_AFTER_DAYS are deactivated. */
export async function persistRegistry(db: Db, result: SyncResult): Promise<{ underlyings: number; tokens: number; deactivated: number }> {
  return db.transaction(async (tx) => {
    for (const batch of chunk(result.underlyings, 500)) {
      await tx
        .insert(underlyings)
        .values(batch.map((u) => ({ ...u, updatedAt: new Date() })))
        .onConflictDoUpdate({
          target: underlyings.symbol,
          set: {
            name: sql`coalesce(excluded.name, ${underlyings.name})`,
            isin: sql`coalesce(excluded.isin, ${underlyings.isin})`,
            exchange: sql`coalesce(excluded.exchange, ${underlyings.exchange})`,
            logo: sql`coalesce(excluded.logo, ${underlyings.logo})`,
            updatedAt: sql`now()`,
          },
        });
    }
    for (const batch of chunk(result.tokens, 500)) {
      await tx
        .insert(tokens)
        .values(batch.map((t) => ({ ...t, active: true, lastSeenAt: new Date() })))
        .onConflictDoUpdate({
          target: [tokens.chain, tokens.address],
          set: {
            underlying: sql`excluded.underlying`,
            issuer: sql`excluded.issuer`,
            symbol: sql`excluded.symbol`,
            name: sql`excluded.name`,
            decimals: sql`excluded.decimals`,
            shareModel: sql`excluded.share_model`,
            trust: sql`excluded.trust`,
            source: sql`excluded.source`,
            fingerprint: sql`excluded.fingerprint`,
            active: sql`true`,
            lastSeenAt: sql`now()`,
          },
        });
    }
    const stale = await tx
      .update(tokens)
      .set({ active: false })
      .where(and(eq(tokens.active, true), lt(tokens.lastSeenAt, sql`now() - make_interval(days => ${STALE_AFTER_DAYS})`)))
      .returning({ id: tokens.id });
    return { underlyings: result.underlyings.length, tokens: result.tokens.length, deactivated: stale.length };
  });
}

export async function recordRun(db: Db, startedAt: Date, stats: unknown, errors: string[], slice?: { index: number; of: number }) {
  await db.insert(registryRuns).values({ startedAt, finishedAt: new Date(), stats, errors, sliceIndex: slice?.index ?? null, sliceOf: slice?.of ?? null });
}

/** The most recent finished registry run, and the most recent one that covered a discovery slice. */
export async function lastRuns(db: Db) {
  const [last] = await db.select({ finishedAt: registryRuns.finishedAt }).from(registryRuns).where(isNotNull(registryRuns.finishedAt)).orderBy(desc(registryRuns.finishedAt)).limit(1);
  const [sliced] = await db
    .select({ index: registryRuns.sliceIndex, of: registryRuns.sliceOf })
    .from(registryRuns)
    .where(and(isNotNull(registryRuns.finishedAt), isNotNull(registryRuns.sliceIndex)))
    .orderBy(desc(registryRuns.finishedAt))
    .limit(1);
  return { lastFinishedAt: last?.finishedAt ?? null, lastSlice: sliced ? { index: sliced.index!, of: sliced.of! } : null };
}
