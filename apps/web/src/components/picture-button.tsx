'use client';

import { shrinkPicture } from '@/lib/shrink-picture';
import { useAction } from '@/lib/use-action';
import { FormProblem } from './form';

interface Props {
  children: string;
  /** Called with the picture, and an address to show it from until it is saved. */
  onPicture: (picture: Blob, url: string) => void;
}

/** Takes a picture from their phone or computer, and makes it small enough. */
export function PictureButton({ children, onPicture }: Props) {
  const { busy, problem, run } = useAction();

  const prepare = (file: File) =>
    run(async () => {
      const picture = await shrinkPicture(file);
      onPicture(picture, URL.createObjectURL(picture));
    });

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
            if (file) void prepare(file);
          }}
        />
      </label>
      <FormProblem problem={problem} className="mt-2" />
    </div>
  );
}
