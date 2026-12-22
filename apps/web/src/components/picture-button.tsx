'use client';

import { type OnPicture, usePicture } from '@/lib/use-picture';
import { FormProblem } from './form';

interface Props {
  children: string;
  onPicture: OnPicture;
}

/** Takes a picture from their phone or computer. */
export function PictureButton({ children, onPicture }: Props) {
  const { busy, problem, take } = usePicture(onPicture);
  return (
    <div>
      <label className="btn btn-outline has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-burgundy">
        {busy ? 'Preparing your picture…' : children}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // So that choosing the same file again still counts as a change.
            event.target.value = '';
            if (file) void take(() => file);
          }}
        />
      </label>
      <FormProblem problem={problem} className="mt-2" />
    </div>
  );
}
