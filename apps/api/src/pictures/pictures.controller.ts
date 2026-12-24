import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Public } from '../common/access.js';
import { PictureStorage } from './picture-storage.js';

const pictureFile = z.string().regex(/^[0-9a-f-]{36}\.webp$/);

/** A picture never changes once it has a name, so it can be kept for a year. */
const KEPT_BY_ANYONE = 'public, max-age=31536000, s-maxage=31536000, immutable';
const KEPT_BY_THE_BROWSER = 'private, max-age=31536000, immutable';

/** Serves pictures out of the private bucket. */
@Controller('api')
export class PicturesController {
  constructor(private readonly storage: PictureStorage) {}

  /** Anyone's to see. Vercel's CDN keeps a copy, so this seldom runs. */
  @Public()
  @Get('covers/:file')
  cover(
    @Param('file', { schema: pictureFile }) file: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.send(response, `covers/${file}`, KEPT_BY_ANYONE);
  }

  /**
   * Only for people who have signed in. The name cannot be guessed, and only
   * the person and the librarians are ever told it.
   */
  @Get('photos/:file')
  photo(
    @Param('file', { schema: pictureFile }) file: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.send(response, `photos/${file}`, KEPT_BY_THE_BROWSER);
  }

  /** The same, for the reader, the book's owner and the librarians. */
  @Get('loan-photos/:file')
  loanPhoto(
    @Param('file', { schema: pictureFile }) file: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.send(response, `loan-photos/${file}`, KEPT_BY_THE_BROWSER);
  }

  private async send(response: Response, key: string, cacheControl: string) {
    const picture = await this.storage.open(key);
    if (!picture) throw new NotFoundException('No such picture');
    response.set({
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(picture.body, {
      type: 'image/webp',
      length: picture.size,
    });
  }
}
