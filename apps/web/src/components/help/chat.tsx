'use client';

import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { HelpMessage, HelpPerson, Me } from '@contract';
import { CHAT_CHANGED, send } from '@/lib/client-api';
import { chatDay, timeOfDay } from '@/lib/dates';
import { useAction } from '@/lib/use-action';
import { FormProblem } from '../form';
import { Composer } from './composer';
import { useLive } from './use-live';
import { doing, listed, usePresence, useTick } from './use-presence';
import { VoiceNote } from './voice-note';

interface Props {
  /** Where in the API this chat is: a reader's own, or one at the desk. */
  base: string;
  me: Pick<Me, 'id'>;
  /** Librarians see a reader's side of it, and can teach the bot from it. */
  atDesk?: boolean;
  /** What to show before anything has been said. */
  empty: ReactNode;
  /** Something to do with a librarian's written answer. */
  onTeach?: (question: string, answer: string) => void;
  /** Between the messages and where the next one is typed. */
  children?: (people: readonly HelpPerson[]) => ReactNode;
  className?: string;
}

/** A conversation that keeps itself up to date, for everyone in it. */
export function Chat({
  base,
  me,
  atDesk = false,
  empty,
  onTeach,
  children,
  className = '',
}: Props) {
  const { rows: newestFirst, problem } = useLive<HelpMessage>(
    `${base}/messages`,
  );
  const { rows: people = [] } = useLive<HelpPerson>(`${base}/people`);
  const messages = useMemo(() => newestFirst?.toReversed(), [newestFirst]);
  const newest = newestFirst?.[0]?.id ?? 0;
  const onTyping = usePresence(`${base}/presence`, newest);

  const others = people.filter(({ id }) => id !== null && id !== me.id);
  const now = useTick(others.some(({ seenAt }) => seenAt !== null));
  const { typing, looking } = doing(others, now);

  // The bell counts what is still to answer, and hears nothing from the chat.
  const status = people[0]?.status;
  useEffect(() => {
    if (status) window.dispatchEvent(new Event(CHAT_CHANGED));
  }, [status, newest]);

  const list = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const last = newestFirst?.[0];
  const mine = last?.authorId === me.id;
  // Keeps to the newest message, unless they went back to read older ones.
  useEffect(() => {
    const box = list.current;
    if (box && (atEnd.current || mine)) box.scrollTop = box.scrollHeight;
  }, [newest, mine, typing]);

  if (problem) {
    return (
      <p role="alert" className={`problem py-6 ${className}`}>
        {problem}
      </p>
    );
  }
  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div
        ref={list}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-4"
        // Can be scrolled with the keyboard.
        tabIndex={0}
        role="log"
        aria-label="Messages"
        onScroll={({ currentTarget: box }) => {
          atEnd.current =
            box.scrollHeight - box.scrollTop - box.clientHeight < 80;
        }}
      >
        {!messages && <Loading />}
        {messages?.length === 0 && empty}
        <ol className="flex flex-col gap-3">
          {messages?.map((message, index) => {
            const before = messages[index - 1];
            const after = messages[index + 1];
            const day = chatDay(message.sentAt);
            return (
              <li key={message.id} className="flex flex-col gap-3">
                {(!before || chatDay(before.sentAt) !== day) && (
                  <p className="text-center text-[15px] text-slate">{day}</p>
                )}
                <Message
                  message={message}
                  isMine={message.authorId === me.id}
                  atDesk={atDesk}
                  canAnswer={!atDesk}
                  base={base}
                  onTeach={
                    onTeach &&
                    message.sender === 'librarian' &&
                    message.kind === 'text'
                      ? () =>
                          onTeach(
                            questionBefore(messages, index),
                            message.body ?? '',
                          )
                      : undefined
                  }
                />
                <SeenBy
                  names={others
                    .filter(
                      ({ id, readId }) =>
                        id !== message.authorId &&
                        readId !== null &&
                        readId >= message.id &&
                        (!after || readId < after.id),
                    )
                    .flatMap(({ name }) => name ?? [])}
                />
              </li>
            );
          })}
        </ol>
      </div>
      <p
        role="status"
        className="min-h-[26px] font-hand text-[17px] leading-[26px] text-slate"
      >
        {typing && (
          <span className="text-burgundy">
            <bdi>{typing}</bdi>…{' '}
          </span>
        )}
        {looking && <bdi>{looking}</bdi>}
      </p>
      {children?.(people)}
      <Composer
        base={base}
        label={atDesk ? 'Write an answer' : 'Ask a question'}
        onTyping={onTyping}
      />
    </div>
  );
}

/** The last thing the reader wrote before an answer. */
const questionBefore = (messages: readonly HelpMessage[], index: number) =>
  messages
    .slice(0, index)
    .findLast(({ sender, kind }) => sender === 'reader' && kind === 'text')
    ?.body ?? '';

const Loading = () => (
  <div role="status" aria-label="Loading the messages">
    <div className="ghost h-14 w-3/5" />
    <div className="ghost mt-4 ml-auto h-10 w-2/5" />
  </div>
);

const SeenBy = ({ names }: { names: string[] }) =>
  names.length > 0 && (
    <p className="-mt-2 text-right text-[14px] text-slate">
      Seen by <bdi>{listed(names)}</bdi>
    </p>
  );

function nameOf({ sender, authorName }: HelpMessage) {
  if (sender === 'bot') return 'The help bot';
  return authorName ?? (sender === 'librarian' ? 'A librarian' : 'A reader');
}

function Message({
  message,
  isMine,
  atDesk,
  canAnswer,
  base,
  onTeach,
}: {
  message: HelpMessage;
  isMine: boolean;
  atDesk: boolean;
  /** Whether this is the reader the bot is asking. */
  canAnswer: boolean;
  base: string;
  onTeach?: () => void;
}) {
  const from = nameOf(message);
  // At the desk, every librarian is on the same side as the one looking.
  const onRight = atDesk ? message.sender === 'librarian' : isMine;
  return (
    <div className={`max-w-[88%] ${onRight ? 'self-end' : 'self-start'}`}>
      <p
        className={`mb-1 text-[14px] text-slate ${onRight ? 'text-right' : ''}`}
      >
        <bdi>{isMine ? 'You' : from}</bdi>
        {', '}
        <time dateTime={new Date(message.sentAt).toISOString()}>
          {timeOfDay(message.sentAt)}
        </time>
      </p>
      <div
        className={`rounded-[15px] px-4 py-2.5 text-[17px] leading-snug ${
          onRight
            ? 'rounded-tr-[4px] bg-burgundy text-paper'
            : 'rounded-tl-[4px] bg-mist/60'
        }`}
      >
        {message.kind === 'answer' && message.topics?.[0] && (
          <p dir="auto" className="mb-1 font-hand text-[18px] text-burgundy">
            {message.topics[0].question}
          </p>
        )}
        {message.kind === 'voice' ? (
          <VoiceNote
            id={message.id}
            seconds={message.voiceSeconds ?? 1}
            from={from}
          />
        ) : (
          <p dir="auto" className="wrap-anywhere whitespace-pre-line">
            {message.body}
          </p>
        )}
      </div>
      {message.kind === 'suggestions' && (
        <Suggestions message={message} base={base} canAnswer={canAnswer} />
      )}
      {message.kind === 'answer' && (
        <Helped message={message} base={base} canAnswer={canAnswer} />
      )}
      {onTeach && (
        <p className="mt-1 text-right">
          <button type="button" className="link text-[15px]" onClick={onTeach}>
            Teach the bot this answer
          </button>
        </p>
      )}
    </div>
  );
}

/** What the bot thinks they may have meant. One press answers it. */
function Suggestions({
  message,
  base,
  canAnswer,
}: {
  message: HelpMessage;
  base: string;
  canAnswer: boolean;
}) {
  const { busy, problem, run } = useAction();
  const choose = (faqId: number | null) =>
    run(() => send('POST', `${base}/messages/${message.id}/choose`, { faqId }));
  const open = canAnswer && message.helped === null;
  return (
    <div className="mt-2 flex flex-col items-start gap-2">
      {message.topics?.map(({ id, question }) =>
        open ? (
          <button
            key={id}
            type="button"
            className="chip text-left"
            disabled={busy}
            onClick={() => choose(id)}
          >
            <span dir="auto">{question}</span>
          </button>
        ) : (
          <p key={id} dir="auto" className="text-[15px] text-slate">
            {question}
          </p>
        ),
      )}
      {open && (
        <button
          type="button"
          className="link py-1 text-[15px]"
          disabled={busy}
          onClick={() => choose(null)}
        >
          None of these. Ask a librarian
        </button>
      )}
      <FormProblem problem={problem} />
    </div>
  );
}

/** Their "yes" teaches the bot. Their "no" brings a librarian. */
function Helped({
  message,
  base,
  canAnswer,
}: {
  message: HelpMessage;
  base: string;
  canAnswer: boolean;
}) {
  const { busy, problem, run } = useAction();
  const rate = (helped: boolean) =>
    run(() =>
      send('POST', `${base}/messages/${message.id}/helped`, { helped }),
    );
  if (message.helped !== null) {
    return (
      <p className="mt-1 text-[15px] text-slate">
        {message.helped ? 'This helped' : 'This did not help'}
      </p>
    );
  }
  if (!canAnswer) return null;
  return (
    <div className="mt-1 text-[15px] text-slate">
      Did this help?{' '}
      <button
        type="button"
        className="link px-1.5 py-1"
        disabled={busy}
        onClick={() => rate(true)}
      >
        Yes
      </button>
      <button
        type="button"
        className="link px-1.5 py-1"
        disabled={busy}
        onClick={() => rate(false)}
      >
        No, ask a librarian
      </button>
      <FormProblem problem={problem} />
    </div>
  );
}

/** Holds what a librarian is about to teach the bot. */
export function useTeaching() {
  const [lesson, setLesson] = useState<{
    question: string;
    answer: string;
  } | null>(null);
  const teach = useCallback(
    (question: string, answer: string) => setLesson({ question, answer }),
    [],
  );
  return { lesson, teach, done: () => setLesson(null) };
}
