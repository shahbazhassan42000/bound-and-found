import type { Metadata } from 'next';
import Link from 'next/link';
import type { Librarian } from '@contract';
import { AccountStanding } from '@/components/account-standing';
import { ConfirmButton } from '@/components/confirm-button';
import { read, requireAdmin } from '@/lib/server-api';
import { InviteForm, SendAgain } from './invite-form';

export const metadata: Metadata = { title: 'Librarians' };

export default async function LibrariansPage() {
  await requireAdmin();
  const librarians = await read<Librarian[]>('/api/manage/librarians');
  return (
    <>
      <h1 className="text-[34px]">Librarians</h1>
      <p className="mt-3 text-[17px] text-slate">
        They can add books and answer requests. Only an admin can add or remove
        a librarian.
      </p>
      <ul className="mt-7 divide-y divide-mist">
        {librarians.map((person) => (
          <li
            key={person.id}
            className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4 text-[17px]"
          >
            <div>
              <h2 className="text-[20px] leading-snug">
                <Link href={`/manage/members/${person.id}`} className="link">
                  <bdi>{person.name}</bdi>
                </Link>{' '}
                {person.tag && <bdi className="tag">{person.tag}</bdi>}
              </h2>
              <p className="text-slate">{person.email}</p>
              <AccountStanding status={person.status} />
            </div>
            {person.role === 'admin' ? (
              <span className="text-slate">Admin</span>
            ) : (
              <div className="flex flex-wrap items-center gap-5">
                {(person.status === 'invited' ||
                  person.status === 'unconfirmed') && (
                  <SendAgain id={person.id} />
                )}
                <ConfirmButton
                  label="Remove"
                  question={`Remove ${person.name} as a librarian?`}
                  yes="Remove them"
                  no="Keep them"
                  method="DELETE"
                  path={`/api/manage/librarians/${person.id}`}
                >
                  They can no longer add books or answer requests. Books they
                  added stay.
                </ConfirmButton>
              </div>
            )}
          </li>
        ))}
      </ul>
      <section className="mt-12 border-t-2 border-burgundy pt-9">
        <h2 className="text-[26px]">Add a librarian</h2>
        <p className="mt-2 mb-7 text-[17px] text-slate">
          We email them a link to set their own password.
        </p>
        <InviteForm />
      </section>
    </>
  );
}
