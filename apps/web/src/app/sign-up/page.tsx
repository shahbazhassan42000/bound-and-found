import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { SignInOptions } from '@contract';
import { NarrowPage } from '@/components/narrow-page';
import { OtherWaysIn } from '@/components/other-ways-in';
import { homeFor, safeNext, withQuery } from '@/lib/paths';
import { getCities, getMe, read } from '@/lib/server-api';
import { SignUpForm } from './sign-up-form';

export const metadata: Metadata = { title: 'Join the club' };

export default async function SignUpPage({
  searchParams,
}: PageProps<'/sign-up'>) {
  const next = safeNext((await searchParams).next);
  const me = await getMe();
  if (me) redirect(next ?? homeFor(me.role));

  const [options, cities, jar] = await Promise.all([
    read<SignInOptions>('/api/sign-in-options'),
    getCities(),
    cookies(),
  ]);

  return (
    <NarrowPage
      title="Join the club"
      intro="It is free. Once you are in, you can see and ask for every book in your city."
    >
      <SignUpForm
        next={next}
        city={jar.get('city')?.value ?? ''}
        cities={cities.map(({ name }) => name)}
      />
      <OtherWaysIn options={options} next={next} />
      <p className="text-center text-[17px]">
        Already a member?{' '}
        <Link href={withQuery('/sign-in', { next })} className="link">
          Sign in
        </Link>
      </p>
    </NarrowPage>
  );
}
