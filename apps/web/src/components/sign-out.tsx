'use client';

import { leaveFor, send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

export function SignOut({ className }: { className: string }) {
  const { busy, run } = useAction();
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={() =>
        run(async () => {
          await send('POST', '/api/auth/sign-out', {});
          await leaveFor('/');
        })
      }
    >
      Sign out
    </button>
  );
}
