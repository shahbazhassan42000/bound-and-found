'use client';

import { useEffect } from 'react';

/**
 * Counts that this book was opened, once per visit, so that the most wanted ones
 * can go first on the shelves. It is no matter if it does not get through.
 */
export function CountOpening({ bookId }: { bookId: number }) {
  useEffect(() => {
    const key = `opened-${bookId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // Some browsers keep nothing. Then every look counts.
    }
    // Not through send(): nothing changed that the bell should hear about.
    fetch(`/api/books/${bookId}/opened`, {
      method: 'POST',
      keepalive: true,
    }).catch(() => {});
  }, [bookId]);
  return null;
}
