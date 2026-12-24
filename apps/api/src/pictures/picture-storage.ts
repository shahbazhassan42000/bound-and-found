import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import sharp, { type ResizeOptions } from 'sharp';
import { env } from '../config/env.js';

const READABLE = new Set(['jpeg', 'png', 'webp', 'gif', 'avif', 'tiff']);

/** What each kind of picture is cut down to. */
const SIZES = {
  covers: { width: 640, height: 960, fit: 'inside', withoutEnlargement: true },
  // A square from the middle, as the site shows it before it is saved.
  photos: { width: 400, height: 400, fit: 'cover' },
  // Large enough to see a torn page.
  'loan-photos': {
    width: 1200,
    height: 1200,
    fit: 'inside',
    withoutEnlargement: true,
  },
} satisfies Record<string, ResizeOptions>;

type Kind = keyof typeof SIZES;

/**
 * Keys look like "covers/<uuid>.webp" and are served at /api/covers/<uuid>.webp.
 * The bucket is private; see PicturesController for how they get out.
 */
export function pictureUrl(key: string | null): string | null {
  return key ? `/api/${key}` : null;
}

export const openStorage = () =>
  new S3Client({
    endpoint: env.AWS_ENDPOINT_URL_S3,
    region: env.AWS_REGION,
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
    // Neon Object Storage puts the bucket in the path, not the host name.
    forcePathStyle: true,
  });

@Injectable()
export class PictureStorage {
  private readonly logger = new Logger('Pictures');
  private readonly s3 = openStorage();

  /**
   * Re-encodes the picture and stores it under a new name. Decoding it is also
   * the check that it really is a picture, whatever the browser called it. The
   * place and time a phone hides in a photo do not survive it.
   */
  async save(kind: Kind, original: Buffer): Promise<string> {
    const body = await shrink(original, SIZES[kind]);
    // A changed picture gets a new name, so cached copies never go stale.
    const key = `${kind}/${randomUUID()}.webp`;
    await this.s3.send(
      new PutObjectCommand({
        Bucket: env.COVERS_BUCKET,
        Key: key,
        Body: body,
        ContentType: 'image/webp',
      }),
    );
    return key;
  }

  async open(key: string): Promise<{ body: Readable; size?: number } | null> {
    try {
      const { Body, ContentLength } = await this.s3.send(
        new GetObjectCommand({ Bucket: env.COVERS_BUCKET, Key: key }),
      );
      return Body ? { body: Body as Readable, size: ContentLength } : null;
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  /** Best effort: a leftover file costs little, a failed save costs a lot. */
  async remove(key: string): Promise<void> {
    try {
      await this.s3.send(
        new DeleteObjectCommand({ Bucket: env.COVERS_BUCKET, Key: key }),
      );
    } catch (error) {
      this.logger.warn(`Could not delete ${key}: ${String(error)}`);
    }
  }
}

async function shrink(original: Buffer, size: ResizeOptions): Promise<Buffer> {
  try {
    const image = sharp(original, { limitInputPixels: 50_000_000 });
    const { format } = await image.metadata();
    if (!format || !READABLE.has(format)) throw new Error('Unsupported');
    return await image
      .rotate()
      .resize(size)
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new BadRequestException(
      'We could not read that picture. Use a JPG, PNG or WebP file.',
    );
  }
}
