import type { Metadata } from 'next';
import Link from 'next/link';
import { NarrowPage } from '@/components/narrow-page';
import { single } from '@/lib/paths';
import { SetPasswordForm } from './set-password-form';

export const metadata: Metadata = {
  title: 'Choose a password',
  // The address holds a one-time key, so it must not leak to another site.
  referrer: 'no-referrer',
  robots: { index: false },
};

/** Where invitations and "forgot your password" emails lead. */
export default async function SetPasswordPage({
  searchParams,
}: PageProps<'/set-password'>) {
  const token = single((await searchParams).token);

  if (!token) {
    return (
      <NarrowPage
        title="That link is not complete"
        intro="Open the link from your email again, or ask for a new one."
      >
        <Link href="/forgot-password" className="btn btn-solid self-center">
          Get a new link
        </Link>
      </NarrowPage>
    );
  }
  return (
    <NarrowPage
      title="Choose a password"
      intro="You will use it with your email to sign in."
    >
      <SetPasswordForm token={token} />
    </NarrowPage>
  );
}
