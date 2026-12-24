'use client';

import { useRef, useState } from 'react';
import { PauseIcon, PlayIcon } from '../icons';
import { clock } from './use-recorder';

/** Someone's voice, with how long it is. Some recordings do not say so. */
export function VoiceNote({
  id,
  seconds,
  from,
}: {
  id: number;
  seconds: number;
  from: string;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);

  function toggle() {
    const sound = audio.current;
    if (!sound) return;
    if (playing) return sound.pause();
    setFailed(false);
    // Only one voice at a time.
    for (const other of document.querySelectorAll('audio')) {
      if (other !== sound) other.pause();
    }
    sound.play().catch((error: unknown) => {
      // Pausing before it has begun is not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setFailed(true);
      }
    });
  }

  return (
    <div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="grid size-11 shrink-0 place-items-center rounded-full border border-current"
          aria-label={
            playing ? 'Pause' : `Play the voice note from ${from}, ${clock(seconds)}`
          }
          onClick={toggle}
        >
          {playing ? (
            <PauseIcon className="size-5" />
          ) : (
            <PlayIcon className="size-5" />
          )}
        </button>
        <span
          className="h-1 w-28 overflow-hidden rounded-full bg-current/25 sm:w-40"
          aria-hidden="true"
        >
          <span
            className="block h-full bg-current"
            style={{ width: `${Math.min(100, (at / seconds) * 100)}%` }}
          />
        </span>
        <span className="text-[15px] tabular-nums">
          {clock(playing || at > 0 ? at : seconds)}
        </span>
      </div>
      {failed && (
        <p role="alert" className="mt-1 text-[15px]">
          This browser could not play it.{' '}
          <a href={`/api/help/voice/${id}`} className="underline" download>
            Save it instead
          </a>
        </p>
      )}
      <audio
        ref={audio}
        src={`/api/help/voice/${id}`}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setAt(0);
        }}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
      />
    </div>
  );
}
