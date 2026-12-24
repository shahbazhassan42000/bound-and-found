'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import type { Condition, ManagedRequest } from '@contract';
import { send } from '@/lib/client-api';
import {
  clubDay,
  days,
  laterDay,
  pastDue,
  spokenDate,
  spokenDay,
} from '@/lib/dates';
import { kindOf } from '@/lib/requests';
import { useAction } from '@/lib/use-action';
import { ConditionFields } from './condition-fields';
import { Dialog } from './dialog';
import { Field, FormProblem, TextArea } from './form';
import { LoanPhotos } from './loan-photos';
import { BackOnTheShelf, LateFrom, returnDays } from './mark-returned';
import { WaitingForIt } from './reader-contact';
import { TrustLabel } from './trust-label';

export interface Answering {
  /**
   * For a book, for more time with one that they have already, or to check
   * that one they gave back is back.
   */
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
  /** The day to bring it back by, or the day it came back. */
  date?: DateField;
  /** The book is back, so ask how it looks. */
  asksCondition?: ManagedRequest;
  /** Left out when there is nothing to tell the reader. */
  note?: { label: string; hint: string };
  button: string;
  path: string;
}

interface DateField {
  label: string;
  name: string;
  min: string;
  max: string;
  defaultValue: string;
  hint?: ReactNode;
}

const RETURN_BY = { label: 'Return by', name: 'dueOn' };

const questionFor = (answering: Answering): Question =>
  ({
    book: aboutLending,
    'more-time': aboutMoreTime,
    'given-back': aboutGivenBack,
  })[kindOf(answering.request)](answering);

const TELL_THEM_WHY = {
  label: 'Tell them why (optional)',
  hint: 'The reader will see this.',
};

const DECLINING = { note: TELL_THEM_WHY, button: 'Decline the request' };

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
        {reader.trust.level === 'low' && (
          <p>
            <TrustLabel trust={reader.trust} />
            Books they borrowed came back late, damaged or not at all.{' '}
            <Link href={`/manage/members/${reader.id}`} className="link">
              See their card
            </Link>{' '}
            before you decide. Until that changes, they can only ask for one
            book at a time, for up to 14 days.
          </p>
        )}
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
      ...RETURN_BY,
      min: clubDay(),
      max: clubDay(365),
      defaultValue: clubDay(request.requestedDays),
    },
    note: {
      label: 'Add a note (optional)',
      hint: 'Where to collect it, or how to look after it. The reader will see this.',
    },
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
      ...RETURN_BY,
      ...dates,
      // The day they asked for may have gone by before anyone answered.
      defaultValue: laterDay(clubDay(0, new Date(wanted)), dates.min),
    },
    note: { label: 'Add a note (optional)', hint: 'The reader will see this.' },
    button: 'Give them more time',
  };
}

/** The reader says it is back. The librarian checks with the owner. */
function aboutGivenBack({ request, answer }: Answering): Question {
  const { book, reader, givenBack } = request;
  const path = `/api/manage/requests/${request.id}/given-back/${answer}`;
  const theySay = (
    <>
      <bdi>{reader.name}</bdi> says they gave it back to{' '}
      <bdi>{book.ownerName}</bdi>
      {book.ownerContact && (
        <>
          {' '}
          (<bdi>{book.ownerContact}</bdi>)
        </>
      )}{' '}
      on {givenBack && spokenDay(givenBack.on)}.
    </>
  );

  if (answer === 'decline') {
    return {
      path,
      title: (
        <>
          <bdi>{book.title}</bdi> is not back yet
        </>
      ),
      about: (
        <>
          <p>{theySay}</p>
          <p>
            It stays on loan to them
            {request.dueAt && `, due back on ${spokenDate(request.dueAt)}`}. We
            will email them to say so.
          </p>
        </>
      ),
      note: TELL_THEM_WHY,
      button: 'Tell them it is not back',
    };
  }
  const range = returnDays(request);
  // A day it could have come back on, as near theirs as can be.
  const theirDay = laterDay(range.min, givenBack?.on ?? range.max);
  return {
    path,
    title: (
      <>
        Is <bdi>{book.title}</bdi> back?
      </>
    ),
    about: (
      <>
        <p>{theySay}</p>
        <p>
          <BackOnTheShelf loan={request} />
        </p>
      </>
    ),
    date: {
      label: 'Which day did it come back?',
      name: 'returnedOn',
      ...range,
      defaultValue: theirDay > range.max ? range.max : theirDay,
      hint: <LateFrom loan={request} />,
    },
    asksCondition: request,
    button: 'Yes, it is back',
  };
}

function AnswerForm({
  about,
  date,
  asksCondition,
  note,
  button,
  path,
  onClose,
}: Question & { onClose: () => void }) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const [condition, setCondition] = useState<Condition>();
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
      {date && <Field type="date" required {...date} problem={problem} />}
      {asksCondition && (
        <>
          <LoanPhotos
            loanId={asksCondition.id}
            photos={asksCondition.photos}
            add="back"
            atDesk
          />
          <ConditionFields
            condition={condition}
            onChoose={setCondition}
            problem={problem}
          />
        </>
      )}
      {note && (
        <TextArea
          label={note.label}
          name="note"
          maxLength={500}
          hint={note.hint}
          problem={problem}
        />
      )}
      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          {condition === 'lost' ? 'Mark it as lost' : button}
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Go back
        </button>
      </div>
    </form>
  );
}

const LABELS = {
  book: { accept: 'Accept', decline: 'Decline' },
  'more-time': { accept: 'Accept', decline: 'Decline' },
  'given-back': { accept: 'Yes, it is back', decline: 'Not back yet' },
};

/** Accept and Decline. Only whoever asked first can be given the book. */
export function AnswerButtons({
  request,
  onAnswer,
}: {
  request: ManagedRequest;
  onAnswer: (answering: Answering) => void;
}) {
  const canAccept = request.status === 'lent' || request.position === 1;
  const labels = LABELS[kindOf(request)];
  return (
    <div className="split split-small">
      {canAccept && (
        <button
          type="button"
          className="btn btn-solid"
          onClick={() => onAnswer({ request, answer: 'accept' })}
        >
          {labels.accept}
        </button>
      )}
      <button
        type="button"
        className="btn btn-outline"
        onClick={() => onAnswer({ request, answer: 'decline' })}
      >
        {labels.decline}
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
