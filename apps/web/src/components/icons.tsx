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

/** Google's own mark. It has to keep its colours. */
export const GoogleIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

const LINE = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const;

export const MicrophoneIcon = ({ className }: { className?: string }) => (
  <svg {...LINE} className={className}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
  </svg>
);

export const SendIcon = ({ className }: { className?: string }) => (
  <svg {...LINE} className={className}>
    <path d="M12 19.5V5M5.5 11.5 12 5l6.5 6.5" />
  </svg>
);

export const PlayIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path fill="currentColor" d="M8 5.2v13.6L19 12Z" />
  </svg>
);

export const PauseIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path fill="currentColor" d="M7 5h3.6v14H7ZM13.4 5H17v14h-3.6Z" />
  </svg>
);

/** A speech bubble with a question in it. */
export const HelpIcon = ({ className }: { className?: string }) => (
  <svg {...LINE} className={className}>
    <path d="M4 5.5h16v11H12l-4.5 3.8v-3.8H4Z" />
    <path d="M10 9.2a2 2 0 1 1 2.8 1.9c-.6.3-.8.6-.8 1.1M12 14.2v.1" />
  </svg>
);
