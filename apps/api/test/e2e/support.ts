import { inject } from 'vitest';
import { addDays, clubClock, endOfClubDay } from '../../src/common/dates.js';
import type {
  CatalogueBook,
  LibrarianInvite,
  ManagedBook,
  Me,
  MyRequest,
} from '../../src/contract.js';
import { runSql } from './database.js';
import type { GoogleAccount } from './google-stand-in.js';
import { ADMIN_EMAIL, type CaughtEmail, PASSWORD } from './setup.js';

export { ADMIN_EMAIL, PASSWORD };

/** What the API says when it turns something down. */
export interface Problem {
  message: string;
  code?: string;
  fields?: Record<string, string>;
}

export interface Reply<T> {
  status: number;
  body: T;
  headers: Headers;
}

/** One person's browser: it keeps cookies and sends the site's own origin. */
export class Visitor {
  private readonly cookies = new Map<string, string>();
  readonly site = inject('site');

  async send(path: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (!headers.has('origin')) headers.set('origin', this.site);
    headers.set(
      'cookie',
      [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
    );
    const response = await fetch(new URL(path, this.site), {
      redirect: 'manual',
      ...init,
      headers,
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = ''] = cookie.split(';');
      const at = pair.indexOf('=');
      const [name, value] = [pair.slice(0, at), pair.slice(at + 1)];
      if (value === '' || /max-age=0/i.test(cookie)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }

  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
  async call<T>(
    method: string,
    path: string,
    data?: unknown,
  ): Promise<Reply<T>> {
    const form = data instanceof FormData;
    const response = await this.send(path, {
      method,
      ...(data !== undefined && {
        body: form ? data : JSON.stringify(data),
        headers: form ? {} : { 'content-type': 'application/json' },
      }),
    });
    const text = await response.text();
    return {
      status: response.status,
      body: (text ? JSON.parse(text) : null) as T,
      headers: response.headers,
    };
  }

  get = <T>(path: string) => this.call<T>('GET', path);
  post = <T>(path: string, data: unknown = {}) =>
    this.call<T>('POST', path, data);
  put = <T>(path: string, data: unknown) => this.call<T>('PUT', path, data);
  delete = <T>(path: string) => this.call<T>('DELETE', path);

  me = async () => (await this.get<Me>('/api/me')).body;
}

/** Emails for one address whose subject contains some words. Waits for one. */
export async function email(to: string, subject: string): Promise<CaughtEmail> {
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline) {
    const found = (await emails(to)).findLast((message) =>
      message.subject.includes(subject),
    );
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`No email to ${to} about "${subject}"`);
}

export async function emails(to: string): Promise<CaughtEmail[]> {
  const response = await fetch(inject('mailbox'));
  const all = (await response.json()) as CaughtEmail[];
  return all.filter((message) => message.to === to);
}

/** The path in the first link of an email. */
export function linkIn({ text }: CaughtEmail): string {
  const address = /https?:\/\/\S+/.exec(text)?.[0];
  if (!address) throw new Error('That email has no link');
  const { pathname, search } = new URL(address);
  return pathname + search;
}

let people = 0;
/** Unique across the test files, which run side by side. */
export const uniqueEmail = (name: string) =>
  `${name.toLowerCase().replace(/\W+/g, '.')}.${process.pid}.${++people}@reader.example`;

/** Fills in the form for joining. They are not in until they open the email. */
export async function signUp(
  name: string,
  city: string,
  { email = uniqueEmail(name), password = PASSWORD } = {},
) {
  const reader = new Visitor();
  const { status, body } = await reader.post('/api/auth/sign-up/email', {
    name,
    email,
    password,
    city,
    callbackURL: '/sign-in?confirmed=1',
  });
  if (status !== 200)
    throw new Error(`Sign-up failed: ${JSON.stringify(body)}`);
  return Object.assign(reader, { email, name });
}

/** A new reader, signed in by the link that confirms their address. */
export async function joinAsReader(name: string, city: string) {
  const reader = await signUp(name, city);
  await reader.send(linkIn(await email(reader.email, 'Confirm your email')));
  return reader;
}

export const signIn = (
  { email }: { email: string },
  password = PASSWORD,
  browser = new Visitor(),
) =>
  browser.post<Problem>('/api/auth/sign-in/email', {
    email,
    password,
    callbackURL: '/sign-in?confirmed=1',
  });

/** Sets a password through a link from an email, or one a librarian was shown. */
export const choosePassword = (link: string, newPassword = PASSWORD) =>
  new Visitor().post<Problem>('/api/auth/reset-password', {
    newPassword,
    token: new URL(link, inject('site')).searchParams.get('token'),
  });

/**
 * Goes to Google and back, as a browser would. Says what Google was asked for,
 * which page they end up on, and what that page is told went wrong.
 */
export async function throughGoogle(
  browser: Visitor,
  account: GoogleAccount,
  start: '/api/auth/sign-in/social' | '/api/auth/link-social',
  scopes?: string[],
) {
  const { status, body } = await browser.post<{ url: string }>(start, {
    provider: 'google',
    scopes,
    callbackURL: '/profile',
    errorCallbackURL: '/sign-in',
  });
  if (status !== 200) throw new Error(`No Google: ${JSON.stringify(body)}`);
  const { searchParams: asked } = new URL(body.url);
  const answer = new URLSearchParams({
    state: asked.get('state')!,
    code: Buffer.from(JSON.stringify(account)).toString('base64url'),
  });
  const back = await browser.send(`/api/auth/callback/google?${answer}`);
  const { pathname, searchParams } = new URL(
    back.headers.get('location')!,
    browser.site,
  );
  return {
    scopes: asked.get('scope')!.split(' '),
    page: pathname,
    error: searchParams.get('error'),
  };
}

/** The admin, who set a password before the tests began. */
export async function signInAsAdmin() {
  const admin = new Visitor();
  const { status, body } = await signIn(
    { email: ADMIN_EMAIL },
    PASSWORD,
    admin,
  );
  if (status !== 200) throw new Error(`No admin: ${JSON.stringify(body)}`);
  return admin;
}

/** A new librarian, invited by the admin and already signed in. */
export async function signInAsLibrarian(name: string) {
  const admin = await signInAsAdmin();
  const librarian = Object.assign(new Visitor(), { email: uniqueEmail(name) });
  const { body } = await admin.post<LibrarianInvite>('/api/manage/librarians', {
    name,
    email: librarian.email,
  });
  await choosePassword(body.inviteUrl!);
  await signIn(librarian, PASSWORD, librarian);
  return librarian;
}

export async function addBook(
  librarian: Visitor,
  fields: Record<string, string>,
): Promise<ManagedBook> {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  const { status, body } = await librarian.post<ManagedBook>(
    '/api/manage/books',
    form,
  );
  if (status !== 201) throw new Error(`Not added: ${JSON.stringify(body)}`);
  return body;
}

export const bookAsSeenBy = async (reader: Visitor, id: number) =>
  (await reader.get<CatalogueBook>(`/api/books/${id}`)).body;

/** Puts a new book on the shelf, and lends it to a reader until some day. */
export async function lendNewBook(
  librarian: Visitor,
  reader: Visitor,
  { dueOn, ...book }: { title: string; city: string; dueOn: string },
): Promise<MyRequest> {
  const { id } = await addBook(librarian, { ownerName: 'Sara Owner', ...book });
  const { body } = await reader.post<MyRequest>(`/api/books/${id}/requests`);
  const lent = await librarian.post(`/api/manage/requests/${body.id}/accept`, {
    dueOn,
  });
  if (lent.status !== 200) {
    throw new Error(`Not lent: ${JSON.stringify(lent.body)}`);
  }
  return body;
}

/**
 * Moves a loan back in time, to have started ten days before it was due.
 * Waiting for the due date would make for a long test.
 */
export function makeOverdue(requestId: number, daysLate = 2) {
  const dueOn = addDays(clubClock(new Date()).day, -daysLate);
  return runSql(
    inject('env').DATABASE_URL_UNPOOLED!,
    'update borrow_request set responded_at = $2, due_at = $3 where id = $1',
    [requestId, endOfClubDay(addDays(dueOn, -10)), endOfClubDay(dueOn)],
  );
}
