import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, clubClock, longDate } from '../../src/common/dates.js';
import type {
  ManagedBook,
  ManagedRequest,
  MyRequest,
  NotificationFeed,
  Page,
  RequestCounts,
} from '../../src/contract.js';
import {
  addBook,
  bookAsSeenBy,
  email,
  joinAsReader,
  type Problem,
  signInAsLibrarian,
  type Visitor,
} from './support.js';

const CITY = 'Bahawalpur';
const today = clubClock(new Date()).day;

let nadia: Visitor & { email: string };
beforeAll(async () => {
  nadia = await signInAsLibrarian('Nadia Desk');
});

const shelve = (title: string, more: Record<string, string> = {}) =>
  addBook(nadia, {
    title,
    ownerName: 'Sara Owner',
    ownerContact: '0321 7654321',
    city: CITY,
    ...more,
  });

const ask = (reader: Visitor, book: ManagedBook, form = {}) =>
  reader.post<MyRequest & Problem>(`/api/books/${book.id}/requests`, form);

const mine = async (reader: Visitor, id: number) =>
  (await reader.get<MyRequest[]>('/api/requests')).body.find(
    (request) => request.id === id,
  )!;

const accept = (id: number, dueOn: string, note?: string) =>
  nadia.post<ManagedRequest & Problem>(`/api/manage/requests/${id}/accept`, {
    dueOn,
    note,
  });

// Each test has books and readers of its own.
describe.concurrent('one book, one reader', () => {
  it('goes from request to loan to returned, and everyone is told', async () => {
    const reader = await joinAsReader('Ali Reader', CITY);
    const book = await shelve('Peer-e-Kamil', { borrowDays: '20' });

    // The book's own borrowing time is the default, and longer can be asked for.
    const { status, body: request } = await ask(reader, book, {
      days: 45,
      note: 'It is a long one',
    });
    expect(status).toBe(201);
    expect(request).toMatchObject({
      status: 'pending',
      requestedDays: 45,
      position: 1,
      ownerContact: null,
    });
    expect(await bookAsSeenBy(reader, book.id)).toMatchObject({
      status: 'requested',
      myRequest: { id: request.id, status: 'pending' },
    });
    expect((await ask(reader, book)).status).toBe(409);

    const alert = await email(nadia.email, 'would like to borrow Peer-e-Kamil');
    expect(alert.text).toContain('Asked for: 45 days');
    expect(alert.text).toContain('It is a long one');

    // The librarian's bell shows it until somebody answers. It has room for
    // twelve, and other tests have readers waiting as well.
    const { body: bell } =
      await nadia.get<NotificationFeed>('/api/notifications');
    const shown = bell.managed.map(({ id }) => id);
    if (shown.length < 12) expect(shown).toContain(request.id);
    expect(bell.unread).toBeGreaterThan(0);

    const dueOn = addDays(today, 40);
    const accepted = await accept(request.id, dueOn, 'Handle with care');
    expect(accepted.status).toBe(200);
    expect(accepted.body).toMatchObject({
      status: 'lent',
      respondedByName: 'Nadia Desk',
      overdue: false,
    });

    const loan = await mine(reader, request.id);
    expect(loan).toMatchObject({
      status: 'lent',
      librarianNote: 'Handle with care',
      ownerContact: '0321 7654321',
      overdue: false,
    });
    expect(clubClock(new Date(loan.dueAt!)).day).toBe(dueOn);

    const due = longDate(new Date(loan.dueAt!));
    const good = await email(reader.email, 'Peer-e-Kamil is yours until');
    expect(good.text).toContain(`Return by: ${due}`);
    expect(good.text).toContain('0321 7654321');
    expect(good.text).toContain('Handle with care');
    const copy = await email(nadia.email, 'You lent Peer-e-Kamil');
    expect(copy.text).toContain(`Return by: ${due}`);

    const news = await reader.get<NotificationFeed>('/api/notifications');
    expect(news.body.unread).toBe(1);
    await reader.post('/api/notifications/seen');
    const read = await reader.get<NotificationFeed>('/api/notifications');
    expect(read.body.unread).toBe(0);
    expect(read.body.mine[0]).toMatchObject({ id: request.id, unread: false });

    const { body: counts } = await nadia.get<RequestCounts>(
      '/api/manage/requests/counts',
    );
    expect(counts.lent).toBeGreaterThan(0);

    // A book on loan cannot be asked for, or removed.
    const other = await joinAsReader('Late Comer', CITY);
    expect((await ask(other, book)).status).toBe(409);
    expect((await nadia.delete(`/api/manage/books/${book.id}`)).status).toBe(
      409,
    );

    const back = await nadia.post(`/api/manage/requests/${request.id}/return`);
    expect(back.status).toBe(200);
    expect(await mine(reader, request.id)).toMatchObject({
      status: 'returned',
      ownerContact: null,
    });
    expect((await bookAsSeenBy(other, book.id)).status).toBe('available');
    expect(
      (await nadia.post(`/api/manage/requests/${request.id}/return`)).status,
    ).toBe(409);
  });

  it('can be declined with a note, or withdrawn', async () => {
    const reader = await joinAsReader('Maria Reader', CITY);
    const book = await shelve('Aangan', { borrowDays: '14' });
    const { body: first } = await ask(reader, book);
    expect(first.requestedDays).toBe(14);

    await nadia.post(`/api/manage/requests/${first.id}/decline`, {
      note: 'The owner is travelling',
    });
    expect(await mine(reader, first.id)).toMatchObject({
      status: 'declined',
      librarianNote: 'The owner is travelling',
    });
    const sorry = await email(reader.email, 'About your request for Aangan');
    expect(sorry.text).toContain('The owner is travelling');
    expect((await bookAsSeenBy(reader, book.id)).status).toBe('available');

    const { body: second } = await ask(reader, book);
    const stranger = await joinAsReader('Stranger', CITY);
    expect(
      (await stranger.post(`/api/requests/${second.id}/cancel`)).status,
    ).toBe(404);
    expect(
      (await reader.post<MyRequest>(`/api/requests/${second.id}/cancel`)).body
        .status,
    ).toBe('cancelled');
    expect((await bookAsSeenBy(reader, book.id)).status).toBe('available');
    expect((await accept(second.id, addDays(today, 5))).status).toBe(409);
  });

  it('must be in the reader’s city, for a sensible time', async () => {
    const reader = await joinAsReader('Far Away', 'Gilgit');
    const book = await shelve('Too Far');
    expect((await ask(reader, book)).status).toBe(404);
    const near = await joinAsReader('Near By', CITY);
    expect((await ask(near, book, { days: 400 })).status).toBe(400);
    expect((await ask(near, book, { days: 0 })).status).toBe(400);
    const { body: request } = await ask(near, book);
    expect((await accept(request.id, addDays(today, -1))).status).toBe(400);
    expect((await accept(request.id, addDays(today, 400))).status).toBe(400);
    expect((await accept(request.id, 'soon')).status).toBe(400);
    await near.post(`/api/requests/${request.id}/cancel`);
  });
});

describe.concurrent('several readers, one book', () => {
  it('keeps them in the order they asked, even at the same moment', async () => {
    const book = await shelve('Alif');
    const readers = await Promise.all(
      ['One', 'Two', 'Three'].map((name) =>
        joinAsReader(`Reader ${name}`, CITY),
      ),
    );
    const replies = await Promise.all(readers.map((who) => ask(who, book)));
    expect(replies.map(({ status }) => status)).toEqual([201, 201, 201]);
    expect(new Set(replies.map(({ body }) => body.position))).toEqual(
      new Set([1, 2, 3]),
    );

    const queue = replies
      .map(({ body }, index) => ({ request: body, reader: readers[index]! }))
      .sort((a, b) => a.request.position! - b.request.position!);
    const { body: list } = await nadia.get<Page<ManagedRequest>>(
      '/api/manage/requests',
    );
    const shown = list.items.filter((item) => item.book.id === book.id);
    expect(shown.map(({ id }) => id)).toEqual(
      queue.map(({ request }) => request.id),
    );
    expect(shown.map(({ queueLength }) => queueLength)).toEqual([3, 3, 3]);

    // The first to ask is the only one who can be given the book.
    const [first, second, third] = queue as [
      (typeof queue)[0],
      (typeof queue)[0],
      (typeof queue)[0],
    ];
    const jumped = await accept(second.request.id, addDays(today, 10));
    expect(jumped.status).toBe(409);
    expect(jumped.body.message).toMatch(/asked for this book first/i);

    // Two librarians press accept at once. One book, one loan.
    const both = await Promise.all([
      accept(first.request.id, addDays(today, 10)),
      accept(first.request.id, addDays(today, 12)),
    ]);
    expect(new Set(both.map(({ status }) => status))).toEqual(
      new Set([200, 409]),
    );

    for (const { reader, request } of [second, third]) {
      expect(await mine(reader, request.id)).toMatchObject({
        status: 'passed_over',
        position: null,
      });
      const apology = await email(reader.email, 'Alif went to another reader');
      expect(apology.text).toMatch(/requested by another reader before you/);
      const bell = await reader.get<NotificationFeed>('/api/notifications');
      expect(bell.body.unread).toBe(1);
    }
    expect((await bookAsSeenBy(second.reader, book.id)).status).toBe('lent');
  });

  it('moves the next reader up when the first is declined', async () => {
    const book = await shelve('Khuda Ki Basti');
    const [a, b] = await Promise.all([
      joinAsReader('First Up', CITY),
      joinAsReader('Next Up', CITY),
    ]);
    const { body: first } = await ask(a, book);
    const { body: next } = await ask(b, book);
    expect(next.position).toBe(2);
    await nadia.post(`/api/manage/requests/${first.id}/decline`);
    expect((await mine(b, next.id)).position).toBe(1);
    expect((await bookAsSeenBy(b, book.id)).status).toBe('requested');
    expect((await accept(next.id, addDays(today, 7))).status).toBe(200);
  });

  it('tells everyone waiting when a book is taken off the shelf', async () => {
    const book = await shelve('Withdrawn Book');
    const reader = await joinAsReader('Waiting Reader', CITY);
    const { body: request } = await ask(reader, book);
    await nadia.delete(`/api/manage/books/${book.id}`);
    expect(await mine(reader, request.id)).toMatchObject({
      status: 'declined',
      librarianNote: 'This book is no longer in the library.',
      book: { title: 'Withdrawn Book' },
    });
    await email(reader.email, 'About your request for Withdrawn Book');
  });
});
