/** A map pin with an open book in it. */
export const PinnedBook = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <path
      fill="currentColor"
      d="M16 1C8.8 1 3 6.7 3 13.8 3 22.7 13.3 29.7 15.3 30.9a1.4 1.4 0 0 0 1.4 0C18.7 29.7 29 22.7 29 13.8 29 6.7 23.2 1 16 1Z"
    />
    <path
      fill="var(--color-paper)"
      d="M15.3 9.6C13.5 8.2 11 7.5 7.8 7.5v10.6c3.2 0 5.7.7 7.5 2.1ZM16.7 9.6c1.8-1.4 4.3-2.1 7.5-2.1v10.6c-3.2 0-5.7.7-7.5 2.1Z"
    />
  </svg>
);

export const BellIcon = ({ className }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M6 9.5a6 6 0 0 1 12 0c0 5.5 2 7 2 7H4s2-1.5 2-7Z" />
    <path d="M10 20a2.2 2.2 0 0 0 4 0" />
  </svg>
);
