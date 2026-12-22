import 'server-only';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import type { CityWithBooks, Me } from '@contract';
import { API } from './api-address';
import { homeFor, withQuery } from './paths';

/** Asks the API as the person looking at the page, by passing on their cookie. */
async function ask(path: string): Promise<Response> {
  const cookie = (await headers()).get('cookie') ?? '';
  return fetch(new URL(path, API), { headers: { cookie }, cache: 'no-store' });
}

/** Reads something for a signed-in page. The API decides who may see it. */
export async function read<T>(path: string): Promise<T> {
  const response = await ask(path);
  if (response.ok) return (await response.json()) as T;
  if (response.status === 401) redirect('/sign-in');
  // The home page sends each person to their own side of the library.
  if (response.status === 403) redirect('/');
  if (response.status === 400 || response.status === 404) notFound();
  throw new Error(`The API answered ${response.status} to ${path}`);
}

/** The same, for something that may have gone: null in place of a 404 page. */
export async function readIfThere<T>(path: string): Promise<T | null> {
  const response = await ask(path);
  if (response.status === 404) return null;
  if (response.ok) return (await response.json()) as T;
  return read<T>(path);
}

/** Who is looking, or null. Asked once, however many components want to know. */
export const getMe = cache(async (): Promise<Me | null> => {
  const signedIn = (await cookies())
    .getAll()
    .some(({ name }) => name.endsWith('session_token'));
  if (!signedIn) return null;

  const response = await ask('/api/me');
  if (response.ok) return (await response.json()) as Me;
  if (response.status === 401 || response.status === 404) return null;
  throw new Error(`The API answered ${response.status} to /api/me`);
});

/** Anyone with an account. A page can say where they come back to. */
export async function requireSignedIn(next?: string): Promise<Me> {
  return (await getMe()) ?? redirect(withQuery('/sign-in', { next }));
}

export async function requireStaff(): Promise<Me> {
  const me = await requireSignedIn();
  if (me.role === 'reader') redirect(homeFor(me.role));
  return me;
}

export async function requireAdmin(): Promise<Me> {
  const me = await requireStaff();
  if (me.role !== 'admin') redirect(homeFor(me.role));
  return me;
}

/** Cities with books. The same for everyone, so a minute-old answer will do. */
export const getCities = cache(async (): Promise<CityWithBooks[]> => {
  const response = await fetch(new URL('/api/cities', API), {
    next: { revalidate: 60 },
  });
  if (!response.ok) {
    throw new Error(`The API answered ${response.status} to /api/cities`);
  }
  return (await response.json()) as CityWithBooks[];
});
