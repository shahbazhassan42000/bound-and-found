import { Problem } from './client-api';

/*
 * Pictures that were copied on another page. The browser hands them over in two
 * ways: when someone presses a button, if it agrees to that, and whenever they
 * press Ctrl and V.
 */

const NOTHING_COPIED =
  'There is no picture to paste yet. Press one with the right mouse button, or hold it on a phone, and choose “Copy image”.';
const ONLY_A_LINK =
  'That is only a link to a picture. Choose “Copy image” there instead, and paste again.';
const USE_THE_KEYS =
  'Your browser did not hand it over. Press Ctrl and V instead, or Command and V on a Mac.';

const isLink = (text: string) => /^https?:\/\//i.test(text);
/** A whole picture written out as text, which image searches use for small ones. */
const isWrittenOut = (text: string) => /^data:image\//i.test(text);

/** What they copied last, for a button. */
export async function copiedPicture(): Promise<Blob> {
  const items = await navigator.clipboard?.read?.().catch(() => null);
  if (!items) throw new Problem(USE_THE_KEYS, 0);
  for (const item of items) {
    const type = item.types.find((name) => name.startsWith('image/'));
    if (type) return item.getType(type);
  }
  const words = items.find(({ types }) => types.includes('text/plain'));
  const text = await (await words?.getType('text/plain'))?.text();
  return fromText(text?.trim() ?? '');
}

/** What they are pasting now. Null if it has nothing to do with pictures. */
export function pastedPicture({
  clipboardData,
  target,
}: ClipboardEvent): (() => Blob | Promise<Blob>) | null {
  if (!clipboardData) return null;
  const text = clipboardData.getData('text/plain').trim();
  // Words for a field are just that, even if a picture of them came along.
  const typing =
    target instanceof Element && target.closest('input, textarea') !== null;
  if (text && typing) return null;

  const picture = [...clipboardData.files].find(({ type }) =>
    type.startsWith('image/'),
  );
  if (picture) return () => picture;
  return isLink(text) || isWrittenOut(text) ? () => fromText(text) : null;
}

async function fromText(text: string): Promise<Blob> {
  if (isWrittenOut(text)) return (await fetch(text)).blob();
  throw new Problem(isLink(text) ? ONLY_A_LINK : NOTHING_COPIED, 0);
}
