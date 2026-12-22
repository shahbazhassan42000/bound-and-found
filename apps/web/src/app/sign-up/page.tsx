import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { SignInOptions } from '@contract';
import { homeFor, safeNext } from '@/lib/paths';
import { getCities, getMe, read } from '@/lib/server-api';
import { SignUp } from './sign-up';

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
    <SignUp
      next={next}
      options={options}
      city={jar.get('city')?.value ?? ''}
      cities={cities.map(({ name }) => name)}
    />
  );
}
