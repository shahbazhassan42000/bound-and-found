import { leaveFor, Problem, send } from './client-api';
import { signInAgain } from './paths';

/**
 * Signs someone in and takes them on their way. If they never confirmed their
 * address, they have been sent another link and this resolves to false.
 */
export async function signIn(
  email: string,
  password: string,
  next: string | null,
): Promise<false> {
  try {
    await send('POST', '/api/auth/sign-in/email', {
      email,
      password,
      callbackURL: signInAgain({ confirmed: 1, next }),
    });
  } catch (error) {
    if (error instanceof Problem && error.code === 'EMAIL_NOT_VERIFIED') {
      return false;
    }
    throw error;
  }
  // The front page knows whether to go to the catalogue or the desk.
  return leaveFor(next ?? '/');
}

/**
 * Goes to Google, or to an organisation's own sign-in page. They come back to
 * ours, which sends them on or says what went wrong on the way.
 */
export async function signInThrough(
  path: string,
  choice: object,
  next: string | null,
): Promise<never> {
  const back = signInAgain({ next });
  const { url } = await send<{ url: string }>('POST', path, {
    ...choice,
    callbackURL: back,
    errorCallbackURL: back,
  });
  return leaveFor(url);
}
