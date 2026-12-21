import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { SignInOptions } from '@contract';
import { NarrowPage, Notice } from '@/components/narrow-page';
import { OtherWaysIn } from '@/components/other-ways-in';
import { homeFor, safeNext, single, withQuery } from '@/lib/paths';
import { getMe, read } from '@/lib/server-api';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

/** Why signing in through Google or SAML came back without them. */
const WHY: Record<string, string> = {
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

  const options = await read<SignInOptions>('/api/sign-in-options');
  const error = single(query.error);

  return (
    <NarrowPage title="Sign in">
      {error && <Notice>{WHY[error] ?? NO_REASON}</Notice>}
      {query.ready !== undefined && (
        <Notice>Your password is set. Sign in with it.</Notice>
      )}
      <SignInForm next={next} />
      <OtherWaysIn options={options} next={next} />
      <p className="text-center text-[17px]">
        New here?{' '}
        <Link href={withQuery('/sign-up', { next })} className="link">
          Join the club
        </Link>
      </p>
    </NarrowPage>
  );
}
