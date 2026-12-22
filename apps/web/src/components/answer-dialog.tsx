'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import type { ManagedRequest } from '@contract';
import { send } from '@/lib/client-api';
import { clubDay, days, laterDay, pastDue, spokenDate } from '@/lib/dates';
import { useAction } from '@/lib/use-action';
import { Dialog } from './dialog';
import { Field, FormProblem, TextArea } from './form';
import { WaitingForIt } from './reader-contact';

export interface Answering {
  /** For a book, or for more time with one that they have already. */
  request: ManagedRequest;
  answer: 'accept' | 'decline';
}

interface Props {
  answering: Answering | null;
  onClose: () => void;
}

/** Saying yes or no to a reader. The desk and the bell both open this. */
export function AnswerDialog({ answering, onClose }: Props) {
  const question = answering && questionFor(answering);
  return (
    <Dialog open={question !== null} onClose={onClose} title={question?.title}>
      {question && <AnswerForm {...question} onClose={onClose} />}
    </Dialog>
  );
}

/** What the dialog says, and what it needs from the librarian. */
interface Question {
  title: ReactNode;
  about: ReactNode;
  /** The day to bring it back by, unless they are being told no. */
  date?: { min: string; max: string; defaultValue: string };
  noteLabel: string;
  noteHint: string;
  button: string;
  path: string;
}

const questionFor = (answering: Answering): Question =>
  answering.request.status === 'lent'
    ? aboutMoreTime(answering)
    : aboutLending(answering);

const DECLINING = {
  noteLabel: 'Tell them why (optional)',
  noteHint: 'The reader will see this.',
  button: 'Decline the request',
};

function aboutLending({ request, answer }: Answering): Question {
  const { book, reader } = request;
  const path = `/api/manage/requests/${request.id}/${answer}`;
  const waitingBehind = (request.queueLength ?? 1) - 1;

  if (answer === 'decline') {
    return {
      ...DECLINING,
      path,
      title: (
        <>
          Decline <bdi>{reader.name}</bdi>’s request
        </>
      ),
      about: (
        <p>
          <bdi>{book.title}</bdi>{' '}
          {waitingBehind > 0
            ? 'stays with the readers still in line.'
            : 'goes back on the shelf.'}
        </p>
      ),
    };
  }
  return {
    path,
    title: (
      <>
        Lend <bdi>{book.title}</bdi> to <bdi>{reader.name}</bdi>
      </>
    ),
    about: (
      <>
        <p>
          They asked for {days(request.requestedDays)}, and will collect it from{' '}
          <bdi>{book.ownerName}</bdi>
          {book.ownerContact && (
            <>
              {' '}
              (<bdi>{book.ownerContact}</bdi>)
            </>
          )}
          .
        </p>
        {waitingBehind > 0 && (
          <p>
            {waitingBehind === 1
              ? 'One other reader asked for it later. They will'
              : `${waitingBehind} other readers asked for it later. They will each`}{' '}
            get an apology.
          </p>
        )}
      </>
    ),
    date: {
      min: clubDay(),
      max: clubDay(365),
      defaultValue: clubDay(request.requestedDays),
    },
    noteLabel: 'Add a note (optional)',
    noteHint:
      'Where to collect it, or how to look after it. The reader will see this.',
    button: 'Lend the book',
  };
}

function aboutMoreTime({ request, answer }: Answering): Question {
  const { book, reader, moreTime, firstDueAt, watchers } = request;
  const path = `/api/manage/requests/${request.id}/more-time/${answer}`;
  const dueAt = request.dueAt!;
  const isDue = `${request.overdue ? 'was' : 'is'} due back on ${spokenDate(dueAt)}`;

  if (answer === 'decline') {
    return {
      ...DECLINING,
      path,
      title: (
        <>
          Decline <bdi>{reader.name}</bdi>’s request for more time
        </>
      ),
      about: (
        <p>
          <bdi>{book.title}</bdi> {isDue}. That stays the date.
        </p>
      ),
    };
  }
  const dates = pastDue(dueAt);
  const wanted = moreTime!.until;
  return {
    path,
    title: (
      <>
        More time with <bdi>{book.title}</bdi> for <bdi>{reader.name}</bdi>
      </>
    ),
    about: (
      <>
        <p>
          It {isDue}, and they would like to keep it until {spokenDate(wanted)}.
        </p>
        {firstDueAt && (
          <p>
            They have had more time before. It was first due on{' '}
            {spokenDate(firstDueAt)}.
          </p>
        )}
        <WaitingForIt watchers={watchers} />
        {moreTime!.readerNote && (
          <p
            dir="auto"
            className="font-hand text-[19px] leading-snug whitespace-pre-line"
          >
            “{moreTime!.readerNote}”
          </p>
        )}
      </>
    ),
    date: {
      ...dates,
      // The day they asked for may have gone by before anyone answered.
      defaultValue: laterDay(clubDay(0, new Date(wanted)), dates.min),
    },
    noteLabel: 'Add a note (optional)',
    noteHint: 'The reader will see this.',
    button: 'Give them more time',
  };
}

function AnswerForm({
  about,
  date,
  noteLabel,
  noteHint,
  button,
  path,
  onClose,
}: Question & { onClose: () => void }) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  return (
    <form
      className="mt-3 flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send('POST', path, Object.fromEntries(form));
        onClose();
        router.refresh();
      })}
    >
      <div className="flex flex-col gap-2 text-[17px]">{about}</div>
      {date && (
        <Field
          label="Return by"
          name="dueOn"
          type="date"
          required
          {...date}
          problem={problem}
        />
      )}
      <TextArea
        label={noteLabel}
        name="note"
        maxLength={500}
        hint={noteHint}
        problem={problem}
      />
      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          {button}
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Go back
        </button>
      </div>
    </form>
  );
}

/** Accept and Decline. Only whoever asked first can be given the book. */
export function AnswerButtons({
  request,
  onAnswer,
}: {
  request: ManagedRequest;
  onAnswer: (answering: Answering) => void;
}) {
  const canAccept = request.status === 'lent' || request.position === 1;
  return (
    <div className="split split-small">
      {canAccept && (
        <button
          type="button"
          className="btn btn-solid"
          onClick={() => onAnswer({ request, answer: 'accept' })}
        >
          Accept
        </button>
      )}
      <button
        type="button"
        className="btn btn-outline"
        onClick={() => onAnswer({ request, answer: 'decline' })}
      >
        Decline
      </button>
    </div>
  );
}

/** The two buttons with their dialog, for a page to drop in beside a request. */
export function AnswerRequest({ request }: { request: ManagedRequest }) {
  const [answering, setAnswering] = useState<Answering | null>(null);
  return (
    <>
      <AnswerButtons request={request} onAnswer={setAnswering} />
      <AnswerDialog answering={answering} onClose={() => setAnswering(null)} />
    </>
  );
}
