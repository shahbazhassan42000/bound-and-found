import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import {
  GetObjectCommand,
  NoSuchKey,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { BadRequestException, Injectable, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { env } from '../config/env.js';
import { openStorage, PictureStorage } from '../pictures/picture-storage.js';

/** Two minutes of speech is about half of this. */
const MAX_BYTES = 2 * 1024 * 1024;

export const VoiceUpload = () =>
  UseInterceptors(
    FileInterceptor('voice', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_BYTES, files: 1 },
    }),
  );

/** What browsers record in, told by how the file starts and not by its name. */
function soundType(file: Buffer): { type: string; ending: string } | null {
  if (file.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) {
    return { type: 'audio/webm', ending: 'webm' };
  }
  if (file.toString('latin1', 4, 8) === 'ftyp') {
    return { type: 'audio/mp4', ending: 'm4a' };
  }
  if (file.toString('latin1', 0, 4) === 'OggS') {
    return { type: 'audio/ogg', ending: 'ogg' };
  }
  return null;
}

export interface Sound {
  body: Readable;
  type: string;
  size?: number;
  /** Set when only part of it was asked for. */
  range?: string;
}

/** Voice notes, in the same private bucket as the pictures. */
@Injectable()
export class VoiceStorage {
  private readonly s3 = openStorage();

  constructor(private readonly pictures: PictureStorage) {}

  async save(file: Buffer): Promise<string> {
    const sound = soundType(file);
    if (!sound) {
      throw new BadRequestException(
        'We could not read that recording. Try again, or type your message.',
      );
    }
    const key = `voice/${randomUUID()}.${sound.ending}`;
    await this.s3.send(
      new PutObjectCommand({
        Bucket: env.COVERS_BUCKET,
        Key: key,
        Body: file,
        ContentType: sound.type,
      }),
    );
    return key;
  }

  /** Safari only plays sound that it can ask for in parts. */
  async open(key: string, range?: string): Promise<Sound | null> {
    try {
      const found = await this.s3.send(
        new GetObjectCommand({
          Bucket: env.COVERS_BUCKET,
          Key: key,
          Range: range,
        }),
      );
      if (!found.Body) return null;
      return {
        body: found.Body as Readable,
        type: found.ContentType ?? 'application/octet-stream',
        size: found.ContentLength,
        range: found.ContentRange,
      };
    } catch (error) {
      if (error instanceof NoSuchKey) return null;
      throw error;
    }
  }

  remove = (key: string) => this.pictures.remove(key);
}
