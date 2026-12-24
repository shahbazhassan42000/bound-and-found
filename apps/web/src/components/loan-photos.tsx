'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { LoanPhoto } from '@contract';
import { send } from '@/lib/client-api';
import { stampDate } from '@/lib/dates';
import { useAction } from '@/lib/use-action';
import { FormProblem } from './form';
import { PictureButton } from './picture-button';

type Stage = LoanPhoto['stage'];

const STAGES: Record<Stage, { title: string; add: string }> = {
  lent: { title: 'When it was lent', add: 'Add a photo of it when lent' },
  back: { title: 'When it came back', add: 'Add a photo of it coming back' },
};
const MOST = 6;

interface Props {
  loanId: number;
  photos: LoanPhoto[];
  /** Which photos they can add now. Left out, they can only look. */
  add?: Stage;
  /** At the desk, they can take away anyone's. A reader only takes their own. */
  atDesk?: boolean;
  className?: string;
}

/**
 * Photos of a book on one loan. Each is saved as soon as it is chosen, and says
 * which day that was and who added it.
 */
export function LoanPhotos({
  loanId,
  photos: fromPage,
  add,
  atDesk = false,
  className = '',
}: Props) {
  const router = useRouter();
  const { busy, problem, run } = useAction();
  // A dialog can hold on to a loan as it was before. A new one from the page
  // takes the place of what was added here.
  const [changed, setChanged] = useState({ from: fromPage, photos: fromPage });
  const photos = changed.from === fromPage ? changed.photos : fromPage;
  const path = `/api/${atDesk ? 'manage/' : ''}requests/${loanId}/photos`;

  const save = (request: () => Promise<LoanPhoto[]>) =>
    run(async () => {
      setChanged({ from: fromPage, photos: await request() });
      router.refresh();
    });

  const upload = (stage: Stage, picture: Blob) => {
    const form = new FormData();
    form.set('stage', stage);
    form.set('photo', picture, 'book.jpg');
    return save(() => send<LoanPhoto[]>('POST', path, form));
  };

  const shown = (['lent', 'back'] as const)
    .map((stage) => ({
      stage,
      list: photos.filter((photo) => photo.stage === stage),
    }))
    .filter(({ list }) => list.length > 0);
  if (shown.length === 0 && !add) return null;

  return (
    <div className={`flex flex-col gap-4 text-left ${className}`}>
      {shown.map(({ stage, list }) => (
        <div key={stage}>
          <p className="text-[15px] text-slate">{STAGES[stage].title}</p>
          <ul className="mt-2 flex flex-wrap gap-3">
            {list.map(({ id, url, addedAt, byReader }, index) => (
              <li key={id} className="w-[96px] text-[14px] leading-snug">
                <a href={url} target="_blank" rel="noreferrer">
                  <img
                    src={url}
                    alt={`${STAGES[stage].title}, photo ${index + 1}. Opens it larger.`}
                    loading="lazy"
                    className="size-[96px] rounded-md border border-mist object-cover"
                  />
                </a>
                <span className="mt-1 block text-slate">
                  {stampDate(addedAt)}, by {byReader ? 'the reader' : 'a librarian'}
                </span>
                {add && (atDesk || byReader) && (
                  <button
                    type="button"
                    className="link"
                    disabled={busy}
                    onClick={() =>
                      save(() => send<LoanPhoto[]>('DELETE', `${path}/${id}`))
                    }
                  >
                    Remove
                    <span className="sr-only"> photo {index + 1}</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {add && photos.filter(({ stage }) => stage === add).length < MOST && (
        <PictureButton
          onPicture={(picture, url) => {
            URL.revokeObjectURL(url);
            void upload(add, picture);
          }}
        >
          {busy ? 'Saving…' : STAGES[add].add}
        </PictureButton>
      )}
      <FormProblem problem={problem} />
    </div>
  );
}
