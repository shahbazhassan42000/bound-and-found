import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { SignInOptions } from '@contract';
import { homeFor, safeNext, single } from '@/lib/paths';
import { getMe, read } from '@/lib/server-api';
import { SignIn } from './sign-in';

export const metadata: Metadata = { title: 'Sign in' };

/** Why a link in an email, or Google or SAML, came back without them. */
const WHY: Record<string, string> = {
  account_halted:
    'Your account is on hold, so you cannot sign in for now. Ask a librarian about it.',
  TOKEN_EXPIRED:
    'That link has expired. Sign in below, and we will email you a new one.',
  INVALID_TOKEN:
    'That link is not complete. Open it from your email again, or sign in below and we will send you a new one.',
  USER_NOT_FOUND: 'That account is no longer here. You can join again.',
  email_not_verified:
    'That account does not show that the address is yours. Join with your email instead, and we will send you a link.',
  account_not_linked:
    'There is already an account with that email. Sign in with its password instead.',
  email_outside_domain:
    'That sign-in is only for people at the organisation it belongs to.',
  access_denied: 'That sign-in was cancelled.',
};
const NO_REASON =
  'That sign-in did not go through. Try again, or use your password.';

export default async function SignInPage({
  searchParams,
}: PageProps<'/sign-in'>) {
  const query = await searchParams;
  const next = safeNext(query.next);
  const me = await getMe();
  if (me) redirect(next ?? homeFor(me.role));

  const error = single(query.error);
  const notice = error
    ? (WHY[error] ?? NO_REASON)
    : query.ready !== undefined
      ? 'Your password is set. Sign in with it.'
      : query.confirmed !== undefined
        ? 'Your email is confirmed. You can sign in.'
        : null;

  return (
    <SignIn
      next={next}
      options={await read<SignInOptions>('/api/sign-in-options')}
      notice={notice}
    />
  );
}
