import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, clubClock, longDay } from '../../src/common/dates.js';
import type {
  ManagedRequest,
  MyProfile,
  MyRequest,
  NotificationFeed,
  Page,
  RequestCounts,
} from '../../src/contract.js';
import {
  addBook,
  email,
  joinAsReader,
  lendNewBook,
  makeOverdue,
  type Problem,
  signInAsLibrarian,
  type Visitor,
} from './support.js';

const CITY = 'Taxila';
const today = clubClock(new Date()).day;
const DUE = addDays(today, 10);

let nadia: Visitor & { email: string };
beforeAll(async () => {
  nadia = await signInAsLibrarian('Nadia Trusting');
});

const borrow = async (title: string, name: string) => {
  const reader = await joinAsReader(name, CITY);
  const { id, book } = await lendNewBook(nadia, reader, {
    title,
    city: CITY,
    dueOn: DUE,
  });
  return { reader, id, bookId: book.id };
};

const sayBack = (reader: Visitor, id: number, returnedOn: string) =>
  reader.post<MyRequest & Problem>(`/api/requests/${id}/given-back`, {
    returnedOn,
  });

const confirm = (id: number, returnedOn?: string) =>
  nadia.post<ManagedRequest & Problem>(
    `/api/manage/requests/${id}/given-back/accept`,
    returnedOn ? { returnedOn } : {},
  );

const notBack = (id: number, note?: string) =>
  nadia.post<ManagedRequest & Problem>(
    `/api/manage/requests/${id}/given-back/decline`,
    { note },
  );

const mine = async (reader: Visitor, id: number) =>
  (await reader.get<MyRequest[]>('/api/requests')).body.find(
    (request) => request.id === id,
  )!;

/** What the desk is waiting for an answer to. */
const atDesk = async () =>
  (await nadia.get<Page<ManagedRequest>>('/api/manage/requests')).body.items;

const dayOf = (instant: string | null) => clubClock(new Date(instant!)).day;

const returns = async (reader: Visitor) =>
  (await reader.get<MyProfile>('/api/me/profile')).body.returns;

// Each test has a book and a reader of its own.
describe.concurrent('a reader who says they gave a book back', () => {
  it('waits for a librarian, who confirms it on the reader’s day', async () => {
    const { reader, id, bookId } = await borrow('Shikwa', 'Honest Returner');
    await makeOverdue(id, 3);
    const watcher = await joinAsReader('Waiting Watcher', CITY);
    expect(
      (await watcher.call('PUT', `/api/books/${bookId}/watch`)).status,
    ).toBe(204);
    await reader.post('/api/notifications/seen');

    // They gave it back the day before it was due, and only say so now.
    const day = addDays(today, -4);
    const said = await sayBack(reader, id, day);
    expect(said.status).toBe(201);
    expect(said.body).toMatchObject({
      status: 'lent',
      givenBack: {
        status: 'pending',
        on: day,
        answeredAt: null,
        librarianNote: null,
      },
    });
    expect((await sayBack(reader, id, day)).status).toBe(409);

    const alert = await email(
      nadia.email,
      'Honest Returner says Shikwa is back',
    );
    expect(alert.text).toContain(`Given back on: ${longDay(day)}`);
    expect(alert.text).toContain('Owner: Sara Owner');

    // It waits at the desk with the requests, and is still on loan.
    expect((await atDesk()).find((request) => request.id === id)).toMatchObject(
      { status: 'lent', givenBack: { status: 'pending', on: day } },
    );
    const { body: counts } = await nadia.get<RequestCounts>(
      '/api/manage/requests/counts',
    );
    expect(counts.pending).toBeGreaterThan(0);
    expect((await mine(reader, id)).status).toBe('lent');

    const confirmed = await confirm(id);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body).toMatchObject({
      status: 'returned',
      givenBack: { status: 'confirmed', on: day },
    });
    expect(dayOf(confirmed.body.returnedAt)).toBe(day);
    expect((await confirm(id)).status).toBe(409);
    expect((await notBack(id)).status).toBe(409);
    expect((await sayBack(reader, id, today)).status).toBe(409);
    expect((await atDesk()).map((request) => request.id)).not.toContain(id);

    await email(watcher.email, 'Shikwa is back on the shelf');
    // Back before it was due, so it was not late.
    expect(await returns(reader)).toMatchObject({
      returned: 1,
      late: 0,
      overdue: 0,
    });
    const { body: news } =
      await reader.get<NotificationFeed>('/api/notifications');
    expect(news.unread).toBe(1);
    expect(news.mine[0]).toMatchObject({
      id,
      unread: true,
      givenBack: { status: 'confirmed' },
    });
  });

  it('can be undone until a librarian answers', async () => {
    const { reader, id } = await borrow('Bang-e-Dra', 'Changed Mind');
    expect((await sayBack(reader, id, today)).status).toBe(201);
    const undone = await reader.post<MyRequest>(
      `/api/requests/${id}/given-back/cancel`,
    );
    expect(undone.status).toBe(200);
    expect(undone.body).toMatchObject({ status: 'lent', givenBack: null });
    expect(
      (await reader.post(`/api/requests/${id}/given-back/cancel`)).status,
    ).toBe(409);
    expect((await atDesk()).map((request) => request.id)).not.toContain(id);
    expect((await confirm(id)).status).toBe(409);
    expect((await sayBack(reader, id, today)).status).toBe(201);
  });

  it('can be answered "not back yet", and said again', async () => {
    const { reader, id } = await borrow('Zarb-e-Kalim', 'Hopeful Returner');
    await sayBack(reader, id, today);
    await reader.post('/api/notifications/seen');

    const declined = await notBack(id, 'Sara has not seen it');
    expect(declined.status).toBe(200);
    expect(declined.body).toMatchObject({
      status: 'lent',
      givenBack: { status: 'declined', librarianNote: 'Sara has not seen it' },
    });
    expect(dayOf(declined.body.dueAt)).toBe(DUE);
    const told = await email(reader.email, 'Zarb-e-Kalim is not back yet');
    expect(told.text).toContain('still on loan to you');
    expect(told.text).toContain('Sara has not seen it');
    const { body: news } =
      await reader.get<NotificationFeed>('/api/notifications');
    expect(news.mine.find((request) => request.id === id)).toMatchObject({
      unread: true,
      givenBack: { status: 'declined' },
    });

    expect((await atDesk()).map((request) => request.id)).not.toContain(id);
    expect((await notBack(id)).status).toBe(409);
    expect((await confirm(id)).status).toBe(409);
    expect((await sayBack(reader, id, today)).status).toBe(201);
    expect((await mine(reader, id)).givenBack).toMatchObject({
      status: 'pending',
    });
  });

  it('must be a day since it was lent, from the reader who has it', async () => {
    const { reader, id } = await borrow('Payam-e-Mashriq', 'Careful Returner');
    for (const day of [addDays(today, 1), addDays(today, -1), 'yesterday']) {
      expect((await sayBack(reader, id, day)).status, day).toBe(400);
    }
    expect(
      (await reader.post(`/api/requests/${id}/given-back`, {})).status,
    ).toBe(400);
    const stranger = await joinAsReader('Not Their Book', CITY);
    expect((await sayBack(stranger, id, today)).status).toBe(404);
    expect((await sayBack(nadia, id, today)).status).toBe(404);

    await sayBack(reader, id, today);
    const cheeky = await reader.post(
      `/api/manage/requests/${id}/given-back/accept`,
    );
    expect(cheeky.status).toBe(403);
    expect(
      (await stranger.post(`/api/requests/${id}/given-back/cancel`)).status,
    ).toBe(404);

    // There is nothing to give back until the book is lent.
    const book = await addBook(nadia, {
      title: 'Not Lent Either',
      ownerName: 'Sara Owner',
      city: CITY,
    });
    const { body: request } = await stranger.post<MyRequest>(
      `/api/books/${book.id}/requests`,
    );
    expect((await sayBack(stranger, request.id, today)).status).toBe(409);
  });

  it('replaces a request for more time, which cannot be asked for meanwhile', async () => {
    const { reader, id } = await borrow('Armaghan-e-Hijaz', 'Undecided');
    const longer = { dueOn: addDays(DUE, 5) };
    const more = `/api/requests/${id}/more-time`;
    expect((await reader.post(more, longer)).status).toBe(201);

    const said = await sayBack(reader, id, today);
    expect(said.body).toMatchObject({ moreTime: null });
    expect((await reader.post(more, longer)).status).toBe(409);
    expect(
      (await nadia.post(`/api/manage/requests/${id}/more-time/accept`, longer))
        .status,
    ).toBe(409);
    expect(
      (await atDesk()).filter((request) => request.id === id),
    ).toMatchObject([{ givenBack: { status: 'pending' }, moreTime: null }]);
  });

  it('is one answer, even when two librarians give theirs at once', async () => {
    const { reader, id } = await borrow('Bal-e-Jibril', 'Two Checks');
    await sayBack(reader, id, today);
    const replies = await Promise.all([confirm(id), notBack(id)]);
    expect(new Set(replies.map(({ status }) => status))).toEqual(
      new Set([200, 409]),
    );
    const { status, givenBack } = await mine(reader, id);
    expect(status).toBe(
      givenBack!.status === 'confirmed' ? 'returned' : 'lent',
    );
  });

  it('is answered by marking the book returned, on the reader’s day', async () => {
    const { reader, id } = await borrow('Asrar-e-Khudi', 'Late Returner');
    await makeOverdue(id, 2);
    // A day after it was due.
    const day = addDays(today, -1);
    await sayBack(reader, id, day);
    const returned = await nadia.post<ManagedRequest>(
      `/api/manage/requests/${id}/return`,
    );
    expect(returned.status).toBe(200);
    expect(returned.body.givenBack).toMatchObject({ status: 'confirmed' });
    expect(dayOf(returned.body.returnedAt)).toBe(day);
    expect(await returns(reader)).toMatchObject({ returned: 1, late: 1 });
  });

  it('can be settled on another day than the reader’s', async () => {
    const { reader, id } = await borrow('Rumuz-e-Bekhudi', 'Early Claim');
    await makeOverdue(id, 2);
    await sayBack(reader, id, addDays(today, -3));
    expect((await confirm(id, addDays(today, 1))).status).toBe(400);
    const settled = await confirm(id, today);
    expect(settled.status).toBe(200);
    expect(dayOf(settled.body.returnedAt)).toBe(today);
    // What the reader said stays as they said it.
    expect(settled.body.givenBack).toMatchObject({ on: addDays(today, -3) });
    expect(await returns(reader)).toMatchObject({ returned: 1, late: 1 });
  });
});
