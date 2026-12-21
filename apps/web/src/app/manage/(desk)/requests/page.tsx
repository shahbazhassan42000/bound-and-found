import type { Metadata } from 'next';
import type { ManagedRequest, Page } from '@contract';
import { AnswerRequest } from '@/components/answer-dialog';
import { Cover } from '@/components/cover';
import { Pager, pageOf } from '@/components/pager';
import { Owner, ReaderContact } from '@/components/reader-contact';
import { ago, days } from '@/lib/dates';
import { single, withQuery } from '@/lib/paths';
import { read } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Requests to answer' };

const PER_PAGE = 200;

/** Every unanswered request, by book, with whoever asked first at the top. */
export default async function RequestsPage({
  searchParams,
}: PageProps<'/manage/requests'>) {
  const page = pageOf(single((await searchParams).page));
  const { items, total } = await read<Page<ManagedRequest>>(
    withQuery('/api/manage/requests', { view: 'pending', page }),
  );
  const queues = [...Map.groupBy(items, ({ book }) => book.id).values()];

  return (
    <>
      <h1 className="text-[34px]">
        {total === 0
          ? 'Nothing to answer'
          : total === 1
            ? '1 request to answer'
            : `${total} requests to answer`}
      </h1>
      {total === 0 && (
        <p className="mt-3 text-[17px] text-slate">
          Every reader has had a reply. New requests appear here, and by email
          if you have alerts on.
        </p>
      )}
      <ul className="mt-8 flex flex-col gap-6">
        {queues.map((queue) => (
          <Queue key={queue[0]!.book.id} queue={queue} />
        ))}
      </ul>
      <Pager
        page={page}
        total={total}
        perPage={PER_PAGE}
        hrefFor={(next) => withQuery('/manage/requests', { page: next })}
      />
    </>
  );
}

function Queue({ queue }: { queue: ManagedRequest[] }) {
  const { book } = queue[0]!;
  return (
    <li className="card grid items-start gap-x-7 gap-y-5 sm:grid-cols-[92px_1fr]">
      <Cover book={book} className="w-[92px]" />
      <div>
        <h2 dir="auto" className="text-[23px] leading-snug">
          {book.title}
        </h2>
        {book.author && (
          <p dir="auto" className="text-[17px] text-slate">
            {book.author}
          </p>
        )}
        <p className="mt-1 text-[17px]">
          <Owner book={book} />
        </p>
        <ol className="mt-4 divide-y divide-slate/30 border-t border-slate/30">
          {queue.map((request) => (
            <li
              key={request.id}
              className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 py-4"
            >
              <Asked request={request} />
              <AnswerRequest request={request} />
            </li>
          ))}
        </ol>
      </div>
    </li>
  );
}

function Asked({ request }: { request: ManagedRequest }) {
  const longer = request.requestedDays > request.book.borrowDays;
  return (
    <div className="min-w-[220px] flex-1 text-[17px]">
      <p>
        <ReaderContact reader={request.reader} />
      </p>
      <p className="text-slate">
        Asked {ago(request.createdAt)}, for {days(request.requestedDays)}
        {longer && ` (${request.book.borrowDays} is usual)`}
      </p>
      {request.position !== 1 && (
        <p className="text-slate">
          Number {request.position} in line. Answer whoever asked first before
          this one.
        </p>
      )}
      {request.readerNote && (
        <p
          dir="auto"
          className="mt-2 font-hand text-[19px] leading-snug whitespace-pre-line"
        >
          “{request.readerNote}”
        </p>
      )}
    </div>
  );
}
