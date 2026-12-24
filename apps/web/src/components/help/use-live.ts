'use client';

import type { RealtimeClient, SealedLiveQuery } from '@neon/realtime/client';
import { useEffect, useState } from 'react';
import type { LiveRows } from '@contract';
import { CHANGED, Problem, send } from '@/lib/client-api';

/** How often to ask for news while it is not brought to us. */
const ASK_AGAIN_MS = 4_000;
/** After asking this many times, see whether it can be brought to us again. */
const ASKS_BEFORE_LISTENING = 15;
/** Out of touch for this long, something is in the way. */
const PATIENCE_MS = 12_000;
/** A tab nobody looks at stops after this long, so the database can rest. */
const HIDDEN_FOR_MS = 5 * 60_000;

/** One connection for everything on the page, for as long as it is needed. */
let line: { client: Promise<RealtimeClient>; users: number } | null = null;

function pickUp(url: string) {
  // Fetched when a chat is first opened, so other pages do not wait for it.
  line ??= {
    client: import('@neon/realtime/client').then(({ createRealtimeClient }) =>
      createRealtimeClient({ url }),
    ),
    users: 0,
  };
  const mine = line;
  mine.users += 1;
  let done = false;
  return {
    client: mine.client,
    hangUp() {
      if (done) return;
      done = true;
      mine.users -= 1;
      if (mine.users > 0) return;
      if (line === mine) line = null;
      void mine.client.then((client) => client.close()).catch(() => {});
    },
  };
}

/** How far the server's clock is ahead of this one, in milliseconds. */
let ahead = 0;
export const setClock = (now: string) => {
  ahead = Date.parse(now) - Date.now();
};
export const serverNow = () => Date.now() + ahead;

export interface Followed<Row> {
  /** Undefined until the first of them arrive. */
  rows: readonly Row[] | undefined;
  problem: string | null;
}

/** Signed out, or no longer theirs to see. Asking again will not help. */
const isOver = (error: unknown): error is Problem =>
  error instanceof Problem && [401, 403, 404].includes(error.status);

/**
 * Some rows, kept up to date without anyone refreshing the page.
 *
 * The API gives the rows as they are, with a pass to follow them. Changes then
 * come straight from the database. If that is not to be had, or stops, this asks
 * the API every few seconds instead, and nobody has to know.
 */
export function useLive<Row>(path: string): Followed<Row> {
  const [followed, setFollowed] = useState<Followed<Row> & { path: string }>({
    path,
    rows: undefined,
    problem: null,
  });

  useEffect(() => {
    const show = (rows: readonly Row[]) =>
      setFollowed({ path, rows, problem: null });
    const follower = follow<Row>(path, show, (problem) =>
      setFollowed({ path, rows: undefined, problem }),
    );
    return () => follower.stop();
  }, [path]);

  // Never one chat's rows under another's name.
  return followed.path === path ? followed : { rows: undefined, problem: null };
}

function follow<Row>(
  path: string,
  show: (rows: readonly Row[]) => void,
  end: (problem: string) => void,
) {
  /** Goes up with each new start, so that whatever an older one did is void. */
  let turn = 0;
  let undo: (() => void)[] = [];
  let hidden: ReturnType<typeof setTimeout> | undefined;
  let resting = false;

  function rest() {
    turn += 1;
    for (const step of undo) step();
    undo = [];
  }

  function start(asks = 0) {
    rest();
    const mine = turn;
    void begin(asks, () => mine !== turn);
  }

  async function begin(asks: number, isOld: () => boolean) {
    try {
      const { rows, live, now } = await send<LiveRows<Row>>('GET', path);
      if (isOld()) return;
      setClock(now);
      show(rows);
      if (live && asks === 0) return await listen(live, isOld);
      again(live ? asks - 1 : 0);
    } catch (error) {
      if (isOld()) return;
      if (!isOver(error)) return again(asks);
      rest();
      end(error.message);
    }
  }

  /** Asks again in a while, or at once if this person changed something. */
  function again(asks: number) {
    const now = () => start(asks);
    const timer = setTimeout(now, ASK_AGAIN_MS);
    window.addEventListener(CHANGED, now);
    undo.push(
      () => clearTimeout(timer),
      () => window.removeEventListener(CHANGED, now),
    );
  }

  async function listen(
    { url, query }: NonNullable<LiveRows<Row>['live']>,
    isOld: () => boolean,
  ) {
    const phone = pickUp(url);
    undo.push(phone.hangUp);
    const client = await phone.client;
    if (isOld()) return;

    const subscription = client.subscribe<Row>(query as SealedLiveQuery<Row>, {
      sealer: {
        seal: async () => {
          try {
            const { live, now } = await send<LiveRows<Row>>('GET', path);
            setClock(now);
            if (live) return live.query as SealedLiveQuery<Row>;
          } catch (error) {
            // Starting over finds out what is wrong, and says so.
            if (isOver(error) && !isOld()) start();
            throw error;
          }
          throw new Error('There is no pass to be had');
        },
      },
    });
    undo.push(() => subscription.unsubscribe());
    subscription.autoRenew();

    const giveUp = () => {
      if (!isOld()) start(ASKS_BEFORE_LISTENING);
    };
    let patience: ReturnType<typeof setTimeout> | undefined;
    const wait = () => {
      patience ??= setTimeout(giveUp, PATIENCE_MS);
    };
    undo.push(() => clearTimeout(patience));
    wait();
    subscription.onChange(({ status, data }) => {
      if (isOld()) return;
      if (status === 'error') return giveUp();
      if (status !== 'live') return wait();
      clearTimeout(patience);
      patience = undefined;
      if (data) show(data);
    });
  }

  const onVisible = () => {
    clearTimeout(hidden);
    if (document.hidden) {
      hidden = setTimeout(() => {
        resting = true;
        rest();
      }, HIDDEN_FOR_MS);
    } else if (resting) {
      resting = false;
      start();
    }
  };
  document.addEventListener('visibilitychange', onVisible);
  start();

  return {
    stop() {
      rest();
      clearTimeout(hidden);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
