import { randomBytes } from 'node:crypto';
import { and, eq, like } from 'drizzle-orm';
import { DAY_MS } from '../common/dates.js';
import type { Database } from '../database/client.js';
import { verification } from '../database/schema.js';

/*
 * An invitation is a password reset for an account that has no password yet.
 * Better Auth reads these rows at POST /api/auth/reset-password, sets the
 * password and deletes the row, so a link works once.
 */
const PREFIX = 'reset-password:';
export const INVITE_DAYS = 7;

/** Makes a fresh link for setting a password. Earlier ones stop working. */
export async function createPasswordLink(
  db: Database,
  userId: string,
): Promise<{ token: string; path: string }> {
  const token = randomBytes(32).toString('base64url');
  await db.transaction(async (tx) => {
    await tx
      .delete(verification)
      .where(
        and(
          eq(verification.value, userId),
          like(verification.identifier, `${PREFIX}%`),
        ),
      );
    await tx.insert(verification).values({
      id: randomBytes(16).toString('hex'),
      identifier: `${PREFIX}${token}`,
      value: userId,
      expiresAt: new Date(Date.now() + INVITE_DAYS * DAY_MS),
    });
  });
  return { token, path: `/set-password?token=${encodeURIComponent(token)}` };
}
