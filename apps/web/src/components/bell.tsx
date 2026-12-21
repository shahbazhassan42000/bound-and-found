'use client';

import Link from 'next/link';
import { type ToggleEvent, useEffect, useRef, useState } from 'react';
import type { ManagedRequest, MyRequest, NotificationFeed } from '@contract';
import { CHANGED, send } from '@/lib/client-api';
import { ago, days, spokenDate } from '@/lib/dates';
import { AnswerButtons, AnswerDialog, type Answering } from './answer-dialog';
import { OverdueLabel } from './date-slip';
import { BellIcon } from './icons';

const A_MINUTE = 60_000;

/** Requests to answer for librarians, and answers for readers. */
export function Bell({ staff }: { staff: boolean }) {
  const [feed, setFeed] = useState<NotificationFeed | null>(null);
  const [answering, setAnswering] = useState<Answering | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const unread = feed?.unread ?? 0;

  useEffect(() => {
    let left = false;
    const load = async () => {
      if (document.hidden) return;
      const next = await send<NotificationFeed>(
        'GET',
        '/api/notifications',
      ).catch(() => null);
      if (next && !left) setFeed(next);
    };
    void load();
    const timer = setInterval(load, A_MINUTE);
    document.addEventListener('visibilitychange', load);
    window.addEventListener(CHANGED, load);
    return () => {
      left = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener(CHANGED, load);
    };
  }, []);

  // Opening the bell is reading it. A librarian's count is different: it only
  // goes down when requests are answered.
  function onToggle(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open' || staff || !feed || unread === 0) return;
    setFeed({ ...feed, unread: 0 });
    fetch('/api/notifications/seen', { method: 'POST' }).catch(() => {});
  }

  const close = () => panel.current?.hidePopover();

  return (
    <>
      <button
        type="button"
        className="bell-button relative rounded-full md:order-last p-1.5 text-slate hover:text-burgundy"
        popoverTarget="bell-panel"
        aria-label={describe(staff, unread)}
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
        className="bell-panel"
        onToggle={onToggle}
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-xl">
            {staff ? 'Requests to answer' : 'Your requests'}
          </h2>
          <Link
            href={staff ? '/manage/requests' : '/profile'}
            className="link text-[15px]"
            onClick={close}
          >
            See them all
          </Link>
        </div>

        {feed && feed.managed.length + feed.mine.length === 0 && (
          <p className="mt-4 text-[17px] text-slate">
            {staff
              ? 'Nothing is waiting for an answer.'
              : 'Nothing yet. Ask for a book and the answer will appear here.'}
          </p>
        )}
        <ul className="mt-2 divide-y divide-mist">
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
          {feed?.mine.map((request) => (
            <li
              key={request.id}
              className={`py-4 pl-3 ${request.unread ? 'border-l-4 border-l-burgundy' : ''}`}
            >
              <Answer request={request} />
            </li>
          ))}
        </ul>
      </div>

      <AnswerDialog answering={answering} onClose={() => setAnswering(null)} />
    </>
  );
}

function describe(staff: boolean, unread: number) {
  if (unread === 0) return 'Notifications';
  if (staff) return `Notifications: ${unread} to answer`;
  return `Notifications: ${unread} new`;
}

function Waiting({ request }: { request: ManagedRequest }) {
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

function Answer({ request }: { request: MyRequest }) {
  const title = <bdi className="text-burgundy">{request.book.title}</bdi>;
  const news = {
    pending: <>You asked for {title}. A librarian will answer soon.</>,
    lent: (
      <>
        {title} is yours until {request.dueAt && spokenDate(request.dueAt)}
      </>
    ),
    declined: <>We could not lend you {title}</>,
    passed_over: <>Sorry, {title} went to a reader who asked before you</>,
    returned: <>You returned {title}. Thank you.</>,
    cancelled: <>You cancelled your request for {title}</>,
  }[request.status];

  return (
    <>
      <p className="text-[17px] leading-snug">{news}</p>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-[15px] text-slate">
        {request.overdue && <OverdueLabel />}
        {ago(request.returnedAt ?? request.respondedAt ?? request.createdAt)}
      </p>
    </>
  );
}
