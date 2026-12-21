import type { Metadata } from 'next';
import type { ManagedRequest, Page } from '@contract';
import { ConfirmButton } from '@/components/confirm-button';
import { Cover } from '@/components/cover';
import { DateSlip, OverdueLabel } from '@/components/date-slip';
import { Pager, pageOf } from '@/components/pager';
import { Owner, ReaderContact } from '@/components/reader-contact';
import { single, withQuery } from '@/lib/paths';
import { read } from '@/lib/server-api';

export const metadata: Metadata = { title: 'On loan' };

const PER_PAGE = 200;

/** Every book that is out, with the ones due soonest at the top. */
export default async function LoansPage({
  searchParams,
}: PageProps<'/manage/loans'>) {
  const page = pageOf(single((await searchParams).page));
  const { items, total } = await read<Page<ManagedRequest>>(
    withQuery('/api/manage/requests', { view: 'loans', page }),
  );

  return (
    <>
      <h1 className="text-[34px]">
        {total === 0
          ? 'No books on loan'
          : total === 1
            ? '1 book on loan'
            : `${total} books on loan`}
      </h1>
      {total === 0 && (
        <p className="mt-3 text-[17px] text-slate">
          Books appear here once you accept a request.
        </p>
      )}
      <ul className="mt-8 flex flex-col gap-6">
        {items.map((loan) => (
          <Loan key={loan.id} loan={loan} />
        ))}
      </ul>
      <Pager
        page={page}
        total={total}
        perPage={PER_PAGE}
        hrefFor={(next) => withQuery('/manage/loans', { page: next })}
      />
    </>
  );
}

function Loan({ loan }: { loan: ManagedRequest }) {
  const { book } = loan;
  return (
    <li className="card grid items-center gap-x-7 gap-y-5 sm:grid-cols-[92px_1fr_auto]">
      <Cover book={book} className="w-[92px]" />
      <div className="text-[17px]">
        {loan.overdue && <OverdueLabel />}
        <h2 dir="auto" className="text-[23px] leading-snug">
          {book.title}
        </h2>
        <p className="mt-1">
          With <ReaderContact reader={loan.reader} />
        </p>
        <p className="mt-1 text-slate">
          <Owner book={book} />
        </p>
        {loan.respondedByName && (
          <p className="mt-1 text-slate">
            Lent by <bdi>{loan.respondedByName}</bdi>
          </p>
        )}
        {loan.librarianNote && (
          <p dir="auto" className="mt-2 font-hand text-[19px] leading-snug">
            “{loan.librarianNote}”
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-5 sm:flex-col">
        {loan.dueAt && <DateSlip dueAt={loan.dueAt} overdue={loan.overdue} />}
        <ConfirmButton
          label="Mark as returned"
          className="btn btn-outline"
          question={`Is ${book.title} back?`}
          yes="Yes, it is back"
          no="Not yet"
          method="POST"
          path={`/api/manage/requests/${loan.id}/return`}
        >
          It goes back on the shelf, and other readers can ask for it.
        </ConfirmButton>
      </div>
    </li>
  );
}
