import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Me, MyProfile, SignInOptions } from '@contract';
import type { FromGoogle } from '@/lib/google';
import { oneOf, single } from '@/lib/paths';
import { read } from '@/lib/server-api';
import { AccountDetails } from './account-details';
import { GoogleNews } from './google-news';
import { Notice } from './narrow-page';
import { OwnProfile } from './own-profile';

interface Props {
  me: Me;
  /** The page this is on. */
  path: '/profile' | '/manage/account';
  /** What its address says, for someone who has just been to Google. */
  from: Record<string, string | string[] | undefined>;
  heading: 'h1' | 'h2';
  /** Comes between their card and their account. */
  children?: ReactNode;
}

/** Why someone came back from Google without what they went for. */
const WHY: Record<string, string> = {
  access_denied: 'You did not agree to that at Google, so nothing has changed.',
  account_already_linked_to_different_user:
    'That Google account is already connected to another member. Choose a different one.',
};
const NO_REASON = 'That did not work at Google just now. Try again.';

const PURPOSES: Record<FromGoogle, string> = { connected: '', details: '' };

/** Someone's own card and account, the same on both sides of the site. */
export async function MyAccount({ me, path, from, heading, children }: Props) {
  const [profile, options] = await Promise.all([
    read<MyProfile>('/api/me/profile'),
    read<SignInOptions>('/api/sign-in-options'),
  ]);
  const error = single(from.error);
  return (
    <>
      {error && (
        <div className="mb-8">
          <Notice>{WHY[error] ?? NO_REASON}</Notice>
        </div>
      )}
      <GoogleNews
        purpose={me.hasGoogle ? oneOf(PURPOSES, single(from.google)) : ''}
        path={path}
      />
      <OwnProfile
        profile={profile}
        heading={heading}
        google={
          options.google
            ? { path, scopes: options.googleDetails, connected: me.hasGoogle }
            : null
        }
      />
      {children}
      <section
        id="account"
        className="mt-14 scroll-mt-6 border-t-2 border-burgundy pt-9"
      >
        <h2 className="text-[26px]">Account settings</h2>
        <div className="mt-6 max-w-[500px]">
          <AccountDetails me={me} path={path} google={options.google} />
        </div>
        <p className="mt-10 max-w-[500px] text-[15px] text-slate">
          Read how we look after your information in our{' '}
          <Link href="/privacy" className="link">
            privacy policy
          </Link>
          , and what we ask of members in our{' '}
          <Link href="/terms" className="link">
            terms of service
          </Link>
          .
        </p>
      </section>
    </>
  );
}
