'use client';

import { useEffect, useId, useState } from 'react';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { FormProblem } from '../form';
import { MicrophoneIcon, SendIcon } from '../icons';
import { clock, LONGEST_SECONDS, useRecorder } from './use-recorder';

const ROUND =
  'grid size-[50px] shrink-0 place-items-center rounded-full disabled:opacity-60';

/** Where a message is typed, or spoken. */
export function Composer({
  base,
  label,
  onTyping,
}: {
  /** Where in the API this chat is. */
  base: string;
  label: string;
  /** Told what is typed so far, so that the others can see it is happening. */
  onTyping: (text: string) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const { busy, problem, run } = useAction();
  const { state, seconds, ...recorder } = useRecorder();
  const recording = state === 'recording';

  // Speaking counts as typing.
  useEffect(() => {
    if (recording) onTyping(`speaking ${seconds}`);
  }, [recording, seconds, onTyping]);

  async function sendText() {
    const words = text.trim();
    if (!words || busy) return;
    const sent = await run(() =>
      send('POST', `${base}/messages`, { text: words }),
    );
    // Whatever they went on to type in the meantime stays.
    if (sent) setText((now) => (now.trim() === words ? '' : now));
  }

  async function sendVoice() {
    const said = await recorder.finish();
    onTyping('');
    if (!said) return;
    const form = new FormData();
    form.set('seconds', String(said.seconds));
    form.set('voice', said.sound, 'voice');
    await run(() => send('POST', `${base}/voice`, form));
  }

  return (
    <div className="border-t border-mist pt-3">
      <FormProblem problem={problem} className="mb-2" />
      {recorder.problem && (
        <p role="alert" className="problem mb-2">
          {recorder.problem}
        </p>
      )}
      {recording ? (
        <div className="flex items-center gap-3">
          <p className="mr-auto font-hand text-[18px]">
            <span role="status">Recording</span>{' '}
            <span className="tabular-nums" role="timer">
              {clock(seconds)}
            </span>
            {seconds >= LONGEST_SECONDS && ', as long as it can be'}
          </p>
          <button
            type="button"
            className="link px-2 py-3 text-[16px]"
            onClick={() => {
              recorder.cancel();
              onTyping('');
            }}
          >
            Throw it away
          </button>
          <button
            type="button"
            className={`${ROUND} bg-burgundy text-paper hover:bg-burgundy-dark`}
            aria-label="Send the voice note"
            onClick={sendVoice}
          >
            <SendIcon className="size-6" />
          </button>
        </div>
      ) : (
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void sendText();
          }}
        >
          <label htmlFor={id} className="sr-only">
            {label}
          </label>
          <textarea
            id={id}
            dir="auto"
            rows={1}
            maxLength={1000}
            placeholder={label}
            className="field field-sizing-content max-h-36 resize-none"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              onTyping(event.target.value);
            }}
            onKeyDown={(event) => {
              // Enter sends. Shift and Enter starts a new line, and so does
              // Enter on a phone, where there is no Shift to hold.
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                window.matchMedia('(pointer: fine)').matches
              ) {
                event.preventDefault();
                void sendText();
              }
            }}
          />
          {text.trim() ? (
            <button
              type="submit"
              className={`${ROUND} bg-burgundy text-paper hover:bg-burgundy-dark`}
              aria-label="Send"
              disabled={busy}
            >
              <SendIcon className="size-6" />
            </button>
          ) : (
            <button
              type="button"
              className={`${ROUND} border border-burgundy text-burgundy`}
              aria-label={busy ? 'Sending' : 'Record a voice note'}
              disabled={busy || state === 'asking'}
              onClick={recorder.start}
            >
              <MicrophoneIcon className="size-6" />
            </button>
          )}
        </form>
      )}
    </div>
  );
}
