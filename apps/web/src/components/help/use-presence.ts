'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { HelpPerson, HelpWatcher, Instant } from '@contract';
import { serverNow, setClock } from './use-live';

/** How often someone says they are still looking. */
const SAY_AGAIN_MS = 20_000;
/** Not heard from for this long, they have gone: a closed laptop says nothing. */
const HERE_FOR_MS = 45_000;
const TYPING_FOR_MS = 6_000;
/** While they type, this often is enough to keep saying so. */
const TYPING_AGAIN_MS = 3_000;
/** Looking at the page without touching it for this long is being away. */
const IDLE_MS = 10 * 60_000;

const time = (instant: Instant) => new Date(instant).getTime();

/** Tells the others that this person is looking, typing, and has read so far. */
export function usePresence(path: string, readId: number) {
  const read = useRef(readId);
  const typedAt = useRef(0);
  const touchedAt = useRef(0);

  const tell = useCallback(
    (here: boolean, typing = false) =>
      // Not through send(): that would tell the bell that something changed.
      fetch(path, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ here, typing, readId: read.current }),
        // Lets the last one out as the page closes.
        keepalive: !here,
      })
        .then(async (response) => {
          if (!response.ok) return;
          const { now } = (await response.json()) as { now: string };
          setClock(now);
        })
        .catch(() => {}),
    [path],
  );

  useEffect(() => {
    touchedAt.current = Date.now();
    const touched = () => {
      const wasAway = Date.now() - touchedAt.current > IDLE_MS;
      touchedAt.current = Date.now();
      if (wasAway) void tell(true);
    };
    const again = () => {
      if (document.hidden) return;
      if (Date.now() - touchedAt.current < IDLE_MS) void tell(true);
    };
    const onVisible = () => {
      touchedAt.current = Date.now();
      void tell(!document.hidden);
    };
    const leave = () => void tell(false);

    if (!document.hidden) void tell(true);
    const timer = setInterval(again, SAY_AGAIN_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pointerdown', touched);
    window.addEventListener('keydown', touched);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pointerdown', touched);
      window.removeEventListener('keydown', touched);
      leave();
    };
  }, [tell]);

  // A new message on the screen of someone who is looking has been read.
  useEffect(() => {
    if (readId <= read.current) return;
    read.current = readId;
    if (!document.hidden) void tell(true);
  }, [readId, tell]);

  /** Call on every key. With nothing typed, they have stopped. */
  const typing = useCallback(
    (text: string) => {
      const now = Date.now();
      if (!text.trim()) {
        if (typedAt.current) void tell(true);
        typedAt.current = 0;
      } else if (now - typedAt.current > TYPING_AGAIN_MS) {
        typedAt.current = now;
        void tell(true, true);
      }
    },
    [tell],
  );

  return typing;
}

/** Goes by every couple of seconds, for things that wear off by themselves. */
export function useTick(on: boolean): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setNow(serverNow()), 2_000);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}

type Present = Pick<HelpPerson | HelpWatcher, 'seenAt' | 'typingAt'>;

export const isHere = ({ seenAt }: Present, now: number) =>
  seenAt !== null && now - time(seenAt) < HERE_FOR_MS;
export const isTyping = (person: Present, now: number) =>
  isHere(person, now) &&
  person.typingAt !== null &&
  now - time(person.typingAt) < TYPING_FOR_MS;

/** "Ayesha", "Ayesha and Bilal", "Ayesha, Bilal and Sana". */
export const listed = (names: string[]) =>
  new Intl.ListFormat('en-GB').format(names);

/** "Ayesha is typing" and "Bilal is looking at this", or nothing. */
export function doing(
  people: (Present & { name: string | null })[],
  now: number,
): { typing: string | null; looking: string | null } {
  const say = (some: typeof people, what: string) => {
    const names = some.flatMap(({ name }) => name ?? []);
    if (names.length === 0) return null;
    return `${listed(names)} ${names.length === 1 ? 'is' : 'are'} ${what}`;
  };
  const typing = people.filter((person) => isTyping(person, now));
  const looking = people.filter(
    (person) => isHere(person, now) && !typing.includes(person),
  );
  return {
    typing: say(typing, 'typing'),
    looking: say(looking, 'looking at this'),
  };
}
