'use client';

import { type ReactNode, useEffect, useState } from 'react';
import type { CoverSuggestion } from '@contract';
import { send } from '@/lib/client-api';
import { withQuery } from '@/lib/paths';
import type { OnPicture } from '@/lib/use-picture';
import { Cover } from './cover';
import { PasteButton } from './paste-button';
import { PictureButton } from './picture-button';

export type CoverChoice =
  /** The plain cloth binding. */
  | { kind: 'none' }
  /** The picture the book already has. */
  | { kind: 'saved'; url: string }
  | { kind: 'found'; suggestion: CoverSuggestion }
  | { kind: 'own'; picture: Blob; url: string };

interface Props {
  book: { id: number; title: string; author: string };
  /** The picture the book already has, when it is being edited. */
  savedUrl: string | null;
  choice: CoverChoice;
  onChoose: (choice: CoverChoice) => void;
}

const PAUSE_IN_TYPING = 600;

/** Looks for covers once the title stops changing. */
function useSuggestions(title: string, author: string, wanted: boolean) {
  const [answer, setAnswer] = useState<{
    query: string;
    found: CoverSuggestion[] | null;
  } | null>(null);
  const query = withQuery('/api/manage/cover-suggestions', {
    title: title.trim(),
    author: author.trim(),
  });
  const looking = wanted && title.trim().length >= 2;

  useEffect(() => {
    if (!looking) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      const found = await send<CoverSuggestion[]>(
        'GET',
        query,
        undefined,
        stop.signal,
      ).catch(() => null);
      if (!stop.signal.aborted) setAnswer({ query, found });
    }, PAUSE_IN_TYPING);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [looking, query]);

  return {
    found: answer?.found ?? [],
    message: !looking
      ? null
      : answer?.query !== query
        ? 'Looking for covers…'
        : answer.found === null
          ? 'We could not search for covers just now. You can add your own picture.'
          : answer.found.length === 0
            ? 'No covers found for that title. You can add your own picture.'
            : null,
  };
}

export function CoverPicker({ book, savedUrl, choice, onChoose }: Props) {
  // A book that already has its cover is left alone until someone asks.
  const [wanted, setWanted] = useState(savedUrl === null);
  const { found, message } = useSuggestions(book.title, book.author, wanted);
  const own = choice.kind === 'own' ? choice : null;
  const useOwn: OnPicture = (picture, url) =>
    onChoose({ kind: 'own', picture, url });

  const cover = (coverUrl: string | null) => ({
    ...book,
    title: book.title || 'Title',
    coverUrl,
  });

  return (
    <fieldset>
      <legend className="label">Cover</legend>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-5">
        <Option
          caption="Plain cloth"
          chosen={choice.kind === 'none'}
          onChoose={() => onChoose({ kind: 'none' })}
        >
          <Cover book={cover(null)} className="w-[96px]" />
        </Option>
        {savedUrl && (
          <Option
            caption="Current"
            chosen={choice.kind === 'saved'}
            onChoose={() => onChoose({ kind: 'saved', url: savedUrl })}
          >
            <Cover book={cover(savedUrl)} className="w-[96px]" />
          </Option>
        )}
        {own && (
          <Option caption="Your picture" chosen onChoose={() => {}}>
            <Cover book={cover(own.url)} className="w-[96px]" />
          </Option>
        )}
        {found.map((suggestion) => (
          <Option
            key={suggestion.id}
            caption={suggestion.source}
            detail={`${suggestion.title}${suggestion.author ? ` by ${suggestion.author}` : ''}`}
            chosen={
              choice.kind === 'found' && choice.suggestion.id === suggestion.id
            }
            onChoose={() => onChoose({ kind: 'found', suggestion })}
          >
            <Cover book={cover(suggestion.thumbnailUrl)} className="w-[96px]" />
          </Option>
        ))}
      </div>
      <p role="status" className="hint min-h-6">
        {own
          ? 'Your picture will be the cover.'
          : (message ??
            (found.length > 0
              ? 'Found online for this title. Pick one, or add your own picture.'
              : !wanted
                ? ''
                : 'Type the title and we will look for covers.'))}
      </p>
      <div className="mt-3 flex flex-wrap items-start gap-x-4 gap-y-3">
        <PictureButton onPicture={useOwn}>Upload a picture</PictureButton>
        <PasteButton onPicture={useOwn} />
      </div>
      <p className="hint">
        Copied one from an image search or somewhere else? Paste it with the
        button, or press Ctrl and V anywhere on this page.
      </p>
      <div>
        {!wanted && (
          <button
            type="button"
            className="link mt-4 text-[17px]"
            onClick={() => setWanted(true)}
          >
            Look for other covers
          </button>
        )}
      </div>
    </fieldset>
  );
}

function Option({
  caption,
  detail,
  chosen,
  onChoose,
  children,
}: {
  caption: string;
  /** Read out in place of the picture. */
  detail?: string;
  chosen: boolean;
  onChoose: () => void;
  children: ReactNode;
}) {
  return (
    <label className="group flex w-[96px] flex-col items-center gap-2 text-center text-[15px] text-slate">
      <input
        type="radio"
        name="cover-choice"
        className="peer sr-only"
        checked={chosen}
        onChange={onChoose}
      />
      <span className="rounded-[4px] outline-offset-[3px] outline-burgundy peer-checked:outline-3 peer-focus-visible:outline-3 peer-focus-visible:outline-dashed">
        {children}
      </span>
      <span className="group-has-checked:text-burgundy">
        {caption}
        {detail && <span className="sr-only">, {detail}</span>}
      </span>
    </label>
  );
}
