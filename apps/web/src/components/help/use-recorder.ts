'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const LONGEST_SECONDS = 120;
/** Plenty for a voice, and small enough to send from a phone. */
const BITS_PER_SECOND = 32_000;

/** The first plays everywhere. Not every browser can record in it. */
const KINDS = [
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
];

export interface Recording {
  sound: Blob;
  seconds: number;
}

type State = 'idle' | 'asking' | 'recording';

/** Records from the microphone. The browser asks the person first. */
export function useRecorder() {
  const [state, setState] = useState<State>('idle');
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const startedAt = useRef(0);
  /** Leaving the page while the browser asks counts as saying no. */
  const wanted = useRef(false);

  const letGo = useCallback(() => {
    wanted.current = false;
    const current = recorder.current;
    recorder.current = null;
    if (current && current.state !== 'inactive') current.stop();
    // Turns off the light that says the microphone is on.
    for (const track of current?.stream.getTracks() ?? []) track.stop();
  }, []);
  useEffect(() => letGo, [letGo]);

  useEffect(() => {
    if (state !== 'recording') return;
    const timer = setInterval(() => {
      const passed = (Date.now() - startedAt.current) / 1000;
      setSeconds(Math.min(LONGEST_SECONDS, Math.floor(passed)));
      // Stays as it is, ready to send, once it is as long as it can be.
      if (passed >= LONGEST_SECONDS && recorder.current?.state === 'recording')
        recorder.current.pause();
    }, 250);
    return () => clearInterval(timer);
  }, [state]);

  async function start() {
    setProblem(null);
    setSeconds(0);
    if (
      typeof MediaRecorder === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setProblem('This browser cannot record. Type your message instead.');
      return;
    }
    setState('asking');
    wanted.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!wanted.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      const mimeType = KINDS.find((kind) => MediaRecorder.isTypeSupported(kind));
      const next = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: BITS_PER_SECOND,
      });
      recorder.current = next;
      next.start();
      startedAt.current = Date.now();
      setState('recording');
    } catch (error) {
      letGo();
      setState('idle');
      setProblem(why(error));
    }
  }

  /** Stops, and hands over what was said. */
  function finish(): Promise<Recording | null> {
    const current = recorder.current;
    if (!current) return Promise.resolve(null);
    const length = Math.min(
      LONGEST_SECONDS,
      Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)),
    );
    return new Promise((resolve) => {
      // It gives everything at once when it stops, as it was not asked to
      // hand it over piece by piece.
      current.ondataavailable = ({ data }) =>
        resolve(data.size > 0 ? { sound: data, seconds: length } : null);
      letGo();
      setState('idle');
    });
  }

  function cancel() {
    letGo();
    setState('idle');
  }

  return { state, seconds, problem, start, finish, cancel };
}

function why(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError') {
    return 'The browser did not let us use the microphone. Allow it for this site, then try again.';
  }
  if (name === 'NotFoundError') return 'We could not find a microphone.';
  return 'We could not start recording. Try again, or type your message.';
}

/** 75 is "1:15". */
export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
