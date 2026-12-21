import { BadRequestException } from '@nestjs/common';

/** Covers come from other people's servers, so say what we are and no more. */
export const LOOKUP_HEADERS = { 'user-agent': 'book-cover-lookup/1.0' };

const MAX_BYTES = 8 * 1024 * 1024;

/*
 * The server downloads a suggested cover, so it only ever goes to the places
 * suggestions come from. Anything else could be aimed at a private address.
 */
const COVER_HOSTS = [
  /^covers\.openlibrary\.org$/,
  /(^|\.)archive\.org$/, // Open Library redirects here
  /(^|\.)mzstatic\.com$/, // Apple Books
  /^books\.google\.com$/,
  /^books\.googleusercontent\.com$/,
];

export function isCoverHost(url: URL): boolean {
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    COVER_HOSTS.some((host) => host.test(url.hostname))
  );
}

export async function downloadCover(address: string): Promise<Buffer> {
  const failed = () =>
    new BadRequestException(
      'We could not fetch that cover. Pick another one or upload your own.',
    );

  let url = URL.parse(address);
  // Follow redirects by hand so every stop is checked, not only the first.
  for (let hop = 0; hop < 5 && url; hop++) {
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (!isCoverHost(url)) throw failed();

    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'manual',
        headers: LOOKUP_HEADERS,
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      throw failed();
    }

    const next = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && next) {
      await response.body?.cancel();
      url = URL.parse(next, url);
      continue;
    }
    if (!response.ok || !response.body) throw failed();

    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) throw failed();
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw failed();
}
