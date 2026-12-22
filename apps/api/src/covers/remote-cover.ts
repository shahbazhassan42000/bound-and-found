import { BadRequestException } from '@nestjs/common';
import { downloadPicture, isFrom } from '../pictures/remote-picture.js';

/** Where the covers we suggest come from. */
const COVER_HOSTS = [
  /^covers\.openlibrary\.org$/,
  /(^|\.)archive\.org$/, // Open Library redirects here
  /(^|\.)mzstatic\.com$/, // Apple Books
  /^books\.google\.com$/,
  /^books\.googleusercontent\.com$/,
];

export const isCoverHost = (url: URL): boolean => isFrom(COVER_HOSTS, url);

export async function downloadCover(address: string): Promise<Buffer> {
  try {
    return await downloadPicture(address, COVER_HOSTS);
  } catch {
    throw new BadRequestException(
      'We could not fetch that cover. Pick another one or upload your own.',
    );
  }
}
