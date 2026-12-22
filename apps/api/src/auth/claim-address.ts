import { and, eq, inArray } from 'drizzle-orm';
import type { Database, Transaction } from '../database/client.js';
import { account, session, user } from '../database/schema.js';

/** Whoever knew the password, or was signed in, no longer has a way in. */
export async function dropWaysIn(
  tx: Transaction,
  userId: string,
): Promise<void> {
  await tx.delete(account).where(eq(account.userId, userId));
  await tx.delete(session).where(eq(session.userId, userId));
}

/**
 * Someone has shown that this address is theirs, by signing in with Google. If
 * an account was made with it that nobody ever confirmed, that may have been a
 * stranger. The account becomes theirs, and whatever password it had goes.
 */
export async function claimAddress(db: Database, email: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(user)
      .set({ emailVerified: true })
      .where(
        and(eq(user.email, email.toLowerCase()), eq(user.emailVerified, false)),
      )
      .returning({ id: user.id });
    if (claimed) await dropWaysIn(tx, claimed.id);
  });
}

/**
 * Someone is joining with an address that was used before and never confirmed.
 * If they gave another password, those may be two people, and only one of them
 * has that inbox. The earlier password stops working, so that nobody else is
 * left with a way in once the owner of the inbox opens our email.
 */
export async function dropOtherPassword(
  db: Database,
  email: string,
  isTheirs: (hash: string) => Promise<boolean>,
): Promise<void> {
  const unconfirmed = db
    .select({ id: user.id })
    .from(user)
    .where(
      and(eq(user.email, email.toLowerCase()), eq(user.emailVerified, false)),
    );
  const itsPassword = and(
    inArray(account.userId, unconfirmed),
    eq(account.providerId, 'credential'),
  );
  const [earlier] = await db
    .select({ hash: account.password })
    .from(account)
    .where(itsPassword);
  if (!earlier?.hash || (await isTheirs(earlier.hash))) return;
  await db.delete(account).where(itsPassword);
}
