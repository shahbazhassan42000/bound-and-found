'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ManagedRequest } from '@contract';
import { send } from '@/lib/client-api';
import { clubDay, days } from '@/lib/dates';
import { useAction } from '@/lib/use-action';
import { Dialog } from './dialog';
import { Field, FormProblem, TextArea } from './form';

export interface Answering {
  request: ManagedRequest;
  answer: 'accept' | 'decline';
}

interface Props {
  answering: Answering | null;
  onClose: () => void;
}

/** Lending a book, or saying no. The desk and the bell both open this. */
export function AnswerDialog({ answering, onClose }: Props) {
  const title =
    answering &&
    (answering.answer === 'accept' ? (
      <>
        Lend <bdi>{answering.request.book.title}</bdi> to{' '}
        <bdi>{answering.request.reader.name}</bdi>
      </>
    ) : (
      <>
        Decline <bdi>{answering.request.reader.name}</bdi>’s request
      </>
    ));

  return (
    <Dialog open={answering !== null} onClose={onClose} title={title}>
      {answering && <AnswerForm {...answering} onClose={onClose} />}
    </Dialog>
  );
}

function AnswerForm({
  request,
  answer,
  onClose,
}: Answering & { onClose: () => void }) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const lending = answer === 'accept';
  const waitingBehind = (request.queueLength ?? 1) - 1;

  return (
    <form
      className="mt-3 flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send(
          'POST',
          `/api/manage/requests/${request.id}/${answer}`,
          Object.fromEntries(form),
        );
        onClose();
        router.refresh();
      })}
    >
      <div className="text-[17px]">
        {lending ? (
          <p>
            They asked for {days(request.requestedDays)}, and will collect it
            from <bdi>{request.book.ownerName}</bdi>
            {request.book.ownerContact && (
              <>
                {' '}
                (<bdi>{request.book.ownerContact}</bdi>)
              </>
            )}
            .
          </p>
        ) : (
          <p>
            <bdi>{request.book.title}</bdi>{' '}
            {waitingBehind > 0
              ? 'stays with the readers still in line.'
              : 'goes back on the shelf.'}
          </p>
        )}
        {lending && waitingBehind > 0 && (
          <p className="mt-2">
            {waitingBehind === 1
              ? 'One other reader asked for it later. They will'
              : `${waitingBehind} other readers asked for it later. They will each`}{' '}
            get an apology.
          </p>
        )}
      </div>

      {lending && (
        <Field
          label="Return by"
          name="dueOn"
          type="date"
          required
          min={clubDay()}
          max={clubDay(365)}
          defaultValue={clubDay(request.requestedDays)}
          problem={problem}
        />
      )}
      <TextArea
        label={lending ? 'Add a note (optional)' : 'Tell them why (optional)'}
        name="note"
        maxLength={500}
        hint={
          lending
            ? 'Where to collect it, or how to look after it. The reader will see this.'
            : 'The reader will see this.'
        }
        problem={problem}
      />

      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          {lending ? 'Lend the book' : 'Decline the request'}
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Go back
        </button>
      </div>
    </form>
  );
}

/** Accept and Decline. Only whoever asked first can be accepted. */
export function AnswerButtons({
  request,
  onAnswer,
}: {
  request: ManagedRequest;
  onAnswer: (answering: Answering) => void;
}) {
  return (
    <div className="split split-small">
      {request.position === 1 && (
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
