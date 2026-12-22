import { type NextRequest, NextResponse } from 'next/server';
import { API } from './lib/api-address';

/**
 * Runs before a page is drawn.
 *
 * Passes /api on to the API, so the browser only ever talks to this site. On
 * Vercel none of that reaches here: vercel.json sends /api there directly.
 *
 * Sends signed-out visitors to the sign-in page. This only looks for a cookie.
 * The API decides what each person may see.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith('/api/')) {
    return NextResponse.rewrite(new URL(pathname + search, API));
  }

  const signedIn = request.cookies
    .getAll()
    .some(({ name }) => name.endsWith('session_token'));
  if (signedIn) return NextResponse.next();

  const signIn = new URL('/sign-in', request.url);
  signIn.searchParams.set('next', pathname + search);
  return NextResponse.redirect(signIn);
}

export const config = {
  matcher: [
    '/api/:path*',
    '/books/:path*',
    '/requests/:path*',
    '/profile/:path*',
    '/manage/:path*',
  ],
};
