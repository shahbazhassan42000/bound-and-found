import { beforeAll, describe, expect, inject, it } from 'vitest';
import type { ManagedBook, MyRequest } from '../../src/contract.js';
import { runSql } from './database.js';
import {
  addBook,
  joinAsReader,
  signInAsAdmin,
  signInAsLibrarian,
  Visitor,
} from './support.js';

/*
 * Reads the real pages, as the server sends them, through the eyes of each kind
 * of person. Skipped unless the site has been built.
 */

const CITY = 'Bahawalpur';
type Reader = Awaited<ReturnType<typeof joinAsReader>>;

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&#x27;': "'",
  '&lt;': '<',
  '&gt;': '>',
};

/** What a page says, without its markup. */
function wordsOf(html: string): string {
  return html
    .replace(/<(script|style)\b.*?<\/\1>/gs, ' ')
    .replace(/<!--.*?-->/gs, '')
    .replace(/<\/?(?:bdi|span|a|time)\b[^>]*>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:amp|quot|lt|gt|#x27);/g, (entity) => ENTITIES[entity]!)
    .replace(/\s+/g, ' ');
}

async function open(visitor: Visitor, path: string) {
  const response = await visitor.send(path);
  const html = await response.text();
  return { response, html, words: wordsOf(html) };
}

/** Follows redirects, including the ones Next sends once a page has started. */
async function endsUpAt(visitor: Visitor, start: string): Promise<string> {
  let path = start;
  for (let hop = 0; hop < 5; hop += 1) {
    const { response, html } = await open(visitor, path);
    const next =
      response.headers.get('location') ??
      /http-equiv="refresh" content="\d+;url=([^"]+)"/.exec(html)?.[1];
    if (!next) return path;
    const url = new URL(next.replaceAll('&amp;', '&'), visitor.site);
    if (url.origin !== visitor.site) return url.href;
    path = url.pathname + url.search;
  }
  throw new Error(`${start} never stops redirecting`);
}

/** The answer to a page that is not there, or not for this person to see. */
const NOT_FOUND = 'NEXT_HTTP_ERROR_FALLBACK;404';

describe.skipIf(!inject('hasPages')).concurrent('the pages', () => {
  let librarian: Awaited<ReturnType<typeof signInAsLibrarian>>;
  let first: Reader;
  let second: Reader;
  /** Stays on the shelf. */
  let book: ManagedBook;
  /** Goes out on loan, and comes back. */
  let lent: ManagedBook;

  beforeAll(async () => {
    librarian = await signInAsLibrarian('Parveen Pages');
    const owner = {
      ownerName: 'Omar Owner',
      ownerContact: '0300 7654321',
      city: CITY,
    };
    [first, second, book, lent] = await Promise.all([
      joinAsReader('Iqra First', CITY),
      joinAsReader('Bilal Second', CITY),
      addBook(librarian, { ...owner, title: 'The Crow Eaters & <Others>' }),
      addBook(librarian, { ...owner, title: 'Ice-Candy-Man' }),
    ]);
  });

  it('ask a new visitor for their city, once', async () => {
    const visitor = new Visitor();
    const welcome = await open(visitor, '/');
    expect(welcome.response.status).toBe(200);
    expect(welcome.words).toContain('Your next book is already in your city');
    expect(welcome.words).toContain('Which city are you in?');
    expect(welcome.html).toContain(String.raw`\"asked\":false`);

    const headers = { cookie: `city=${CITY}` };
    const later = await (
      await fetch(new URL('/', visitor.site), { headers })
    ).text();
    expect(wordsOf(later)).toContain(`You are in ${CITY}. Change city`);
    expect(later).toContain(String.raw`\"asked\":true`);
  });

  it('send signed-out people to sign in, and back again', async () => {
    const visitor = new Visitor();
    expect(await endsUpAt(visitor, `/books/${book.id}`)).toBe(
      `/sign-in?next=%2Fbooks%2F${book.id}`,
    );
    expect(await endsUpAt(visitor, '/manage/requests')).toBe(
      '/sign-in?next=%2Fmanage%2Frequests',
    );
    expect(await endsUpAt(first, `/sign-in?next=/books/${book.id}`)).toBe(
      `/books/${book.id}`,
    );
  });

  it('never send anyone to another site', async () => {
    for (const trick of [
      '//evil.example',
      '/%5Cevil.example',
      '/%09/evil.example',
      '/.//evil.example',
      'https://evil.example',
    ]) {
      expect(await endsUpAt(first, `/sign-in?next=${trick}`)).toBe('/books');
    }
  });

  it('take each person to their own side of the library', async () => {
    const admin = await signInAsAdmin();
    expect(await endsUpAt(first, '/')).toBe('/books');
    expect(await endsUpAt(librarian, '/')).toBe('/manage/requests');
    expect(await endsUpAt(librarian, '/books')).toBe('/manage/requests');
    expect(await endsUpAt(librarian, '/profile')).toBe('/manage/account');
    for (const path of [
      '/manage/requests',
      '/manage/books',
      '/manage/books/new',
      '/manage/alerts',
      '/manage/librarians',
      '/manage/sso',
      '/manage/members/anyone',
    ]) {
      expect(await endsUpAt(first, path)).toBe('/books');
    }
    for (const path of ['/manage/librarians', '/manage/sso']) {
      expect(await endsUpAt(librarian, path)).toBe('/manage/requests');
      expect(await endsUpAt(admin, path)).toBe(path);
    }
  });

  it('show a reader the shelves of their own city', async () => {
    const shelves = await open(first, '/books');
    expect(shelves.words).toContain(`Books in ${CITY}`);
    expect(shelves.words).toContain('The Crow Eaters & <Others>');
    expect(shelves.words).toContain('Available');

    const search = await open(first, '/books?q=nothing%20like%20this');
    expect(search.words).toContain('Nothing here matches “nothing like this”');

    const elsewhere = await joinAsReader('Faraway Fatima', 'Skardu');
    const other = await open(elsewhere, '/books');
    expect(other.words).not.toContain('Crow Eaters');
    expect(other.words).toContain('No books in Skardu yet');
    const hidden = await open(elsewhere, `/books/${book.id}`);
    expect(hidden.html).toContain(NOT_FOUND);
    expect(hidden.html).not.toContain('Crow Eaters');
  });

  it('follow a request from asking to overdue', async () => {
    const page = `/books/${lent.id}`;
    const before = await open(first, page);
    expect(before.words).toContain('How long do you need it?');
    expect(before.words).toContain('Ask for this book');
    // The owner's phone number is not for people who are only looking.
    expect(before.html).not.toContain('7654321');

    // Both had the page open, so both could ask.
    const { body: request } = await first.post<MyRequest>(
      `/api/books/${lent.id}/requests`,
      { days: 45, note: 'For the Eid holidays' },
    );
    const late = await second.post<MyRequest>(`/api/books/${lent.id}/requests`);

    expect((await open(first, page)).words).toContain(
      'You have asked for this book',
    );
    const [profile, desk] = await Promise.all([
      open(second, '/profile'),
      open(librarian, '/manage/requests'),
    ]);
    expect(profile.words).toContain('You are number 2 in line');
    expect(desk.words).toMatch(
      /Iqra First .*for 45 days \(30 is usual\).*“For the Eid holidays”.*Accept Decline.*Bilal Second.*Number 2 in line.*Decline/,
    );

    const accepted = await librarian.post(
      `/api/manage/requests/${request.id}/accept`,
      {
        dueOn: new Date(Date.now() + 40 * 86_400_000)
          .toISOString()
          .slice(0, 10),
        note: 'Collect it after Friday prayers',
      },
    );
    expect(accepted.status).toBe(200);

    const [mine, theirs, loans] = await Promise.all([
      open(first, '/profile'),
      open(second, '/profile'),
      open(librarian, '/manage/loans'),
    ]);
    expect(mine.words).toContain('With you now');
    expect(mine.words).toContain('Date due');
    expect(mine.words).toContain('0300 7654321');
    expect(mine.words).toContain('Collect it after Friday prayers');
    expect(mine.words).not.toContain('Overdue return');
    expect(theirs.words).toContain(
      'Sorry, this book went to another reader who asked for it before you did',
    );
    expect(theirs.words).not.toContain('7654321');
    expect(late.status).toBe(201);
    expect(loans.words).toContain('With Iqra First');
    expect(loans.words).not.toContain('Overdue return');

    await makeOverdue(request.id);
    const [overdueReader, overdueDesk] = await Promise.all([
      open(first, '/profile'),
      open(librarian, '/manage/loans'),
    ]);
    expect(overdueReader.words).toContain('Overdue return');
    expect(overdueDesk.words).toContain('Overdue return');
    expect(overdueDesk.words).toMatch(/On loan\d* ?\d* ?overdue|\d+ overdue/);

    await librarian.post(`/api/manage/requests/${request.id}/return`);
    const [after, history] = await Promise.all([
      open(first, '/profile'),
      open(librarian, '/manage/history'),
    ]);
    expect(after.words).toMatch(/Returned on \d+ \w+ \d{4}\. Thank you/);
    expect(history.words).toMatch(/Iqra First borrowed it on .* and returned it/);
    expect(history.words).toContain('another reader had asked first');
  });

  it('show a member’s card to them and to librarians, but not all of it', async () => {
    const hina = await joinAsReader('Hina Card', CITY);
    expect((await open(hina, '/profile')).words).toContain(
      'Add a photo, a member tag or a few words about yourself.',
    );

    const form = new FormData();
    const profile = {
      name: 'Hina Card',
      tag: 'Night reader',
      bio: 'Mostly on trains',
      gender: 'woman',
      birthDate: '1991-03-04',
    };
    for (const [name, value] of Object.entries(profile)) form.set(name, value);
    await hina.put('/api/me/profile', form);
    const { id } = await hina.me();

    const [own, seen] = await Promise.all([
      open(hina, '/profile'),
      open(librarian, `/manage/members/${id}`),
    ]);
    for (const { words } of [own, seen]) {
      expect(words).toMatch(
        /Reader In the club since \w+ \d{4} .*Hina Card.*Night reader.*Mostly on trains.*City Bahawalpur.*Email hina/,
      );
    }
    expect(own.words).toContain('Gender Woman Date of birth 4 March 1991 Age');
    // Not in what the page says, nor anywhere else in what is sent.
    expect(seen.html).not.toMatch(/1991|woman|birth/i);
    expect((await open(librarian, '/manage/members/nobody')).html).toContain(
      NOT_FOUND,
    );
  });

  it('open every page of the library desk', async () => {
    const admin = await signInAsAdmin();
    const pages: [path: string, says: string][] = [
      ['/manage/requests', 'to answer'],
      ['/manage/loans', 'on loan'],
      ['/manage/history', 'History'],
      ['/manage/books', 'Add a book'],
      ['/manage/books?q=crow&status=available', 'The Crow Eaters & <Others>'],
      ['/manage/books/new', 'City the owner lives in'],
      [`/manage/books/${book.id}`, 'Take it off the shelf'],
      ['/manage/alerts', 'A request has waited more than 24 hours'],
      ['/manage/alerts', 'Send me email alerts'],
      ['/manage/account', 'Change my password'],
      ['/manage/account', 'Edit my profile'],
      ['/manage/librarians', 'Parveen Pages'],
      ['/manage/sso', 'Give their IT team these two addresses'],
    ];
    const opened = await Promise.all(
      pages.map(async ([path]) => ({ path, ...(await open(admin, path)) })),
    );
    for (const [index, { path, response, words }] of opened.entries()) {
      expect(response.status, path).toBe(200);
      expect(words, path).toContain(pages[index]![1]);
      expect(words, path).not.toContain('This page did not load');
    }
    const missing = await open(admin, '/manage/books/999999');
    expect(missing.html).toContain(NOT_FOUND);
  });

  it('come with their security headers, and are never kept by a cache', async () => {
    const { response } = await open(first, '/books');
    const policy = response.headers.get('content-security-policy');
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(response.headers.get('cache-control')).toMatch(/no-store/);
    const api = await first.get('/api/me');
    expect(api.headers.get('cache-control')).toBe('private, no-store');
  });
});

/** Waiting for the due date would make for a long test. */
const makeOverdue = (requestId: number) =>
  runSql(
    inject('env').DATABASE_URL_UNPOOLED!,
    `update borrow_request
     set due_at = now() - interval '2 days'
     where id = $1`,
    [requestId],
  );
