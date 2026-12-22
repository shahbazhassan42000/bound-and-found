/** Pictures come from other people's servers, so say what we are and no more. */
export const LOOKUP_HEADERS = { 'user-agent': 'book-cover-lookup/1.0' };

const MAX_BYTES = 8 * 1024 * 1024;

export const isFrom = (hosts: RegExp[], url: URL): boolean =>
  url.protocol === 'https:' &&
  url.port === '' &&
  hosts.some((host) => host.test(url.hostname));

/**
 * Fetches a picture from one of the hosts it may come from. The server does the
 * fetching, so any other address could be aimed at something private.
 */
export async function downloadPicture(
  address: string,
  hosts: RegExp[],
): Promise<Buffer> {
  let url = URL.parse(address);
  // Follow redirects by hand so every stop is checked, not only the first.
  for (let hop = 0; hop < 5 && url; hop++) {
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (!isFrom(hosts, url)) throw new Error(`Not a known host: ${url.host}`);

    const response = await fetch(url, {
      redirect: 'manual',
      headers: LOOKUP_HEADERS,
      signal: AbortSignal.timeout(12_000),
    });
    const next = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && next) {
      await response.body?.cancel();
      url = URL.parse(next, url);
      continue;
    }
    if (!response.ok || !response.body) {
      throw new Error(`${url.host} answered ${response.status}`);
    }

    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.byteLength;
      if (size > MAX_BYTES) throw new Error('That picture is too large');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw new Error('That address leads nowhere');
}
