import type { Role } from '@contract';

/** Where someone lands once they are signed in. */
export const homeFor = (role: Role) =>
  role === 'reader' ? '/books' : '/manage/requests';

/**
 * Librarians borrow books too, so they have two sides to the site. The address
 * says which one they are on.
 */
export const isAtDesk = (pathname: string) =>
  pathname === '/manage' || pathname.startsWith('/manage/');

const HERE = 'http://here.invalid';

/**
 * The page to go back to after signing in. Only ever one of ours: browsers read
 * "//other.site", "/\other.site" and "/.//other.site" as another website.
 */
export function safeNext(next: string | string[] | undefined): string | null {
  if (typeof next !== 'string' || !next.startsWith('/')) return null;
  const url = URL.parse(next, HERE);
  if (url?.origin !== HERE || url.pathname.startsWith('//')) return null;
  return url.pathname + url.search;
}

type Values = Record<string, string | number | null | undefined>;

/** "/books?q=lake&page=2", leaving out whatever is empty. */
export function withQuery(path: string, values: Values): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value) query.set(name, String(value));
  }
  return query.size ? `${path}?${query}` : path;
}

/**
 * The sign-in page, as the place to come back to from Google or from a link in
 * an email. Better Auth turns down addresses with a bare asterisk in them.
 */
export const signInAgain = (values: Values): string =>
  withQuery('/sign-in', values).replaceAll('*', '%2A');

/** One search value as text, whatever was typed into the address. */
export function single(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}

/** A number that names something in an address, or null when it is not one. */
export function idIn(value: string | string[] | undefined): number | null {
  const id = Number(single(value));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** A choice in an address, or empty when it is not one of ours. */
export const oneOf = <K extends string>(
  choices: Record<K, string>,
  value: string,
): K | '' => (Object.hasOwn(choices, value) ? (value as K) : '');
