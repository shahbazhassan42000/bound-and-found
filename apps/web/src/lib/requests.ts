import type { ManagedRequest } from '@contract';

/**
 * What the reader is waiting to hear about: the book, more time with one they
 * have, or a librarian checking that one they gave back is back. Pages on the
 * server and parts in the browser both ask.
 */
export function kindOf(
  request: ManagedRequest,
): 'book' | 'more-time' | 'given-back' {
  if (request.status !== 'lent') return 'book';
  return request.givenBack?.status === 'pending' ? 'given-back' : 'more-time';
}
