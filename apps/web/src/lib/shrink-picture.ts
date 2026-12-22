import { Problem } from './client-api';

const LONGEST_SIDE = 1200;

/**
 * Makes a photo small enough to send. A phone's camera takes pictures larger
 * than Vercel lets through, and nothing here is ever shown that big anyway.
 */
export async function shrinkPicture(original: Blob): Promise<Blob> {
  const picture = await createImageBitmap(original).catch(() => null);
  if (!picture) {
    throw new Problem(
      'That is not a picture we can open. Use a JPEG, PNG or WebP.',
      0,
    );
  }
  const { width, height } = picture;
  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));

  const paint = canvas.getContext('2d')!;
  // JPEG has no transparency, so a see-through picture sits on the page colour.
  paint.fillStyle = '#f5f5f5';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();

  const smaller = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, 'image/jpeg', 0.88),
  );
  if (!smaller) throw new Problem('That picture could not be prepared.', 0);
  return smaller;
}
