import type { Role } from '@contract';

/** Where someone lands once they are signed in. */
export const homeFor = (role: Role) =>
  role === 'reader' ? '/books' : '/manage/requests';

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

/** One search value as text, whatever was typed into the address. */
export function single(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? '';
}
