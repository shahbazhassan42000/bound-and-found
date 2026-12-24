import type { Metadata } from 'next';
import type { Page, PastRequest } from '@contract';
import { Cover } from '@/components/cover';
import { Pager, pageOf } from '@/components/pager';
import { fullDate } from '@/lib/dates';
import { single, withQuery } from '@/lib/paths';
import { read } from '@/lib/server-api';
import { CONDITION, PUT_RIGHT } from '@/lib/trust';

export const metadata: Metadata = { title: 'History' };

const PER_PAGE = 30;

export default async function HistoryPage({
  searchParams,
}: PageProps<'/manage/history'>) {
  const page = pageOf(single((await searchParams).page));
  const { items, total } = await read<Page<PastRequest>>(
    withQuery('/api/manage/requests', { view: 'history', page }),
  );

  return (
    <>
      <h1 className="text-[34px]">History</h1>
      {total === 0 && (
        <p className="mt-3 text-[17px] text-slate">
          Returned books and closed requests are kept here.
        </p>
      )}
      <ul className="mt-6 divide-y divide-mist">
        {items.map((request) => (
          <li
            key={request.id}
            className="grid grid-cols-[48px_1fr] items-start gap-x-5 py-5 text-[17px]"
          >
            <Cover book={request.book} className="w-[48px]" />
            <div>
              <h2 dir="auto" className="text-[19px] leading-snug">
                {request.book.title}
              </h2>
              <p className="mt-1">
                <Outcome request={request} />
              </p>
              {request.review && (
                <p className="mt-1 text-slate">
                  {CONDITION[request.review.condition]}
                  {request.review.note && (
                    <>
                      : “<bdi>{request.review.note}</bdi>”
                    </>
                  )}
                  {request.review.settled &&
                    `. Put right: ${PUT_RIGHT[request.review.settled.as]}`}
                </p>
              )}
              {request.librarianNote && (
                <p dir="auto" className="mt-1 font-hand text-[18px] text-slate">
                  “{request.librarianNote}”
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Pager
        page={page}
        total={total}
        perPage={PER_PAGE}
        hrefFor={(next) => withQuery('/manage/history', { page: next })}
      />
    </>
  );
}

function Outcome({ request }: { request: PastRequest }) {
  const reader = <bdi>{request.reader?.name ?? 'A former member'}</bdi>;
  const librarian = <bdi>{request.respondedByName ?? 'A librarian'}</bdi>;
  const answered = request.respondedAt && fullDate(request.respondedAt);
  switch (request.status) {
    case 'returned':
      return (
        <>
          {reader} borrowed it on {answered} and{' '}
          {request.review?.condition === 'lost' ? 'lost it. Marked' : 'returned it'}
          {request.returnedAt && ` on ${fullDate(request.returnedAt)}`}. Lent by{' '}
          {librarian}.
        </>
      );
    case 'declined':
      return (
        <>
          {librarian} declined {reader}’s request on {answered}
        </>
      );
    case 'passed_over':
      return (
        <>
          {reader} missed it on {answered}, because another reader had asked
          first
        </>
      );
    default:
      return (
        <>
          {reader} cancelled their request on {answered}
        </>
      );
  }
}
