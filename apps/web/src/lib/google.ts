import { leaveFor, send } from './client-api';
import { withQuery } from './paths';

/** What someone went to Google for, once they are back. */
export type FromGoogle = 'connected' | 'details';

/**
 * Takes someone who is signed in to Google, to connect an account of theirs or
 * to share more of it. They come back to the page they were on.
 */
export async function goToGoogle(
  path: string,
  purpose: FromGoogle,
  scopes?: string[],
): Promise<never> {
  const { url } = await send<{ url: string }>('POST', '/api/auth/link-social', {
    provider: 'google',
    scopes,
    callbackURL: withQuery(path, { google: purpose }),
    errorCallbackURL: path,
  });
  return leaveFor(url);
}
