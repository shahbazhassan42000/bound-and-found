'use client';

import { useRouter } from 'next/navigation';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { Dialog } from '../dialog';
import { Field, FormProblem, TextArea } from '../form';

export interface Start {
  /** Set when it is an answer the bot has already. */
  id?: number;
  question: string;
  answer: string;
  wordings: string[];
}

/** Teaches the bot an answer, or changes one it has. */
export function AnswerForm({
  open,
  onClose,
  start,
}: {
  open: boolean;
  onClose: () => void;
  start: Start | null;
}) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const save = submit(async (form) => {
    const data = {
      question: form.get('question'),
      answer: form.get('answer'),
      wordings: String(form.get('wordings')).split('\n'),
    };
    if (start?.id) {
      await send('PUT', `/api/manage/help/answers/${start.id}`, data);
    } else {
      await send('POST', '/api/manage/help/answers', data);
    }
    onClose();
    router.refresh();
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={start?.id ? 'Change this answer' : 'Teach the bot an answer'}
    >
      <form className="mt-5 flex flex-col gap-5" onSubmit={save}>
        <Field
          label="The question"
          name="question"
          required
          maxLength={200}
          defaultValue={start?.question.slice(0, 200)}
          hint="Readers see it on the questions page, so leave out anything about one person."
          problem={problem}
        />
        <TextArea
          label="The answer"
          name="answer"
          required
          rows={5}
          maxLength={1500}
          defaultValue={start?.answer}
          problem={problem}
        />
        <TextArea
          label="Other ways of asking it"
          name="wordings"
          rows={4}
          defaultValue={start?.wordings.join('\n')}
          hint="One on each line. Readers never see these. The bot adds more by itself when an answer helps someone."
          problem={problem}
        />
        <FormProblem problem={problem} />
        <div className="split">
          <button type="submit" className="btn btn-solid" disabled={busy}>
            Save
          </button>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </Dialog>
  );
}
