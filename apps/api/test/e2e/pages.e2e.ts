import sharp from 'sharp';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { addDays, clubClock } from '../../src/common/dates.js';
import type { BookOffer, ManagedBook, MyRequest } from '../../src/contract.js';
import {
  addBook,
  joinAsReader,
  lendNewBook,
  makeOverdue,
  signInAsAdmin,
  signInAsLibrarian,
  signUp,
  Visitor,
} from './support.js';

/*
 * Reads the real pages, as the server sends them, through the eyes of each kind
 * of person. Skipped unless the site has been built.
 */

const CITY = 'Bahawalpur';
const today = clubClock(new Date()).day;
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
    for (const page of ['requests', 'profile', 'manage/requests']) {
      expect(await endsUpAt(visitor, `/${page}`)).toBe(
        `/sign-in?next=${encodeURIComponent(`/${page}`)}`,
      );
    }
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

  it('show anyone the privacy policy and the terms, and link to them', async () => {
    const visitor = new Visitor();
    const [privacy, terms, front, join, profile] = await Promise.all([
      open(visitor, '/privacy'),
      open(visitor, '/terms'),
      open(visitor, '/'),
      open(visitor, '/sign-up'),
      open(first, '/profile'),
    ]);
    expect(privacy.response.status).toBe(200);
    expect(privacy.words).toMatch(
      /Privacy policy Last changed on \d+ \w+ \d{4} In short: we keep what a lending library needs/,
    );
    expect(privacy.words).toContain(
      'information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.',
    );
    expect(privacy.html).toContain(
      'href="https://developers.google.com/terms/api-services-user-data-policy"',
    );
    expect(terms.response.status).toBe(200);
    expect(terms.words).toMatch(
      /Terms of service Last changed on \d+ \w+ \d{4} In short: look after what you borrow/,
    );
    for (const { html } of [front, join, profile, privacy, terms]) {
      expect(html).toMatch(/href="\/(privacy|terms)"/);
    }
    for (const { html } of [front, join, profile]) {
      expect(html).toContain('href="/privacy"');
      expect(html).toContain('href="/terms"');
    }
  });

  it('take each person to their own side of the library', async () => {
    const admin = await signInAsAdmin();
    const lead = (who: Visitor, paths: string[], to?: string) =>
      Promise.all(
        paths.map(async (path) =>
          expect(await endsUpAt(who, path), path).toBe(to ?? path),
        ),
      );
    const deskPages = [
      '/',
      '/manage/requests',
      '/manage/books',
      '/manage/books/new',
      `/manage/books/${book.id}`,
      `/manage/books/${book.id}/edit`,
      '/manage/readers',
      '/manage/users',
      '/manage/alerts',
      '/manage/librarians',
      '/manage/sso',
      '/manage/members/anyone',
    ];
    const adminsOnly = ['/manage/users', '/manage/librarians', '/manage/sso'];
    await Promise.all([
      lead(first, deskPages, '/books'),
      lead(librarian, ['/', ...adminsOnly], '/manage/requests'),
      lead(admin, adminsOnly),
    ]);
  });

  it('let librarians change to the reader’s side, and back', async () => {
    const [omar, admin] = await Promise.all([
      signInAsLibrarian('Omar Both Sides'),
      signInAsAdmin(),
    ]);
    const sides = (html: string) =>
      /<nav aria-label="Use the library as".*?<\/nav>/s.exec(html)?.[0] ?? '';
    const [desk, shelves] = [
      await open(omar, '/manage/requests'),
      await open(omar, '/books'),
    ];
    expect(wordsOf(sides(desk.html)).trim()).toBe('LibrarianReader');
    expect(sides(desk.html)).toMatch(/aria-current="true"[^>]*>Librarian</);
    expect(sides(shelves.html)).toMatch(/aria-current="true"[^>]*>Reader</);
    expect(sides((await open(admin, '/manage/users')).html)).toContain('Admin');
    // Readers have only the one.
    expect(sides((await open(first, '/books')).html)).toBe('');

    // Nobody asked librarians where they live, until now.
    expect(shelves.words).toContain('Which city are you in?');
    await omar.put('/api/me/city', { city: CITY });
    expect((await open(omar, '/books')).words).toContain(`Books in ${CITY}`);
    for (const [path, says] of [
      [`/books/${book.id}`, 'Ask for this book'],
      ['/requests', 'You have not asked for a book yet'],
      ['/profile', 'See my requests'],
    ] as const) {
      expect(await endsUpAt(omar, path)).toBe(path);
      expect((await open(omar, path)).words).toContain(says);
    }
  });

  it('offer Google as a way in, and say why a link brought them back', async () => {
    const visitor = new Visitor();
    const [signInPage, signUpPage] = await Promise.all([
      open(visitor, '/sign-in'),
      open(visitor, '/sign-up'),
    ]);
    expect(signInPage.words).toMatch(
      /Sign in with Google .*or with your email .*Email .*Password/,
    );
    expect(signUpPage.words).toMatch(
      /Sign up with Google .*or with your email .*Full name .*The city you live in/,
    );
    for (const [query, says] of [
      ['confirmed=1', 'Your email is confirmed. You can sign in.'],
      ['ready=1', 'Your password is set. Sign in with it.'],
      ['confirmed=1&error=TOKEN_EXPIRED', 'That link has expired.'],
      ['error=account_halted', 'Your account is on hold'],
      ['error=email_not_verified', 'Join with your email instead'],
      ['error=something_new', 'That sign-in did not go through.'],
    ]) {
      expect((await open(visitor, `/sign-in?${query}`)).words).toContain(says);
    }
    // Joining is not enough to look around.
    const early = await signUp('Early Bird', CITY);
    expect(await endsUpAt(early, '/books')).toBe('/sign-in?next=%2Fbooks');
  });

  it('show their picture beside the bell, or their initials', async () => {
    const reader = await joinAsReader('Mina Bano Khan', CITY);
    const corner = async () =>
      /aria-label="Your account, Mina Bano Khan".*?<\/button>/s.exec(
        (await open(reader, '/books')).html,
      )?.[0];
    expect(await corner()).toMatch(/aria-hidden="true">MK</);

    const form = new FormData();
    form.set('name', 'Mina Bano Khan');
    const face = sharp({
      create: { width: 9, height: 9, channels: 3, background: '#7a3b3b' },
    });
    form.set('photo', new Blob([await face.png().toBuffer()]), 'me.png');
    await reader.put('/api/me/profile', form);
    expect(await corner()).toMatch(/<img src="\/api\/photos\/[^"]+\.webp"/);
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
    const [waiting, profile, desk] = await Promise.all([
      open(second, '/requests'),
      open(second, '/profile'),
      open(librarian, '/manage/requests'),
    ]);
    expect(waiting.words).toMatch(
      /My requests .*Waiting for an answer .*You are number 2 in line/,
    );
    expect(profile.words).toContain(
      'You have no books just now, and 1 request is waiting for an answer.',
    );
    expect(desk.words).toMatch(
      /Iqra First .*for 45 days \(30 is usual\).*“For the Eid holidays”.*Accept Decline.*Bilal Second.*Number 2 in line.*Decline/,
    );

    const accepted = await librarian.post(
      `/api/manage/requests/${request.id}/accept`,
      {
        dueOn: addDays(today, 40),
        note: 'Collect it after Friday prayers',
      },
    );
    expect(accepted.status).toBe(200);

    const [mine, theirs, loans] = await Promise.all([
      open(first, '/requests'),
      open(second, '/requests'),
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

    // The reader who missed it can ask to hear when it is back, on its page.
    expect(theirs.html).toContain(`href="${page}"`);

    await makeOverdue(request.id);
    const [overdueReader, ownCard, overdueDesk, readers] = await Promise.all([
      open(first, '/requests'),
      open(first, '/profile'),
      open(librarian, '/manage/loans'),
      open(librarian, '/manage/readers?show=overdue&q=iqra'),
    ]);
    expect(overdueReader.words).toContain('Overdue return');
    expect(ownCard.words).toContain('Returns 1 book overdue now');
    expect(ownCard.words).toContain('You have 1 book now.');
    expect(overdueDesk.words).toContain('Overdue return');
    expect(overdueDesk.words).toMatch(/On loan\d* ?\d* ?overdue|\d+ overdue/);
    expect(readers.words).toMatch(
      /Iqra First .*Borrowed 1 book so far, and has 1 now Ice-Candy-Man ?2 days late/,
    );

    await librarian.post(`/api/manage/requests/${request.id}/return`);
    const { id } = await first.me();
    const [earlier, after, history, card] = await Promise.all([
      open(first, '/requests'),
      open(first, '/profile'),
      open(librarian, '/manage/history'),
      open(librarian, `/manage/members/${id}`),
    ]);
    expect(earlier.words).toMatch(
      /Earlier requests .*Returned on \d+ \w+ \d{4}\. Thank you/,
    );
    expect(history.words).toMatch(
      /Iqra First borrowed it on .* and returned it/,
    );
    expect(history.words).toContain('another reader had asked first');
    for (const { words } of [after, card]) {
      expect(words).toMatch(
        /Returns 1 book returned, late Ice-Candy-Man, 2 days late in \w+ \d{4}/,
      );
    }
    expect(card.words).toMatch(
      /Books they have borrowed .*Ice-Candy-Man .*Lent by Parveen Pages .* to .* 2 days late/,
    );
  });

  it('tell the story of a book, with names only for librarians', async () => {
    const reader = await joinAsReader('Sana Once', CITY);
    const { id, book: hers } = await lendNewBook(librarian, reader, {
      title: 'Aangan',
      city: CITY,
      dueOn: addDays(today, 10),
    });
    const [preview, page, untouched, fresh] = await Promise.all([
      open(librarian, `/manage/books/${hers.id}`),
      open(second, `/books/${hers.id}`),
      open(librarian, `/manage/books/${book.id}`),
      open(second, `/books/${book.id}`),
    ]);
    // It is on loan, so it cannot go yet.
    expect(preview.words).not.toContain('Delete');
    expect(preview.words).toMatch(
      /Aangan .*Now .*With Sana Once until .*Owner Sara Owner .*Added .* by Parveen Pages .*Lending history Lent once Sana Once Lent by Parveen Pages Out since \d+ \w+ \d{4} Due .*10 days left/,
    );
    expect(page.words).toMatch(
      /Who had it before Lent once Out since \d+ \w+ \d{4}/,
    );
    expect(page.html).not.toContain('Sana');
    expect(untouched.words).toContain('Nobody has borrowed it yet.');
    expect(fresh.words).toContain('Nobody yet. You could be the first.');

    await librarian.post(`/api/manage/requests/${id}/return`);
    const { id: readerId } = await reader.me();
    const [later, member] = await Promise.all([
      open(librarian, `/manage/books/${hers.id}`),
      open(librarian, `/manage/members/${readerId}`),
    ]);
    for (const { words } of [later, member]) {
      expect(words).toMatch(/\d{4} to \d+ \w+ \d{4} Returned on time/);
    }
  });

  it('keep a hidden book from readers, and say so at the desk', async () => {
    const shy = await addBook(librarian, {
      title: 'Not For Now',
      ownerName: 'Sara Owner',
      city: CITY,
    });
    const page = `/books/${shy.id}`;
    const hide = (hidden: boolean) =>
      librarian.put(`/api/manage${page}/hidden`, { hidden });
    await hide(true);
    const [shelves, gone, desk, preview] = await Promise.all([
      open(second, '/books?q=not%20for'),
      open(second, page),
      open(librarian, '/manage/books?status=hidden&q=not%20for'),
      open(librarian, `/manage${page}`),
    ]);
    expect(shelves.words).not.toContain('Not For Now');
    expect(gone.html).toContain(NOT_FOUND);
    for (const { words } of [desk, preview]) {
      expect(words).toMatch(
        /Not For Now .*Hidden Readers cannot see it .*Show to readers/,
      );
    }
    await hide(false);
    const again = await open(librarian, `/manage${page}`);
    expect(again.words).toMatch(/Now Available .*Hide from readers.*Delete/);
    expect((await open(second, page)).words).toContain('Ask for this book');
  });

  it('let a reader ask to keep a book longer, and a librarian answer', async () => {
    const reader = await joinAsReader('Zoya Longer', CITY);
    const { id } = await lendNewBook(librarian, reader, {
      title: 'Twilight in Delhi',
      city: CITY,
      dueOn: addDays(today, 10),
    });
    const longer = `/requests/${id}/more-time`;
    expect((await open(reader, '/requests')).words).toContain(
      'Ask for more time',
    );

    await reader.post(`/api${longer}`, {
      dueOn: addDays(today, 30),
      note: 'Halfway through',
    });
    const [asking, desk, loans] = await Promise.all([
      open(reader, '/requests'),
      open(librarian, '/manage/requests'),
      open(librarian, '/manage/loans'),
    ]);
    expect(asking.words).toMatch(
      /You asked .* to keep it until \w+ \d+ \w+\. A librarian will answer soon/,
    );
    expect(asking.words).not.toContain('Ask for more time');
    expect(desk.words).toMatch(
      /Zoya Longer .*Asked .* to keep it until \w+ \d+ \w+ It is due back on \w+ \d+ \w+ “Halfway through” Accept Decline/,
    );
    expect(loans.words).toMatch(
      /They would like to keep it until \w+ \d+ \w+ Accept Decline/,
    );

    await librarian.post(`/api/manage${longer}/accept`, {
      dueOn: addDays(today, 20),
      note: 'A little less than that',
    });
    const [given, extended] = await Promise.all([
      open(reader, '/requests'),
      open(librarian, '/manage/loans'),
    ]);
    expect(given.words).toMatch(
      /You were given more time .* The librarian wrote A little less than that I’ve given it back Ask for more time/,
    );
    expect(extended.words).toContain(
      'They were given more time. It was first due on',
    );
  });

  it('let a reader say they gave a book back, and a librarian check', async () => {
    const reader = await joinAsReader('Rida Returner', CITY);
    const { id } = await lendNewBook(librarian, reader, {
      title: 'Udaas Naslain',
      city: CITY,
      dueOn: addDays(today, 10),
    });
    const back = `/requests/${id}/given-back`;
    expect((await open(reader, '/requests')).words).toContain(
      'I’ve given it back Ask for more time',
    );

    await reader.post(`/api${back}`, { returnedOn: today });
    const [told, desk, loans] = await Promise.all([
      open(reader, '/requests'),
      open(librarian, '/manage/requests'),
      open(librarian, '/manage/loans'),
    ]);
    expect(told.words).toMatch(
      /You told us [\w ]+ that you gave it back on \w+ \d+ \w+\. A librarian will check with Sara Owner soon\. Undo this/,
    );
    expect(told.words).not.toContain('Ask for more time');
    expect(told.words).not.toContain('I’ve given it back');
    expect(desk.words).toMatch(
      /Rida Returner .*?Says it went back on \w+ \d+ \w+\. Told us [\w ]+\. It is due back on \w+ \d+ \w+ Yes, it is back Not back yet/,
    );
    const card = loans.html
      .split('<li')
      .find((part) => part.includes('Udaas Naslain'));
    expect(wordsOf(card ?? '')).toMatch(
      /They say it went back on \w+ \d+ \w+ Yes, it is back Not back yet/,
    );
    expect(card).not.toContain('Mark as returned');

    await librarian.post(`/api/manage${back}/decline`, {
      note: 'Sara has not had it yet',
    });
    expect((await open(reader, '/requests')).words).toMatch(
      /You told us you gave it back on \w+ \d+ \w+, but [\w ]+ a librarian could not confirm that Sara Owner has it\. Once they do, tell us again\. The librarian wrote Sara has not had it yet I’ve given it back Ask for more time/,
    );

    await reader.post(`/api${back}`, { returnedOn: today });
    await librarian.post(`/api/manage${back}/accept`, { returnedOn: today });
    expect((await open(reader, '/requests')).words).toMatch(
      /Earlier requests .*Udaas Naslain .*Returned on \d+ \w+ \d{4}\. Thank you/,
    );
  });

  it('let a reader offer a book of their own, and a librarian shelve it', async () => {
    const reader = await joinAsReader('Laila Lender', CITY);
    const form = await open(reader, '/books/offer');
    expect(form.response.status).toBe(200);
    expect(form.words).toContain('Lend a book of yours');
    expect(form.words).toContain(
      'Once it is on the shelf, readers in its city will see your name as its owner.',
    );
    expect(form.html).toMatch(/name="city"[^>]*value="Bahawalpur"/);
    const signedOut = await endsUpAt(new Visitor(), '/books/offer');
    expect(signedOut).toBe('/sign-in?next=%2Fbooks%2Foffer');

    const offered = async (title: string) =>
      (
        await reader.post<BookOffer>('/api/offers', {
          title,
          city: CITY,
          borrowDays: '14',
          note: 'Signed by the author',
        })
      ).body;
    const [kept, sent] = await Promise.all([
      offered('Mirat-ul-Uroos'),
      offered('Ibn-ul-Waqt'),
    ]);
    const asked = await open(reader, '/requests');
    expect(asked.words).toMatch(
      /Books you offered .*Mirat-ul-Uroos You offered it just now, to lend in Bahawalpur\. A librarian will answer soon\. Take back this offer/,
    );

    // The desk shows it below the requests, with the way to answer it.
    const desk = await open(librarian, '/manage/requests');
    expect(desk.words).toMatch(
      /Books readers would like to lend .*Mirat-ul-Uroos Laila Lender .*Offered just now, to lend in Bahawalpur for 14 days “Signed by the author” Put it on the shelf Decline/,
    );
    expect(desk.html).toContain(`href="/manage/books/new?offer=${kept.id}"`);

    // The book form starts from the offer.
    const shelving = await open(
      librarian,
      `/manage/books/new?offer=${kept.id}`,
    );
    expect(shelving.words).toMatch(
      /Back to the requests Put Mirat-ul-Uroos on the shelf Offered just now by Laila Lender/,
    );
    expect(shelving.html).toMatch(/name="title"[^>]*value="Mirat-ul-Uroos"/);
    expect(shelving.html).toMatch(/name="ownerName"[^>]*value="Laila Lender"/);
    expect(shelving.html).toMatch(/name="borrowDays"[^>]*value="14"/);
    expect(shelving.html).toMatch(
      new RegExp(`type="hidden" name="offerId" value="${kept.id}"`),
    );
    expect(shelving.words).toContain('Put it on the shelf');
    expect(shelving.words).not.toContain('Add this book');

    const shelved = await addBook(librarian, {
      title: 'Mirat-ul-Uroos',
      ownerName: 'Laila Lender',
      city: CITY,
      offerId: String(kept.id),
    });
    await librarian.post(`/api/manage/offers/${sent.id}/decline`, {
      note: 'We have it already',
    });
    const [late, gone, told, theirs] = await Promise.all([
      open(librarian, `/manage/books/new?offer=${kept.id}`),
      open(librarian, '/manage/books/new?offer=999999'),
      open(reader, '/requests'),
      open(reader, `/books/${shelved.id}`),
    ]);
    expect(late.words).toMatch(
      /This offer has been answered Parveen Pages put Mirat-ul-Uroos on the shelf just now\. See the book/,
    );
    expect(late.html).not.toContain('name="offerId"');
    expect(gone.words).toContain('This offer has gone');
    expect(told.words).toMatch(
      /Mirat-ul-Uroos A librarian put it on the shelf on \d+ \w+ \d{4}\. Thank you for lending it\. See its page/,
    );
    expect(told.html).toContain(`href="/books/${shelved.id}"`);
    expect(told.words).toMatch(
      /Ibn-ul-Waqt A librarian could not put it on the shelf \(\d+ \w+ \d{4}\)\. The librarian wrote We have it already/,
    );
    expect(theirs.words).toContain(
      'This is your book. Thank you for lending it. Readers in Bahawalpur can ask to borrow it',
    );
    expect(theirs.words).not.toContain('Ask for this book');
    // Anyone else sees it as a book they can borrow.
    const other = await open(first, `/books/${shelved.id}`);
    expect(other.words).toContain('Ask for this book');
    expect(other.words).not.toContain('This is your book');
  });

  it('tell a reader when a book they are waiting for is back', async () => {
    const [holder, waiting] = await Promise.all([
      joinAsReader('Hadi Holder', CITY),
      joinAsReader('Wania Waiting', CITY),
    ]);
    const { id, book: basti } = await lendNewBook(librarian, holder, {
      title: 'Basti',
      city: CITY,
      dueOn: addDays(today, 10),
    });
    const page = `/books/${basti.id}`;
    expect((await open(waiting, page)).words).toContain(
      'Tell me when it’s back',
    );

    await waiting.call('PUT', `/api${page}/watch`);
    const [shelf, requests, loans] = await Promise.all([
      open(waiting, page),
      open(waiting, '/requests'),
      open(librarian, '/manage/loans'),
    ]);
    expect(shelf.words).toMatch(
      /We will email you as soon as it is back on the shelf\..*Stop waiting for it/,
    );
    expect(requests.words).toMatch(
      /Books you are waiting for .*Basti Another reader has it\./,
    );
    expect(loans.words).toMatch(
      /Hadi Holder .*Another reader is waiting for it to come back\./,
    );

    await librarian.post(`/api/manage/requests/${id}/return`);
    const [back, again] = await Promise.all([
      open(waiting, '/requests'),
      open(waiting, page),
    ]);
    expect(back.words).toContain('It is back on the shelf. Ask for it');
    expect(again.words).toContain('Ask for this book');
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
    const [{ id }, late] = await Promise.all([
      second.me(),
      signUp('Laiba Later', CITY),
    ]);
    const pages: [path: string, says: string][] = [
      ['/manage/requests', 'to answer'],
      ['/manage/loans', 'on loan'],
      ['/manage/history', 'History'],
      ['/manage/books', 'Add a book'],
      ['/manage/books?q=crow&status=available', 'The Crow Eaters & <Others>'],
      ['/manage/books/new', 'City the owner lives in'],
      [`/manage/books/${book.id}`, 'Lending history'],
      [`/manage/books/${book.id}/edit`, 'Delete it from the library'],
      ['/manage/readers', 'Borrowed'],
      ['/manage/readers?q=bilal%20second', 'Has not borrowed a book yet'],
      [`/manage/members/${id}`, 'Back to all readers'],
      [`/manage/members/${id}`, 'Manage their account'],
      ['/manage/users', 'Add a reader'],
      ['/manage/users?q=bilal%20second', 'Put on hold'],
      [`/manage/users?q=${late.email}`, 'Has not confirmed their email yet'],
      ['/manage/alerts', 'A request has waited more than 24 hours'],
      ['/manage/alerts', 'Another librarian adds a book'],
      ['/manage/alerts', 'Send me email alerts'],
      ['/manage/account', 'Change my password'],
      ['/manage/account', 'Edit my profile'],
      ['/manage/account', 'Connect my Google account'],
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

    // What only an admin can do is not offered to a librarian.
    const [member, alerts] = await Promise.all([
      open(librarian, `/manage/members/${id}`),
      open(librarian, '/manage/alerts'),
    ]);
    expect(member.words).toContain('Books they have borrowed');
    expect(member.words).not.toContain('Manage their account');
    expect(alerts.words).not.toContain('Another librarian adds a book');
  });

  it('name nobody once they have been removed', async () => {
    const [admin, reader] = await Promise.all([
      signInAsAdmin(),
      joinAsReader('Gone Tomorrow', CITY),
    ]);
    const { id, book: theirs } = await lendNewBook(librarian, reader, {
      title: 'Outlives Its Reader',
      city: CITY,
      dueOn: addDays(today, 10),
    });
    await librarian.post(`/api/manage/requests/${id}/return`);
    const { id: readerId } = await reader.me();
    await admin.delete(`/api/manage/users/${readerId}`);
    const [preview, history, member] = await Promise.all([
      open(librarian, `/manage/books/${theirs.id}`),
      open(librarian, '/manage/history'),
      open(librarian, `/manage/members/${readerId}`),
    ]);
    expect(preview.words).toMatch(/Lent once A former member/);
    expect(history.words).toMatch(
      /Outlives Its Reader .*A former member borrowed it on/,
    );
    for (const { html } of [preview, history]) {
      expect(html).not.toContain('Gone Tomorrow');
    }
    expect(member.html).toContain(NOT_FOUND);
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
