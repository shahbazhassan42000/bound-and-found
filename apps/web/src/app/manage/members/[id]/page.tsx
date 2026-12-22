import type { Metadata } from 'next';
import Link from 'next/link';
import type { Loan, Member, Page } from '@contract';
import { LoanHistory } from '@/components/loan-history';
import { MemberCard } from '@/components/member-card';
import { Pager, pageOf } from '@/components/pager';
import { single, withQuery } from '@/lib/paths';
import { read, requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Member' };

const PER_PAGE = 20;

/** Someone's card, and every book they have borrowed. */
export default async function MemberPage({
  params,
  searchParams,
}: PageProps<'/manage/members/[id]'>) {
  const me = await requireStaff();
  const { id } = await params;
  const page = pageOf(single((await searchParams).page));
  const [member, loans] = await Promise.all([
    read<Member>(`/api/manage/members/${encodeURIComponent(id)}`),
    read<Page<Loan>>(withQuery('/api/manage/loans', { reader: id, page })),
  ]);

  return (
    <div className="mx-auto w-full max-w-[748px] px-6 pt-10 pb-28">
      <div className="mb-8 flex flex-wrap justify-between gap-x-6 gap-y-2 text-[17px]">
        <Link href="/manage/readers" className="link">
          Back to all readers
        </Link>
        {me.role === 'admin' && member.role !== 'admin' && (
          <Link
            href={withQuery('/manage/users', { q: member.email })}
            className="link"
          >
            Manage their account
          </Link>
        )}
      </div>
      <MemberCard member={member} heading="h1" />

      <section className="mt-14">
        <h2 className="text-[26px]">Books they have borrowed</h2>
        {loans.total === 0 ? (
          <p className="mt-2 text-[17px] text-slate">None yet.</p>
        ) : (
          <div className="mt-5">
            <LoanHistory loans={loans.items} of="reader" />
          </div>
        )}
        <Pager
          page={page}
          total={loans.total}
          perPage={PER_PAGE}
          hrefFor={(next) =>
            withQuery(`/manage/members/${member.id}`, { page: next })
          }
        />
      </section>
    </div>
  );
}
