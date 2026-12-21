import { inject } from 'vitest';
import type {
  CatalogueBook,
  LibrarianInvite,
  ManagedBook,
  Me,
} from '../../src/contract.js';
import { ADMIN_EMAIL, type CaughtEmail } from './setup.js';

export const PASSWORD = 'correct horse battery';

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
  const deadline = Date.now() + 15_000;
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

export async function joinAsReader(name: string, city: string) {
  const reader = new Visitor();
  const address = uniqueEmail(name);
  const { status, body } = await reader.post('/api/auth/sign-up/email', {
    name,
    email: address,
    password: PASSWORD,
    city,
  });
  if (status !== 200) throw new Error(`Sign-up failed: ${JSON.stringify(body)}`);
  return Object.assign(reader, { email: address, name });
}

/**
 * Signs in as the admin, who first sets a password through the emailed link.
 * The files share one admin, so whichever gets here first does that part.
 */
export async function signInAsAdmin() {
  const admin = new Visitor();
  const signIn = () =>
    admin.post('/api/auth/sign-in/email', {
      email: ADMIN_EMAIL,
      password: PASSWORD,
    });
  if ((await signIn()).status === 200) return admin;

  await admin.post('/api/auth/request-password-reset', { email: ADMIN_EMAIL });
  const token = new URL(
    linkIn(await email(ADMIN_EMAIL, 'Set a new password')),
    admin.site,
  ).searchParams.get('token');
  await admin.post('/api/auth/reset-password', {
    newPassword: PASSWORD,
    token,
  });
  const { status, body } = await signIn();
  if (status !== 200) throw new Error(`No admin: ${JSON.stringify(body)}`);
  return admin;
}

/** A new librarian, invited by the admin and already signed in. */
export async function signInAsLibrarian(name: string) {
  const admin = await signInAsAdmin();
  const librarian = Object.assign(new Visitor(), { email: uniqueEmail(name) });
  const { body } = await admin.post<LibrarianInvite>(
    '/api/manage/librarians',
    { name, email: librarian.email },
  );
  await librarian.post('/api/auth/reset-password', {
    newPassword: PASSWORD,
    token: new URL(body.inviteUrl!).searchParams.get('token'),
  });
  await librarian.post('/api/auth/sign-in/email', {
    email: librarian.email,
    password: PASSWORD,
  });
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
