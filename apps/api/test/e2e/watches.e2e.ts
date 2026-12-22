import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, clubClock } from '../../src/common/dates.js';
import type {
  ManagedRequest,
  MyRequest,
  NotificationFeed,
  Page,
  WatchedBook,
} from '../../src/contract.js';
import {
  addBook,
  bookAsSeenBy,
  email,
  emails,
  joinAsReader,
  lendNewBook,
  linkIn,
  type Problem,
  signInAsLibrarian,
  Visitor,
} from './support.js';

const CITY = 'Sargodha';
const dueOn = addDays(clubClock(new Date()).day, 10);

let nadia: Visitor & { email: string };
beforeAll(async () => {
  nadia = await signInAsLibrarian('Nadia Shelves');
});

const lendOut = async (title: string) => {
  const borrower = await joinAsReader(`Has ${title}`, CITY);
  const { id, book } = await lendNewBook(nadia, borrower, {
    title,
    city: CITY,
    dueOn,
  });
  return { borrower, bookId: book.id, loanId: id };
};

const watch = (reader: Visitor, bookId: number) =>
  reader.call<Problem>('PUT', `/api/books/${bookId}/watch`);

const watched = async (reader: Visitor) =>
  (await reader.get<WatchedBook[]>('/api/watches')).body;

const giveBack = (loanId: number) =>
  nadia.post(`/api/manage/requests/${loanId}/return`);

const bellOf = async (reader: Visitor) =>
  (await reader.get<NotificationFeed>('/api/notifications')).body;

const toldAbout = async (reader: { email: string }, title: string) =>
  (await emails(reader.email)).filter(
    ({ subject }) => subject === `${title} is back on the shelf`,
  );

// Each test has books and readers of its own.
describe.concurrent('“Tell me when it’s back”', () => {
  it('tells everyone who is waiting, when the book is back', async () => {
    const [{ bookId, loanId }, asma, basit, changed] = await Promise.all([
      lendOut('Ghulam Bagh'),
      joinAsReader('Asma Waits', CITY),
      joinAsReader('Basit Waits', CITY),
      joinAsReader('Changed Mind', CITY),
    ]);
    expect((await bookAsSeenBy(asma, bookId)).watching).toBe(false);
    // Pressing it twice is the same as once.
    const pressed = await Promise.all(
      [asma, asma, basit, changed].map((reader) => watch(reader, bookId)),
    );
    expect(pressed.map(({ status }) => status)).toEqual([204, 204, 204, 204]);

    const waiting = async () =>
      (
        await nadia.get<Page<ManagedRequest>>('/api/manage/requests?view=loans')
      ).body.items.find(({ id }) => id === loanId)?.watchers;
    const [seen, list, bell, count] = await Promise.all([
      bookAsSeenBy(asma, bookId),
      watched(asma),
      bellOf(asma),
      waiting(),
    ]);
    expect(seen.watching).toBe(true);
    expect(list).toMatchObject([
      { book: { id: bookId, title: 'Ghulam Bagh' }, toldAt: null },
    ]);
    expect(bell.back).toEqual([]);
    expect(count).toBe(3);

    const stopped = await changed.delete(`/api/books/${bookId}/watch`);
    expect(stopped.status).toBe(204);
    expect(await waiting()).toBe(2);
    expect(await watched(changed)).toEqual([]);

    await giveBack(loanId);
    await Promise.all(
      [asma, basit].map(async (reader) => {
        const [letter, news, books] = await Promise.all([
          email(reader.email, 'Ghulam Bagh is back'),
          bellOf(reader),
          watched(reader),
        ]);
        expect(linkIn(letter)).toBe(`/books/${bookId}`);
        expect(news.unread).toBe(1);
        expect(news.back).toMatchObject([
          { book: { id: bookId }, unread: true },
        ]);
        expect(books[0]?.toldAt).toEqual(expect.any(String));
      }),
    );
    expect(await toldAbout(changed, 'Ghulam Bagh')).toHaveLength(0);
    await asma.post('/api/notifications/seen');
    expect((await bellOf(asma)).unread).toBe(0);
  });

  it('is over once someone asks for the book, until it is pressed again', async ({
    // Polling needs this test’s own, as the others run at the same time.
    expect,
  }) => {
    const [{ bookId, loanId }, quick, slow] = await Promise.all([
      lendOut('Moth Smoke'),
      joinAsReader('Quick Reader', CITY),
      joinAsReader('Slow Reader', CITY),
    ]);
    await Promise.all([watch(quick, bookId), watch(slow, bookId)]);
    await giveBack(loanId);
    const { body: request } = await quick.post<MyRequest>(
      `/api/books/${bookId}/requests`,
    );
    const left = await Promise.all([
      watched(quick),
      watched(slow),
      bellOf(quick).then(({ back }) => back),
      bellOf(slow).then(({ back }) => back),
    ]);
    expect(left).toEqual([[], [], [], []]);

    // It goes out again, and only one of them asks to hear about it this time.
    await nadia.post(`/api/manage/requests/${request.id}/accept`, { dueOn });
    expect((await bookAsSeenBy(slow, bookId)).watching).toBe(false);
    expect((await watch(slow, bookId)).status).toBe(204);
    await giveBack(request.id);
    await expect
      .poll(async () => (await toldAbout(slow, 'Moth Smoke')).length, {
        timeout: 40_000,
      })
      .toBe(2);
    expect(await toldAbout(quick, 'Moth Smoke')).toHaveLength(1);
  });

  it('is for books that someone else has, in the reader’s own city', async () => {
    const [reader, other, far, book, { borrower, bookId }] = await Promise.all([
      joinAsReader('Eager Reader', CITY),
      joinAsReader('Quicker Reader', CITY),
      joinAsReader('Far Reader', 'Turbat'),
      addBook(nadia, {
        title: 'On The Shelf',
        ownerName: 'Sara Owner',
        city: CITY,
      }),
      lendOut('Out On Loan'),
    ]);
    const free = await watch(reader, book.id);
    expect(free.status).toBe(409);
    expect(free.body.message).toContain('You can ask for it now');

    await other.post(`/api/books/${book.id}/requests`);
    const taken = await watch(reader, book.id);
    expect(taken.status).toBe(409);
    expect(taken.body.message).toContain('another reader has already asked');

    const refused = await Promise.all([
      watch(borrower, bookId),
      watch(far, bookId),
      watch(reader, 999_999),
      watch(new Visitor(), bookId),
      watch(nadia, bookId),
    ]);
    expect(refused.map(({ status }) => status)).toEqual([
      409, 404, 404, 401, 404,
    ]);
    // A librarian can wait for a book as well, in the city they choose.
    await nadia.put('/api/me/city', { city: CITY });
    expect((await watch(nadia, bookId)).status).toBe(204);
  });

  it('leaves out a reader who has moved to another city', async () => {
    const { bookId, loanId } = await lendOut('Left Behind');
    const [stays, moves] = await Promise.all([
      joinAsReader('Stays Here', CITY),
      joinAsReader('Moves Away', CITY),
    ]);
    await Promise.all([watch(stays, bookId), watch(moves, bookId)]);
    await moves.put('/api/me/city', { city: 'Turbat' });
    expect(await watched(moves)).toEqual([]);
    await giveBack(loanId);
    await email(stays.email, 'Left Behind is back');
    expect(await toldAbout(moves, 'Left Behind')).toHaveLength(0);
    expect((await bellOf(moves)).back).toEqual([]);
  });
});
