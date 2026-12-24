'use client';

import type { HelpStatus, Me } from '@contract';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { FormProblem } from '../form';
import { AnswerForm } from './answer-form';
import { Chat, useTeaching } from './chat';

const STANDING: Record<HelpStatus, string> = {
  bot: 'The bot is answering. Write here if you would like to step in.',
  waiting: 'Waiting for a librarian.',
  answered: 'A librarian has this one, so the bot stays out of it.',
};

/** One reader's chat, as every librarian sees it. */
export function DeskChat({
  chatId,
  me,
  readerId,
}: {
  chatId: number;
  me: Pick<Me, 'id'>;
  readerId: string;
}) {
  const base = `/api/manage/help/chats/${chatId}`;
  const { lesson, teach, done } = useTeaching();
  return (
    <>
      <Chat
        base={base}
        me={me}
        atDesk
        onTeach={teach}
        className="h-[max(420px,calc(100dvh-330px))] border-t border-mist"
        empty={<p className="text-[17px] text-slate">Nothing yet.</p>}
      >
        {([first]) =>
          first && (
            <Standing
              base={base}
              status={first.status}
              isOwn={readerId === me.id}
            />
          )
        }
      </Chat>
      <AnswerForm
        open={lesson !== null}
        onClose={done}
        start={lesson && { ...lesson, wordings: [] }}
      />
    </>
  );
}

function Standing({
  base,
  status,
  isOwn,
}: {
  base: string;
  status: HelpStatus;
  isOwn: boolean;
}) {
  const { busy, problem, run } = useAction();
  return (
    <div className="mb-3 text-[15px] text-slate">
      <span role="status">
        {isOwn
          ? 'This is your own question, so another librarian answers it.'
          : STANDING[status]}
      </span>{' '}
      {status !== 'bot' && !isOwn && (
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => run(() => send('POST', `${base}/settle`))}
        >
          {status === 'waiting'
            ? 'It needs no answer'
            : 'All done, hand it back to the bot'}
        </button>
      )}
      <FormProblem problem={problem} />
    </div>
  );
}
