import { sql } from 'drizzle-orm';
import type { AccountStatus } from '../contract.js';
import { account, user } from '../database/schema.js';

/** They have a way to sign in. Someone who was only invited does not yet. */
export const hasJoined = sql<boolean>`exists (
  select 1 from ${account} where ${account.userId} = ${user.id}
)`;

/**
 * Librarians and admins who can sign in. Someone who has been invited but has
 * not joined yet, or is on hold, must not be sent readers' names and emails.
 */
export const isActiveStaff = sql`(
  ${user.role} in ('admin', 'librarian')
  and ${user.haltedAt} is null
  and ${hasJoined}
)`;

export function accountStatus(person: {
  haltedAt: Date | null;
  joined: boolean;
  emailVerified: boolean;
}): AccountStatus {
  if (person.haltedAt) return 'on_hold';
  if (!person.joined) return 'invited';
  return person.emailVerified ? 'active' : 'unconfirmed';
}
