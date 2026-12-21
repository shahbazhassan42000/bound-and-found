import type { Metadata } from 'next';
import type { MyProfile } from '@contract';
import { AccountDetails } from '@/components/account-details';
import { OwnProfile } from '@/components/own-profile';
import { read, requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'My profile' };

export default async function AccountPage() {
  const me = await requireStaff();
  const profile = await read<MyProfile>('/api/me/profile');
  return (
    <>
      <h1 className="text-[34px]">My profile</h1>
      <div className="mt-7">
        <OwnProfile profile={profile} heading="h2" />
      </div>
      <section className="mt-14 border-t-2 border-burgundy pt-9">
        <h2 className="text-[26px]">Your account</h2>
        <div className="mt-6 max-w-[500px]">
          <AccountDetails me={me} path="/manage/account" />
        </div>
      </section>
    </>
  );
}
