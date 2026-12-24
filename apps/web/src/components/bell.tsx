'use client';

import Link from 'next/link';
import {
  type ReactNode,
  type ToggleEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  BookOffer,
  ManagedOffer,
  ManagedRequest,
  MyRequest,
  NotificationFeed,
  WaitingQuestion,
  WatchedBook,
} from '@contract';
import { CHANGED, CHAT_CHANGED, send } from '@/lib/client-api';
import { ago, days, spokenDate, spokenDay } from '@/lib/dates';
import { kindOf } from '@/lib/requests';
import { AnswerButtons, AnswerDialog, type Answering } from './answer-dialog';
import { DeclineOfferDialog, OfferButtons } from './answer-offer';
import { OverdueLabel } from './date-slip';
import { BellIcon } from './icons';

const A_MINUTE = 60_000;

/** Requests to answer at the desk, and answers for readers. */
export function Bell({ atDesk }: { atDesk: boolean }) {
  const [feed, setFeed] = useState<NotificationFeed | null>(null);
  const [answering, setAnswering] = useState<Answering | null>(null);
  const [declining, setDeclining] = useState<ManagedOffer | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const unread = feed?.unread ?? 0;

  useEffect(() => {
    let left = false;
    const load = async () => {
      if (document.hidden) return;
      const next = await send<NotificationFeed>(
        'GET',
        atDesk ? '/api/notifications' : '/api/notifications?as=reader',
      ).catch(() => null);
      if (next && !left) setFeed(next);
    };
    void load();
    const timer = setInterval(load, A_MINUTE);
    document.addEventListener('visibilitychange', load);
    window.addEventListener(CHANGED, load);
    window.addEventListener(CHAT_CHANGED, load);
    return () => {
      left = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener(CHANGED, load);
      window.removeEventListener(CHAT_CHANGED, load);
    };
  }, [atDesk]);

  // Opening the bell is reading it. The count at the desk is different: it only
  // goes down when requests are answered.
  function onToggle(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open' || atDesk || !feed || unread === 0) return;
    setFeed({ ...feed, unread: 0 });
    fetch('/api/notifications/seen', { method: 'POST' }).catch(() => {});
  }

  const close = () => panel.current?.hidePopover();

  return (
    <>
      <button
        type="button"
        className="relative rounded-full p-1.5 text-slate hover:text-burgundy"
        popoverTarget="bell-panel"
        aria-label={describe(atDesk, unread)}
      >
        <BellIcon className="size-7" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-1 min-w-[22px] rounded-full bg-burgundy px-1.5 text-center text-[14px] leading-[22px] text-paper">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      <div
        ref={panel}
        id="bell-panel"
        popover="auto"
        className="drop w-[410px]"
        onToggle={onToggle}
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-xl">
            {atDesk ? 'Requests to answer' : 'Your requests'}
          </h2>
          <Link
            href={atDesk ? '/manage/requests' : '/requests'}
            className="link text-[15px]"
            onClick={close}
          >
            See them all
          </Link>
        </div>

        {feed &&
          feed.disputes === 0 &&
          !feed.reply &&
          [
            feed.questions,
            feed.managed,
            feed.offered,
            feed.mine,
            feed.back,
            feed.offers,
          ].every(isEmpty) && (
            <p className="mt-4 text-[17px] text-slate">
              {atDesk
                ? 'Nothing is waiting for an answer.'
                : 'Nothing yet. Ask for a book and the answer will appear here.'}
            </p>
          )}
        <ul className="mt-2 divide-y divide-mist">
          {feed?.questions.map((question) => (
            <li key={`question-${question.chatId}`} className="py-4">
              <Asked question={question} onOpen={close} />
            </li>
          ))}
          {feed?.reply && (
            <News unread={feed.reply.unread}>
              <p className="text-[17px] leading-snug">
                <bdi>{feed.reply.librarianName ?? 'A librarian'}</bdi> answered
                your question.{' '}
                <Link href="/help#chat" className="link" onClick={close}>
                  Open the chat
                </Link>
              </p>
              <p className="mt-1 text-[15px] text-slate">
                {ago(feed.reply.at)}
              </p>
            </News>
          )}
          {feed?.managed.map((request) => (
            <li key={request.id} className="flex flex-col gap-3 py-4">
              <Waiting request={request} />
              <AnswerButtons
                request={request}
                onAnswer={(next) => {
                  close();
                  setAnswering(next);
                }}
              />
            </li>
          ))}
          {feed?.offered.map((offer) => (
            <li key={`offer-${offer.id}`} className="flex flex-col gap-3 py-4">
              <WantsToLend offer={offer} />
              <OfferButtons
                offer={offer}
                onOpen={close}
                onDecline={(next) => {
                  close();
                  setDeclining(next);
                }}
              />
            </li>
          ))}
          {feed && feed.disputes > 0 && (
            <li className="py-4 text-[17px] leading-snug">
              {feed.disputes === 1
                ? 'An owner disagrees with how we wrote their book came back.'
                : `${feed.disputes} owners disagree with how we wrote their books came back.`}{' '}
              <Link
                href="/manage/requests#disputes"
                className="link"
                onClick={close}
              >
                Look again
              </Link>
            </li>
          )}
          {feed?.back.map((watched) => (
            <News key={`back-${watched.book.id}`} unread={watched.unread}>
              <Back watched={watched} onOpen={close} />
            </News>
          ))}
          {feed?.offers.map((offer) => (
            <News key={`offer-${offer.id}`} unread={offer.unread}>
              <Offered offer={offer} onOpen={close} />
            </News>
          ))}
          {feed?.mine.map((request) => (
            <News key={request.id} unread={request.unread}>
              <Answer request={request} />
            </News>
          ))}
        </ul>
      </div>

      <AnswerDialog answering={answering} onClose={() => setAnswering(null)} />
      <DeclineOfferDialog
        offer={declining}
        onClose={() => setDeclining(null)}
      />
    </>
  );
}

const isEmpty = (list: unknown[]) => list.length === 0;

const News = ({
  unread,
  children,
}: {
  unread: boolean;
  children: ReactNode;
}) => (
  <li className={`py-4 pl-3 ${unread ? 'border-l-4 border-l-burgundy' : ''}`}>
    {children}
  </li>
);

function describe(atDesk: boolean, unread: number) {
  if (unread === 0) return 'Notifications';
  if (atDesk) return `Notifications: ${unread} to answer`;
  return `Notifications: ${unread} new`;
}

function Waiting({ request }: { request: ManagedRequest }) {
  const kind = kindOf(request);
  if (kind === 'given-back') return <SaysBack request={request} />;
  if (kind === 'more-time') return <WantsLonger request={request} />;
  return (
    <div>
      <p className="text-[17px] leading-snug">
        <bdi>{request.reader.name}</bdi> would like to borrow{' '}
        <bdi className="text-burgundy">{request.book.title}</bdi> for{' '}
        {days(request.requestedDays)}
      </p>
      <p className="mt-1 text-[15px] text-slate">
        Asked {ago(request.createdAt)}
        {request.position !== 1 && ', after another reader'}
      </p>
    </div>
  );
}

/** A question the help bot had no answer to. */
function Asked({
  question,
  onOpen,
}: {
  question: WaitingQuestion;
  onOpen: () => void;
}) {
  return (
    <>
      <p className="text-[17px] leading-snug">
        <bdi>{question.readerName}</bdi>{' '}
        {question.text ? (
          <>
            asks: <bdi className="line-clamp-3">{question.text}</bdi>
          </>
        ) : (
          'sent a voice note'
        )}
      </p>
      <p className="mt-1 text-[15px] text-slate">
        {ago(question.since)}.{' '}
        <Link
          href={`/manage/help/${question.chatId}`}
          className="link"
          onClick={onOpen}
        >
          Answer
        </Link>
      </p>
    </>
  );
}

function WantsLonger({ request }: { request: ManagedRequest }) {
  const { reader, book, dueAt, moreTime } = request;
  return (
    <div>
      <p className="text-[17px] leading-snug">
        <bdi>{reader.name}</bdi> would like to keep{' '}
        <bdi className="text-burgundy">{book.title}</bdi> until{' '}
        {moreTime && spokenDate(moreTime.until)}
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-[15px] text-slate">
        {request.overdue && <OverdueLabel />}
        Asked {moreTime && ago(moreTime.askedAt)}, due{' '}
        {dueAt && spokenDate(dueAt)}
      </p>
    </div>
  );
}

function SaysBack({ request }: { request: ManagedRequest }) {
  const { reader, book, dueAt, givenBack } = request;
  if (!givenBack) return null;
  return (
    <div>
      <p className="text-[17px] leading-snug">
        <bdi>{reader.name}</bdi> says{' '}
        <bdi className="text-burgundy">{book.title}</bdi> went back to{' '}
        <bdi>{book.ownerName}</bdi> on {spokenDay(givenBack.on)}
      </p>
      <p className="mt-1 text-[15px] text-slate">
        Told us {ago(givenBack.saidAt)}, due {dueAt && spokenDate(dueAt)}
      </p>
    </div>
  );
}

function WantsToLend({ offer }: { offer: ManagedOffer }) {
  return (
    <div>
      <p className="text-[17px] leading-snug">
        <bdi>{offer.reader.name}</bdi> would like to lend{' '}
        <bdi className="text-burgundy">{offer.title}</bdi> to readers in{' '}
        <bdi>{offer.city}</bdi>
      </p>
      <p className="mt-1 text-[15px] text-slate">
        Offered {ago(offer.offeredAt)}
      </p>
    </div>
  );
}

/** A book of their own they offered, and what came of it. */
function Offered({ offer, onOpen }: { offer: BookOffer; onOpen: () => void }) {
  const title = <bdi className="text-burgundy">{offer.title}</bdi>;
  const { book } = offer;
  return (
    <>
      <p className="text-[17px] leading-snug">
        {offer.status === 'pending' && (
          <>You offered to lend {title}. A librarian will answer soon.</>
        )}
        {offer.status === 'listed' && (
          <>
            {title} is on the shelf. Thank you for lending it.{' '}
            {book && !book.removed && (
              <Link
                href={`/books/${book.id}`}
                className="link"
                onClick={onOpen}
              >
                See it
              </Link>
            )}
          </>
        )}
        {offer.status === 'declined' && (
          <>
            We could not put {title} on the shelf.{' '}
            {offer.librarianNote && (
              <Link href="/requests#offers" className="link" onClick={onOpen}>
                See why
              </Link>
            )}
          </>
        )}
      </p>
      <p className="mt-1 text-[15px] text-slate">
        {ago(offer.answeredAt ?? offer.offeredAt)}
      </p>
    </>
  );
}

function Back({
  watched: { book, toldAt },
  onOpen,
}: {
  watched: WatchedBook;
  onOpen: () => void;
}) {
  return (
    <>
      <p className="text-[17px] leading-snug">
        <bdi className="text-burgundy">{book.title}</bdi> is back on the shelf.{' '}
        <Link href={`/books/${book.id}`} className="link" onClick={onOpen}>
          Ask for it
        </Link>
      </p>
      <p className="mt-1 text-[15px] text-slate">{toldAt && ago(toldAt)}</p>
    </>
  );
}

function Answer({ request }: { request: MyRequest }) {
  const { moreTime, givenBack } = request;
  const title = <bdi className="text-burgundy">{request.book.title}</bdi>;
  const news = {
    pending: <>You asked for {title}. A librarian will answer soon.</>,
    lent: <Loan request={request} title={title} />,
    declined: <>We could not lend you {title}</>,
    passed_over: <>Sorry, {title} went to a reader who asked before you</>,
    returned:
      givenBack?.status === 'confirmed' ? (
        <>We checked, and {title} is back. Thank you.</>
      ) : (
        <>You returned {title}. Thank you.</>
      ),
    cancelled: <>You cancelled your request for {title}</>,
  }[request.status];

  return (
    <>
      <p className="text-[17px] leading-snug">{news}</p>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-[15px] text-slate">
        {request.overdue && givenBack?.status !== 'pending' && <OverdueLabel />}
        {ago(
          latest(
            request.createdAt,
            request.respondedAt,
            request.returnedAt,
            moreTime?.askedAt,
            moreTime?.answeredAt,
            givenBack?.saidAt,
            givenBack?.answeredAt,
          ),
        )}
      </p>
    </>
  );
}

/** The last thing that happened. */
const latest = (first: string, ...rest: (string | null | undefined)[]) =>
  rest.reduce<string>(
    (last, next) => (next && Date.parse(next) > Date.parse(last) ? next : last),
    first,
  );

/** A book the reader has, and whether they can keep it longer. */
function Loan({ request, title }: { request: MyRequest; title: ReactNode }) {
  const { overdue, moreTime, givenBack } = request;
  const dueOn = request.dueAt && spokenDate(request.dueAt);
  const stillDue = `It ${overdue ? 'was' : 'is still'} due on ${dueOn}.`;
  if (givenBack?.status === 'pending') {
    return (
      <>
        You told us {title} went back on {spokenDay(givenBack.on)}. A librarian
        will check soon.
      </>
    );
  }
  // Unless they have asked for more time since.
  if (
    givenBack?.status === 'declined' &&
    !(moreTime && moreTime.askedAt > givenBack.saidAt)
  ) {
    return (
      <>
        A librarian could not confirm that {title} is back. {stillDue}
      </>
    );
  }
  switch (moreTime?.status) {
    case 'pending':
      return (
        <>
          You asked for more time with {title}. {stillDue}
        </>
      );
    case 'declined':
      return (
        <>
          We could not give you more time with {title}. {stillDue}
        </>
      );
    default:
      if (overdue) {
        return (
          <>
            {title} was due on {dueOn}
          </>
        );
      }
      return moreTime ? (
        <>
          You can keep {title} until {dueOn}
        </>
      ) : (
        <>
          {title} is yours until {dueOn}
        </>
      );
  }
}
