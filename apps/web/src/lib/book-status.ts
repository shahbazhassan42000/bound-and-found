import type { BookStatus } from '@contract';

export const STATUS: Record<BookStatus, string> = {
  available: 'Available',
  requested: 'Requested',
  lent: 'On loan',
};

/** The desk can also look for the books that readers do not see. */
export const DESK_STATUS = { ...STATUS, hidden: 'Hidden' };

export const BY_TITLE = 'Search by a title or an author';
