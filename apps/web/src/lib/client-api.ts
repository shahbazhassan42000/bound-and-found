/** Something the API refused, in words that can be shown as they are. */
export class Problem extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** What is wrong with each field of a form, by its name. */
    readonly fields: Record<string, string> = {},
    /** What the API calls it, for a page that does more than say so. */
    readonly code?: string,
  ) {
    super(message);
  }
}

/** Sent to the window after every change, so the bell can catch up. */
export const CHANGED = 'library-changed';
/** Sent when a chat moves on by itself. The bell listens to this one too. */
export const CHAT_CHANGED = 'chat-changed';

/** Better Auth words its errors for developers. These are for readers. */
const IN_PLAIN_WORDS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match.',
  INVALID_PASSWORD: 'That is not your current password.',
  USER_ALREADY_EXISTS:
    'There is already an account with that email. Sign in instead.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL:
    'There is already an account with that email. Sign in instead.',
  PASSWORD_TOO_SHORT: 'Use at least 8 characters.',
  PASSWORD_TOO_LONG: 'Use at most 128 characters.',
  INVALID_EMAIL: 'Enter an email address like name@example.com.',
  INVALID_TOKEN: 'That link has expired or has already been used.',
  EMAIL_NOT_VERIFIED: 'Confirm your email address first.',
};

export async function send<T = unknown>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data?: object,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      signal,
      ...(data instanceof FormData
        ? { body: data }
        : data && {
            body: JSON.stringify(data),
            headers: { 'content-type': 'application/json' },
          }),
    });
  } catch {
    throw new Problem(
      'We could not reach the library. Check your connection.',
      0,
    );
  }

  const body = parse(await response.text());
  if (response.ok) {
    if (method !== 'GET') window.dispatchEvent(new Event(CHANGED));
    return body as T;
  }
  throw new Problem(
    explain(response.status, body),
    response.status,
    body?.fields,
    body?.code,
  );
}

interface Refusal {
  message?: string;
  code?: string;
  fields?: Record<string, string>;
}

function explain(status: number, refusal: Refusal | null): string {
  if (status === 429) return 'Too many tries. Wait a minute, then try again.';
  if (status === 413) {
    return 'That is too large to send. Use a picture under 4 MB, or a shorter recording.';
  }
  const plain = refusal?.code && IN_PLAIN_WORDS[refusal.code];
  if (plain) return plain;
  if (status < 500 && refusal?.message) return refusal.message;
  return 'Something went wrong on our side. Try again in a moment.';
}

function parse(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A full page load, for when who is signed in has changed. Never returns. */
export function leaveFor(path: string): Promise<never> {
  window.location.assign(path);
  return new Promise(() => {});
}
