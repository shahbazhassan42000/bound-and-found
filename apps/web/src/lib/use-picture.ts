'use client';

import { shrinkPicture } from './shrink-picture';
import { useAction } from './use-action';

/** Called with a picture, and an address to show it from until it is saved. */
export type OnPicture = (picture: Blob, url: string) => void;

/** Makes a picture small enough to send, wherever it came from. */
export function usePicture(onPicture: OnPicture) {
  const { busy, problem, run } = useAction();

  const take = (find: () => Blob | Promise<Blob>) =>
    run(async () => {
      const picture = await shrinkPicture(await find());
      onPicture(picture, URL.createObjectURL(picture));
    });

  return { busy, problem, take };
}
