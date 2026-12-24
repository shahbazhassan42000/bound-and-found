import type { Metadata } from 'next';
import type { Loan, ManagedOffer, ManagedRequest, Page } from '@contract';
import { AnswerRequest } from '@/components/answer-dialog';
import { AnswerOffer } from '@/components/answer-offer';
import { Cover } from '@/components/cover';
import { OverdueLabel } from '@/components/date-slip';
import { LoanHistory } from '@/components/loan-history';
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
 * saying they gave a book back. Below them, books readers would like to lend, and
 * owners who say a book did not come back as we wrote.
 */
export default async function RequestsPage({
  searchParams,
}: PageProps<'/manage/requests'>) {
  const page = pageOf(single((await searchParams).page));
  const [{ items, total }, offers, disputes] = await Promise.all([
    read<Page<ManagedRequest>>(
      withQuery('/api/manage/requests', { view: 'pending', page }),
    ),
    read<ManagedOffer[]>('/api/manage/offers'),
    read<Page<Loan>>('/api/manage/loans?disputed=true'),
  ]);
  const queues = [...Map.groupBy(items, ({ book }) => book.id).values()];
  const waiting = total + offers.length + disputes.total;

  return (
    <>
      <h1 className="text-[34px]">
        {waiting === 0
          ? 'Nothing to answer'
          : waiting === 1
            ? '1 request to answer'
            : `${waiting} requests to answer`}
      </h1>
      {waiting === 0 && (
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
      {offers.length > 0 && (
        <section id="offers" className="mt-14 scroll-mt-8">
          <h2 className="text-[26px]">Books readers would like to lend</h2>
          <p className="mt-2 text-[17px] text-slate">
            Put one on the shelf with the usual book form, filled in from the
            offer. We email the reader either way.
          </p>
          <ul className="mt-6 flex flex-col gap-6">
            {offers.map((offer) => (
              <Offer key={offer.id} offer={offer} />
            ))}
          </ul>
        </section>
      )}
      {disputes.total > 0 && (
        <section id="disputes" className="mt-14 scroll-mt-8">
          <h2 className="text-[26px]">Owners who disagree with a remark</h2>
          <p className="mt-2 mb-6 text-[17px] text-slate">
            They say their book did not come back as we wrote. Check with them,
            then look at the remark again. Saving it, changed or not, answers
            them.
          </p>
          <LoanHistory loans={disputes.items} of="all" />
        </section>
      )}
    </>
  );
}

function Offer({ offer }: { offer: ManagedOffer }) {
  return (
    <li className="card grid items-start gap-x-7 gap-y-5 sm:grid-cols-[92px_1fr]">
      <Cover book={{ ...offer, coverUrl: null }} className="w-[92px]" />
      <div className="text-[17px]">
        <h3 dir="auto" className="text-[23px] leading-snug">
          {offer.title}
        </h3>
        {offer.author && (
          <p dir="auto" className="text-slate">
            {offer.author}
          </p>
        )}
        <p className="mt-3">
          <ReaderContact reader={offer.reader} />
        </p>
        <p className="text-slate">
          Offered {ago(offer.offeredAt)}, to lend in <bdi>{offer.city}</bdi> for{' '}
          {days(offer.borrowDays)}
          {offer.trustedOnly && ', to trusted readers only'}
        </p>
        {offer.contact && (
          <p className="text-slate">
            Borrowers can reach them at <bdi>{offer.contact}</bdi>
          </p>
        )}
        <ReaderNote note={offer.readerNote} />
        <div className="mt-4">
          <AnswerOffer offer={offer} />
        </div>
      </div>
    </li>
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
