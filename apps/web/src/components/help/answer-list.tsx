'use client';

import { useState } from 'react';
import type { ManagedFaq } from '@contract';
import { ago } from '@/lib/dates';
import { ConfirmButton } from '../confirm-button';
import { AnswerForm, type Start } from './answer-form';

const BLANK: Start = { question: '', answer: '', wordings: [] };

/** Every answer the bot has. Readers see the same ones on the help page. */
export function AnswerList({ answers }: { answers: ManagedFaq[] }) {
  const [start, setStart] = useState<Start | null>(null);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[34px]">What the bot knows</h1>
        <button
          type="button"
          className="btn btn-solid"
          onClick={() => setStart(BLANK)}
        >
          Add an answer
        </button>
      </div>
      <p className="mt-3 text-[17px] text-slate">
        The bot only ever says what is written here. These are also the common
        questions on the help page, with the most asked first.
      </p>
      <ul className="mt-8 flex flex-col gap-5">
        {answers.map((one) => (
          <li key={one.id} className="card">
            <h2 dir="auto" className="text-[21px] leading-snug">
              {one.question}
            </h2>
            <p
              dir="auto"
              className="mt-2 text-[17px] leading-relaxed whitespace-pre-line"
            >
              {one.answer}
            </p>
            {one.wordings.length > 0 && (
              <details className="mt-3 text-[15px] text-slate">
                <summary>
                  {one.wordings.length === 1
                    ? '1 other way of asking it'
                    : `${one.wordings.length} other ways of asking it`}
                </summary>
                <ul className="mt-2 list-disc pl-5">
                  {one.wordings.map((wording) => (
                    <li key={wording} dir="auto">
                      {wording}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="mt-4 flex flex-wrap items-baseline gap-x-5 gap-y-2 text-[15px] text-slate">
              <span className="mr-auto">
                {one.asked === 0
                  ? 'Not asked yet'
                  : `Asked ${times(one.asked)}, helped ${times(one.helped)}`}
                {one.updatedByName && (
                  <>
                    . <bdi>{one.updatedByName}</bdi> changed it{' '}
                    {ago(one.updatedAt)}
                  </>
                )}
              </span>
              <button
                type="button"
                className="link"
                onClick={() => setStart(one)}
              >
                Change
              </button>
              <ConfirmButton
                label="Delete"
                question={`Delete “${one.question}”?`}
                yes="Delete it"
                no="Keep it"
                method="DELETE"
                path={`/api/manage/help/answers/${one.id}`}
              >
                The bot forgets this answer and every way of asking it that it
                has learned.
              </ConfirmButton>
            </div>
          </li>
        ))}
      </ul>
      {answers.length === 0 && (
        <p className="text-[17px] text-slate">
          The bot knows nothing yet, so every question goes to the librarians.
        </p>
      )}
      <AnswerForm
        open={start !== null}
        onClose={() => setStart(null)}
        start={start}
      />
    </>
  );
}

const times = (count: number) => (count === 1 ? 'once' : `${count} times`);
