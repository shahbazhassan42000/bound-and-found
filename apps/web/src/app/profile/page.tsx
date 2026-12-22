import type { Metadata } from 'next';
import Link from 'next/link';
import type { MyRequest } from '@contract';
import { MyAccount } from '@/components/my-account';
import { read, requireSignedIn } from '@/lib/server-api';

export const metadata: Metadata = { title: 'My profile' };

export default async function ProfilePage({
  searchParams,
}: PageProps<'/profile'>) {
  const me = await requireSignedIn('/profile');
  const requests = await read<MyRequest[]>('/api/requests');
  return (
    <div className="mx-auto w-full max-w-[748px] px-6 pt-11 pb-28">
      <MyAccount me={me} path="/profile" from={await searchParams} heading="h1">
        <section className="card mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-[17px]">
          <div>
            <h2 className="text-[21px]">My requests</h2>
            <p>{summary(requests)}</p>
          </div>
          <Link href="/requests" className="btn btn-outline">
            See my requests
          </Link>
        </section>
      </MyAccount>
    </div>
  );
}

function summary(requests: MyRequest[]): string {
  const count = (status: MyRequest['status']) =>
    requests.filter((request) => request.status === status).length;
  const [lent, pending] = [count('lent'), count('pending')];
  if (requests.length === 0) return 'You have not asked for a book yet.';
  const having =
    lent === 0
      ? 'You have no books just now'
      : lent === 1
        ? 'You have 1 book now'
        : `You have ${lent} books now`;
  const waiting =
    pending === 0
      ? ''
      : pending === 1
        ? ', and 1 request is waiting for an answer'
        : `, and ${pending} requests are waiting for an answer`;
  return `${having}${waiting}.`;
}
