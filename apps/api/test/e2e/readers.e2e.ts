import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, clubClock } from '../../src/common/dates.js';
import type {
  Loan,
  MyRequest,
  NotificationFeed,
  Page,
  ReaderSummary,
} from '../../src/contract.js';
import {
  addBook,
  bookAsSeenBy,
  joinAsReader,
  lendNewBook,
  makeOverdue,
  signInAsLibrarian,
  signUp,
  type Visitor,
} from './support.js';

const CITY = 'Attock';
const today = clubClock(new Date()).day;

let nadia: Visitor & { email: string };
beforeAll(async () => {
  nadia = await signInAsLibrarian('Nadia Readers');
});

const find = async (q: string, show?: string) => {
  const query = new URLSearchParams({ q, ...(show && { show }) });
  const { body } = await nadia.get<Page<ReaderSummary>>(
    `/api/manage/readers?${query}`,
  );
  return body.items;
};

const historyOf = async (query: string) =>
  (await nadia.get<Page<Loan>>(`/api/manage/loans?${query}`)).body;

const lend = (reader: Visitor, title: string, days: number) =>
  lendNewBook(nadia, reader, {
    title,
    city: CITY,
    dueOn: addDays(today, days),
  });

const giveBack = (id: number) =>
  nadia.post(`/api/manage/requests/${id}/return`);

const shelve = (title: string) =>
  addBook(nadia, { title, ownerName: 'Sara Owner', city: CITY });

// Each test has readers and books of its own.
describe.concurrent('the list of readers', () => {
  it('says what each has borrowed, and how long they have left', async () => {
    const [reader, wanted] = await Promise.all([
      joinAsReader('Faiza Borrows', CITY),
      shelve('Still Wanted'),
    ]);
    const { id } = await reader.me();
    const nothing = {
      id,
      name: 'Faiza Borrows',
      email: reader.email,
      role: 'reader',
      photoUrl: null,
      tag: null,
      cityName: CITY,
      onHold: false,
      borrowed: 0,
      waiting: 0,
      loans: [],
      trust: { level: 'new', points: 0 },
    };
    expect(await find(reader.email)).toEqual([nothing]);
    expect(await find(reader.email, 'borrowing')).toEqual([]);

    const [later, sooner, back] = await Promise.all([
      lend(reader, 'Due Later', 20),
      lend(reader, 'Due Sooner', 5),
      lend(reader, 'Back Already', 5),
      reader.post(`/api/books/${wanted.id}/requests`),
    ]);
    await giveBack(back.id);
    const loan = { dueAt: expect.any(String), overdue: false };
    expect(await find('faiza borrows')).toEqual([
      {
        ...nothing,
        trust: { level: 'good', points: 1 },
        borrowed: 3,
        waiting: 1,
        loans: [
          {
            ...loan,
            requestId: sooner.id,
            bookId: sooner.book.id,
            title: 'Due Sooner',
          },
          {
            ...loan,
            requestId: later.id,
            bookId: later.book.id,
            title: 'Due Later',
          },
        ],
      },
    ]);
    expect(await find(reader.email, 'overdue')).toEqual([]);

    await makeOverdue(later.id);
    const [late] = await find(reader.email, 'overdue');
    expect(late!.loans).toMatchObject([
      { title: 'Due Later', overdue: true },
      { title: 'Due Sooner', overdue: false },
    ]);
    await Promise.all([giveBack(later.id), giveBack(sooner.id)]);
    expect(await find(reader.email, 'borrowing')).toEqual([]);
    expect(await find(reader.email)).toMatchObject([
      { borrowed: 3, waiting: 1, loans: [] },
    ]);
  });

  it('can be searched by city, and leaves out people who never confirmed', async () => {
    const [reader, unconfirmed] = await Promise.all([
      joinAsReader('Lives Alone', 'Ziarat'),
      signUp('Never Opened', 'Ziarat'),
    ]);
    expect(await find('ziarat')).toMatchObject([{ email: reader.email }]);
    expect(await find(unconfirmed.email)).toEqual([]);
    // A percent sign is a character here, not a wildcard.
    expect(await find('%')).toEqual([]);
  });

  it('has the history of each reader, and of each book', async () => {
    const [first, second] = await Promise.all([
      joinAsReader('First Borrower', CITY),
      joinAsReader('Second Borrower', CITY),
    ]);
    const one = await lend(first, 'Goes Around', 10);
    const { id: bookId } = one.book;
    await makeOverdue(one.id, 3);
    await giveBack(one.id);
    const { body: two } = await second.post<MyRequest>(
      `/api/books/${bookId}/requests`,
    );
    // Asking for a book is not having had it.
    expect((await historyOf(`book=${bookId}`)).total).toBe(1);
    await nadia.post(`/api/manage/requests/${two.id}/accept`, {
      dueOn: addDays(today, 10),
    });

    const [{ id: firstId }, { id: secondId }] = await Promise.all([
      first.me(),
      second.me(),
    ]);
    const book = { id: bookId, title: 'Goes Around', coverUrl: null };
    const earlier = {
      requestId: one.id,
      book,
      reader: { id: firstId, name: 'First Borrower' },
      lentByName: 'Nadia Readers',
      returnedAt: expect.any(String),
      daysLate: 3,
    };
    const now = {
      requestId: two.id,
      book,
      reader: { id: secondId, name: 'Second Borrower' },
      returnedAt: null,
      daysLate: 0,
    };
    const [ofBook, ofFirst, ofSecond] = await Promise.all(
      [`book=${bookId}`, `reader=${firstId}`, `reader=${secondId}`].map(
        historyOf,
      ),
    );
    expect(ofBook).toMatchObject({ total: 2, items: [now, earlier] });
    expect(ofFirst).toMatchObject({ total: 1, items: [earlier] });
    expect(ofSecond).toMatchObject({ total: 1, items: [now] });
  });
});

describe('a librarian who reads', () => {
  it('chooses a city, and borrows like anyone else', async () => {
    const [omar, book] = await Promise.all([
      signInAsLibrarian('Omar Reads'),
      shelve('For The Librarian'),
    ]);
    expect((await omar.get('/api/books')).status).toBe(409);
    await omar.put('/api/me/city', { city: CITY });
    expect(await bookAsSeenBy(omar, book.id)).toMatchObject({
      status: 'available',
      myRequest: null,
    });
    // Until they borrow, they are not one of the readers.
    expect(await find(omar.email)).toEqual([]);
    const { body: request } = await omar.post<MyRequest>(
      `/api/books/${book.id}/requests`,
    );

    // The bell has two sides, as the site does.
    const bell = async (query = '') =>
      (await omar.get<NotificationFeed>(`/api/notifications${query}`)).body;
    const [atDesk, asReader] = await Promise.all([bell(), bell('?as=reader')]);
    expect(atDesk).toMatchObject({ mine: [], back: [] });
    expect(atDesk.unread).toBeGreaterThan(0);
    expect(asReader).toMatchObject({
      unread: 0,
      managed: [],
      mine: [{ id: request.id, status: 'pending' }],
    });

    await nadia.post(`/api/manage/requests/${request.id}/accept`, {
      dueOn: addDays(today, 10),
    });
    expect(await bell('?as=reader')).toMatchObject({
      unread: 1,
      mine: [{ id: request.id, status: 'lent' }],
    });
    expect(await find(omar.email)).toMatchObject([
      { role: 'librarian', borrowed: 1, loans: [{ requestId: request.id }] },
    ]);
  });
});
