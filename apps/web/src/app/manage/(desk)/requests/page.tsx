import type { Metadata } from 'next';
import type { ManagedRequest, Page } from '@contract';
import { AnswerRequest } from '@/components/answer-dialog';
import { Cover } from '@/components/cover';
import { OverdueLabel } from '@/components/date-slip';
import { Pager, pageOf } from '@/components/pager';
import {
  Owner,
  ReaderContact,
  WaitingForIt,
} from '@/components/reader-contact';
import { ago, days, spokenDate, spokenDay } from '@/lib/dates';
import { single, withQuery } from '@/lib/paths';
import { kindOf } from '@/lib/requests';
import { read } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Requests to answer' };

const PER_PAGE = 200;

/**
 * Every unanswered request, by book, with whoever asked first at the top. Some
 * are for more time with a book the reader already has, and some are readers
 * saying they gave a book back.
 */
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
              {
                {
                  book: <Asked request={request} />,
                  'more-time': <AskedForLonger request={request} />,
                  'given-back': <SaysBack request={request} />,
                }[kindOf(request)]
              }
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
      <ReaderNote note={request.readerNote} />
    </div>
  );
}

function AskedForLonger({ request }: { request: ManagedRequest }) {
  const { reader, dueAt, moreTime, firstDueAt, watchers } = request;
  return (
    <div className="min-w-[220px] flex-1 text-[17px]">
      <p>
        <ReaderContact reader={reader} />
      </p>
      {moreTime && (
        <p>
          Asked {ago(moreTime.askedAt)} to keep it until{' '}
          {spokenDate(moreTime.until)}
        </p>
      )}
      {dueAt && (
        <p className="text-slate">
          {request.overdue ? (
            <>
              <OverdueLabel /> It was due on {spokenDate(dueAt)}
            </>
          ) : (
            `It is due back on ${spokenDate(dueAt)}`
          )}
        </p>
      )}
      {firstDueAt && (
        <p className="text-slate">
          They have had more time before. It was first due on{' '}
          {spokenDate(firstDueAt)}.
        </p>
      )}
      <WaitingForIt watchers={watchers} className="text-slate" />
      <ReaderNote note={moreTime?.readerNote ?? null} />
    </div>
  );
}

function SaysBack({ request }: { request: ManagedRequest }) {
  const { reader, dueAt, givenBack, watchers } = request;
  return (
    <div className="min-w-[220px] flex-1 text-[17px]">
      <p>
        <ReaderContact reader={reader} />
      </p>
      {givenBack && (
        <p>
          Says it went back on {spokenDay(givenBack.on)}. Told us{' '}
          {ago(givenBack.saidAt)}.
        </p>
      )}
      {dueAt && (
        <p className="text-slate">
          It {request.overdue ? 'was' : 'is'} due back on {spokenDate(dueAt)}
        </p>
      )}
      <WaitingForIt watchers={watchers} className="text-slate" />
    </div>
  );
}

const ReaderNote = ({ note }: { note: string | null }) =>
  note && (
    <p
      dir="auto"
      className="mt-2 font-hand text-[19px] leading-snug whitespace-pre-line"
    >
      “{note}”
    </p>
  );
