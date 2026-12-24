import type { Metadata } from 'next';
import Link from 'next/link';
import type { Page, ReaderSummary } from '@contract';
import { ROLES } from '@/components/member-card';
import { Pager, pageOf } from '@/components/pager';
import { Portrait } from '@/components/portrait';
import { Search } from '@/components/search';
import { TrustLabel } from '@/components/trust-label';
import { timeLeft } from '@/lib/dates';
import { oneOf, single, withQuery } from '@/lib/paths';
import { read, requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Readers' };

const PER_PAGE = 30;
const SHOW = { borrowing: 'Have a book', overdue: 'Overdue' };

/** Everyone who borrows, the books they have, and how long they have left. */
export default async function ReadersPage({
  searchParams,
}: PageProps<'/manage/readers'>) {
  await requireStaff();
  const query = await searchParams;
  const q = single(query.q).slice(0, 100);
  const show = oneOf(SHOW, single(query.show));
  const page = pageOf(single(query.page));
  const { items, total } = await read<Page<ReaderSummary>>(
    withQuery('/api/manage/readers', { q, show, page }),
  );

  return (
    <div className="mx-auto w-full max-w-[1000px] px-6 pt-11 pb-28">
      <h1 className="text-[34px]">Readers</h1>
      <div className="mt-8">
        <Search
          path="/manage/readers"
          prompt="Search by a name, an email or a city"
          q={q}
          filter={{ name: 'show', value: show, choices: SHOW }}
        />
      </div>
      {total === 0 && (
        <p className="mt-16 text-center text-[20px]">
          {q
            ? 'No readers like that'
            : show === 'overdue'
              ? 'Nobody is late with a book'
              : show === 'borrowing'
                ? 'Nobody has a book just now'
                : 'Nobody has joined yet'}
        </p>
      )}
      <ul className="mt-10 divide-y divide-mist">
        {items.map((reader) => (
          <Reader key={reader.id} reader={reader} />
        ))}
      </ul>
      <Pager
        page={page}
        total={total}
        perPage={PER_PAGE}
        hrefFor={(next) =>
          withQuery('/manage/readers', { q, show, page: next })
        }
      />
    </div>
  );
}

function Reader({ reader }: { reader: ReaderSummary }) {
  const { tag, role, cityName, borrowed, waiting, loans } = reader;
  return (
    <li className="grid grid-cols-[52px_1fr] items-start gap-x-5 gap-y-4 py-5 text-[17px] md:grid-cols-[52px_1fr_minmax(0,380px)]">
      <Portrait person={reader} className="avatar w-[52px] text-[20px]" />
      <div>
        <h2 className="text-[21px] leading-snug wrap-anywhere">
          <Link href={`/manage/members/${reader.id}`} className="link">
            <bdi>{reader.name}</bdi>
          </Link>{' '}
          {tag && <bdi className="tag">{tag}</bdi>}{' '}
          <TrustLabel trust={reader.trust} />
          {reader.onHold && <span className="label-note">On hold</span>}
        </h2>
        <p className="break-all text-slate">{reader.email}</p>
        <p className="text-slate">
          {[role !== 'reader' && ROLES[role], cityName]
            .filter(Boolean)
            .join(', ')}
        </p>
      </div>
      <div className="col-start-2 md:col-start-3">
        <p>
          {borrowed === 0
            ? 'Has not borrowed a book yet'
            : `Borrowed ${borrowed === 1 ? '1 book' : `${borrowed} books`} so far, and has ${loans.length === 0 ? 'none' : loans.length} now`}
        </p>
        {loans.length > 0 && (
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {loans.map((loan) => (
              <li
                key={loan.requestId}
                className="flex flex-wrap items-baseline justify-between gap-x-5"
              >
                <Link href={`/manage/books/${loan.bookId}`} className="link">
                  <bdi>{loan.title}</bdi>
                </Link>
                <span className={loan.overdue ? 'label-late' : 'text-slate'}>
                  {timeLeft(loan.dueAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {waiting > 0 && (
          <p className="mt-1.5 text-slate">
            {waiting === 1
              ? '1 request to answer'
              : `${waiting} requests to answer`}
          </p>
        )}
      </div>
    </li>
  );
}
