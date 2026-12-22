import type { Metadata } from 'next';
import { MyAccount } from '@/components/my-account';
import { requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'My profile' };

export default async function AccountPage({
  searchParams,
}: PageProps<'/manage/account'>) {
  const me = await requireStaff();
  return (
    <>
      <h1 className="mb-7 text-[34px]">My profile</h1>
      <MyAccount
        me={me}
        path="/manage/account"
        from={await searchParams}
        heading="h2"
      />
    </>
  );
}
