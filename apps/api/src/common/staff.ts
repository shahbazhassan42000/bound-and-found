import { sql } from 'drizzle-orm';
import { account, user } from '../database/schema.js';

/**
 * Librarians and admins who have set up their account. Someone who has been
 * invited but has not joined yet must not be sent readers' names and emails.
 */
export const isActiveStaff = sql`(
  ${user.role} in ('admin', 'librarian')
  and exists (select 1 from ${account} where ${account.userId} = ${user.id})
)`;
