'use client';

import Link from 'next/link';
import type { HelpChatRow, HelpWatcher, Me } from '@contract';
import { ago } from '@/lib/dates';
import { useLive } from './use-live';
import { doing, useTick } from './use-presence';

const DESK = '/api/manage/help';

/** The librarians' list of chats, with who is looking at which. */
export function ChatList({ me }: { me: Pick<Me, 'id'> }) {
  const { rows: chats, problem } = useLive<HelpChatRow>(`${DESK}/chats`);
  const { rows: watchers = [] } = useLive<HelpWatcher>(`${DESK}/watchers`);
  const others = watchers.filter(({ id }) => id !== me.id);
  const now = useTick(others.length > 0);
  const waiting = chats?.filter(({ status }) => status === 'waiting') ?? [];
  const rest = chats?.filter(({ status }) => status !== 'waiting') ?? [];
  const row = (chat: HelpChatRow) => (
    <ChatRow
      key={chat.id}
      chat={chat}
      {...doing(
        others.filter(({ chatId }) => chatId === chat.id),
        now,
      )}
    />
  );

  if (problem) {
    return (
      <p role="alert" className="problem">
        {problem}
      </p>
    );
  }
  if (!chats) {
    return (
      <div role="status" aria-label="Loading the questions">
        <div className="ghost h-10 w-64" />
        <div className="ghost mt-8 h-24 w-full" />
        <div className="ghost mt-4 h-24 w-full" />
      </div>
    );
  }
  return (
    <>
      <h1 className="text-[34px]" aria-live="polite">
        {waiting.length === 0
          ? 'No questions are waiting'
          : waiting.length === 1
            ? '1 question is waiting'
            : `${waiting.length} questions are waiting`}
      </h1>
      <p className="mt-3 text-[17px] text-slate">
        The help bot answers readers first. What it cannot answer waits here for
        a librarian, and this page keeps itself up to date.
      </p>
      {waiting.length > 0 && (
        <ul className="mt-8 flex flex-col gap-4">{waiting.map(row)}</ul>
      )}
      {rest.length > 0 && (
        <section className="mt-14">
          <h2 className="text-[26px]">Other chats</h2>
          <ul className="mt-5 flex flex-col gap-4">{rest.map(row)}</ul>
        </section>
      )}
    </>
  );
}

function ChatRow({
  chat,
  typing,
  looking,
}: {
  chat: HelpChatRow;
  typing: string | null;
  looking: string | null;
}) {
  const isVoice = chat.lastKind === 'voice';
  return (
    <li className="card relative">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="text-[21px] leading-snug">
          <Link
            href={`/manage/help/${chat.id}`}
            // The whole card opens it.
            className="after:absolute after:inset-0 after:rounded-[8px] hover:text-burgundy"
          >
            <bdi>{chat.readerName}</bdi>
          </Link>
        </h3>
        <p className="text-[15px] text-slate">
          {chat.waitingSince ? (
            <span className="label-note">Asked {ago(chat.waitingSince)}</span>
          ) : (
            chat.lastAt && ago(chat.lastAt)
          )}
        </p>
      </div>
      {chat.lastKind && (
        <p className="mt-1 line-clamp-2 text-[17px] text-slate">
          {chat.lastSender === 'librarian' && 'A librarian: '}
          {isVoice ? 'Voice note' : <bdi>{chat.lastBody}</bdi>}
        </p>
      )}
      {(typing || looking) && (
        <p
          role="status"
          className="mt-2 font-hand text-[18px] leading-snug text-burgundy"
        >
          {typing && <bdi>{typing}… </bdi>}
          {looking && <bdi>{looking}</bdi>}
        </p>
      )}
    </li>
  );
}
