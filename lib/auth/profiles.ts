import { randomBytes } from 'node:crypto';
import { and, asc, eq, isNull, gt, sql } from 'drizzle-orm';
import { alerts, authChallenges, portfolioSnapshots, profiles, trades, wallets, type Db } from '@/lib/db';
import { buildChallengeMessage, normalizeWalletAddress, verifyWalletSignature, type WalletKind } from './signature.ts';

const CHALLENGE_TTL_MS = 10 * 60_000;

export class AuthError extends Error {
  constructor(
    public code: 'invalid_address' | 'invalid_challenge' | 'invalid_signature' | 'not_found' | 'last_wallet',
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface WalletView {
  id: number;
  kind: WalletKind;
  address: string;
  verified: boolean;
  label: string | null;
  createdAt: Date;
}

export interface ProfileView {
  id: string;
  wallets: WalletView[];
}

export async function createChallenge(db: Db, input: { kind: WalletKind; address: string; domain: string; uri: string }) {
  const address = normalizeWalletAddress(input.kind, input.address);
  if (!address) throw new AuthError('invalid_address', 'Invalid wallet address');
  const nonce = randomBytes(16).toString('hex');
  const issuedAt = new Date();
  const expiresAt = new Date(issuedAt.getTime() + CHALLENGE_TTL_MS);
  const message = buildChallengeMessage({ ...input, address, nonce, issuedAt, expiresAt });
  await db.insert(authChallenges).values({ nonce, kind: input.kind, address, message, expiresAt });
  // Opportunistic cleanup of old challenges.
  await db.delete(authChallenges).where(sql`${authChallenges.expiresAt} < now() - interval '1 day'`);
  return { nonce, message };
}

/** Consumes a challenge and verifies its signature. Returns the proven wallet. */
async function consumeChallenge(db: Db, nonce: string, signature: string): Promise<{ kind: WalletKind; address: string }> {
  const [ch] = await db
    .update(authChallenges)
    .set({ usedAt: new Date() })
    .where(and(eq(authChallenges.nonce, nonce), isNull(authChallenges.usedAt), gt(authChallenges.expiresAt, new Date())))
    .returning();
  if (!ch) throw new AuthError('invalid_challenge', 'Sign-in request expired. Try again.');
  const kind = ch.kind as WalletKind;
  if (!(await verifyWalletSignature(kind, ch.address, ch.message, signature))) {
    throw new AuthError('invalid_signature', 'Signature did not match the wallet.', 401);
  }
  return { kind, address: ch.address };
}

/**
 * Signs in with a signed challenge.
 * - No current session: returns the profile owning this wallet, creating one if needed.
 * - With a session: links the wallet to the current profile as verified. If the wallet already belongs to another
 *   profile, nothing changes and `conflictWith` names it: the user picks which profile to keep (mergeProfiles).
 */
export async function verifyAndSignIn(db: Db, nonce: string, signature: string, currentProfileId: string | null): Promise<{ profileId: string; conflictWith?: string }> {
  const { kind, address } = await consumeChallenge(db, nonce, signature);

  return db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ profileId: wallets.profileId })
      .from(wallets)
      .where(and(eq(wallets.kind, kind), eq(wallets.address, address), eq(wallets.verified, true)));

    if (!currentProfileId) {
      if (owner) return { profileId: owner.profileId };
      const [p] = await tx.insert(profiles).values({}).returning({ id: profiles.id });
      await tx.insert(wallets).values({ profileId: p!.id, kind, address, verified: true });
      return { profileId: p!.id };
    }

    if (owner && owner.profileId !== currentProfileId) return { profileId: currentProfileId, conflictWith: owner.profileId };
    if (!owner) {
      await tx
        .insert(wallets)
        .values({ profileId: currentProfileId, kind, address, verified: true })
        .onConflictDoUpdate({ target: [wallets.profileId, wallets.kind, wallets.address], set: { verified: true } });
    }
    return { profileId: currentProfileId };
  });
}

/**
 * Folds `dropId` into `keepId`: its wallets (verified ones stay verified), trades and alerts move over, and the
 * profile is deleted. Its portfolio history is dropped (two value series can't be added up after the fact).
 */
export async function mergeProfiles(db: Db, keepId: string, dropId: string): Promise<void> {
  if (keepId === dropId) return;
  await db.transaction(async (tx) => {
    const keep = await tx.select().from(wallets).where(eq(wallets.profileId, keepId));
    const drop = await tx.select().from(wallets).where(eq(wallets.profileId, dropId));
    for (const w of drop) {
      const dup = keep.find((k) => k.kind === w.kind && k.address === w.address);
      if (!dup) {
        await tx.update(wallets).set({ profileId: keepId }).where(eq(wallets.id, w.id));
        continue;
      }
      // Same address on both: keep one row, verified if either was, with whichever label exists.
      await tx.delete(wallets).where(eq(wallets.id, w.id));
      if ((w.verified && !dup.verified) || (w.label && !dup.label)) {
        await tx
          .update(wallets)
          .set({ verified: dup.verified || w.verified, label: dup.label ?? w.label })
          .where(eq(wallets.id, dup.id));
      }
    }
    await tx.update(trades).set({ profileId: keepId }).where(eq(trades.profileId, dropId));
    await tx.update(alerts).set({ profileId: keepId }).where(eq(alerts.profileId, dropId));
    await tx.delete(portfolioSnapshots).where(eq(portfolioSnapshots.profileId, dropId));
    await tx.delete(profiles).where(eq(profiles.id, dropId));
  });
}

export async function getProfile(db: Db, profileId: string): Promise<ProfileView | null> {
  const [p] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, profileId));
  if (!p) return null;
  const ws = await db
    .select({ id: wallets.id, kind: wallets.kind, address: wallets.address, verified: wallets.verified, label: wallets.label, createdAt: wallets.createdAt })
    .from(wallets)
    .where(eq(wallets.profileId, profileId))
    .orderBy(asc(wallets.createdAt));
  return { id: p.id, wallets: ws as WalletView[] };
}

/** Adds a watch-only address (no signature). */
export async function addWatchWallet(db: Db, profileId: string, kind: WalletKind, rawAddress: string, label?: string | null): Promise<WalletView> {
  const address = normalizeWalletAddress(kind, rawAddress);
  if (!address) throw new AuthError('invalid_address', 'Invalid wallet address');
  const [w] = await db
    .insert(wallets)
    .values({ profileId, kind, address, verified: false, label: label?.trim() || null })
    .onConflictDoUpdate({ target: [wallets.profileId, wallets.kind, wallets.address], set: { label: sql`coalesce(excluded.label, ${wallets.label})` } })
    .returning();
  return w as WalletView;
}

export async function renameWallet(db: Db, profileId: string, walletId: number, label: string | null) {
  const [w] = await db
    .update(wallets)
    .set({ label: label?.trim() || null })
    .where(and(eq(wallets.id, walletId), eq(wallets.profileId, profileId)))
    .returning({ id: wallets.id });
  if (!w) throw new AuthError('not_found', 'Wallet not found', 404);
}

/** Removes a wallet; the last verified wallet can't be removed (it's the only way to sign in). */
export async function removeWallet(db: Db, profileId: string, walletId: number) {
  await db.transaction(async (tx) => {
    const ws = await tx.select().from(wallets).where(eq(wallets.profileId, profileId));
    const target = ws.find((w) => w.id === walletId);
    if (!target) throw new AuthError('not_found', 'Wallet not found', 404);
    if (target.verified && ws.filter((w) => w.verified).length === 1) {
      throw new AuthError('last_wallet', 'You need at least one connected wallet to sign in.');
    }
    await tx.delete(wallets).where(eq(wallets.id, walletId));
  });
}
