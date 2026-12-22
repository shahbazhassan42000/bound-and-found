import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, clubClock, longDate } from '../../src/common/dates.js';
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
  emails,
  joinAsReader,
  lendNewBook,
  makeOverdue,
  type Problem,
  signInAsLibrarian,
  type Visitor,
} from './support.js';

const CITY = 'Chiniot';
const today = clubClock(new Date()).day;
const DUE = addDays(today, 10);

let nadia: Visitor & { email: string };
beforeAll(async () => {
  nadia = await signInAsLibrarian('Nadia Patient');
});

const borrow = async (title: string, name: string) => {
  const reader = await joinAsReader(name, CITY);
  const { id } = await lendNewBook(nadia, reader, {
    title,
    city: CITY,
    dueOn: DUE,
  });
  return { reader, id };
};

const ask = (reader: Visitor, id: number, dueOn: string, note?: string) =>
  reader.post<MyRequest & Problem>(`/api/requests/${id}/more-time`, {
    dueOn,
    note,
  });

const give = (id: number, dueOn: string, note?: string) =>
  nadia.post<ManagedRequest & Problem>(
    `/api/manage/requests/${id}/more-time/accept`,
    { dueOn, note },
  );

const refuse = (id: number, note?: string) =>
  nadia.post<ManagedRequest & Problem>(
    `/api/manage/requests/${id}/more-time/decline`,
    { note },
  );

const mine = async (reader: Visitor, id: number) =>
  (await reader.get<MyRequest[]>('/api/requests')).body.find(
    (request) => request.id === id,
  )!;

/** What the desk and the bell are waiting for an answer to. */
async function toAnswer() {
  const [desk, bell] = await Promise.all([
    nadia.get<Page<ManagedRequest>>('/api/manage/requests'),
    nadia.get<NotificationFeed>('/api/notifications'),
  ]);
  return { desk: desk.body.items, bell: bell.body };
}

const dayOf = (instant: string | null) => clubClock(new Date(instant!)).day;

// Each test has a book and a reader of its own.
describe.concurrent('more time with a book', () => {
  it('is asked for, answered with a date, and everyone is told', async () => {
    const { reader, id } = await borrow('Raakh', 'Ayesha Slowly');
    await reader.post('/api/notifications/seen');

    const wanted = addDays(DUE, 14);
    const asked = await ask(reader, id, wanted, 'Two chapters to go');
    expect(asked.status).toBe(201);
    expect(asked.body).toMatchObject({
      status: 'lent',
      moreTime: {
        status: 'pending',
        readerNote: 'Two chapters to go',
        answeredAt: null,
        librarianNote: null,
      },
    });
    expect(dayOf(asked.body.moreTime!.until)).toBe(wanted);
    // Asking does not move the date, and one question at a time is enough.
    expect(dayOf(asked.body.dueAt)).toBe(DUE);
    expect((await ask(reader, id, addDays(wanted, 1))).status).toBe(409);

    const alert = await email(nadia.email, 'more time with Raakh');
    expect(alert.text).toContain('Ayesha Slowly would like more time');
    expect(alert.text).toContain(
      `Keep it until: ${longDate(new Date(asked.body.moreTime!.until))}`,
    );
    expect(alert.text).toContain('Two chapters to go');

    // It waits in the same place as requests for books. The bell has room for
    // twelve, and other tests have readers waiting as well.
    const { desk, bell } = await toAnswer();
    for (const list of bell.managed.length < 12
      ? [desk, bell.managed]
      : [desk]) {
      expect(list.find((request) => request.id === id)).toMatchObject({
        status: 'lent',
        firstDueAt: null,
        moreTime: { status: 'pending', readerNote: 'Two chapters to go' },
      });
    }
    const { body: counts } = await nadia.get<RequestCounts>(
      '/api/manage/requests/counts',
    );
    expect(counts.pending).toBeGreaterThan(0);

    // The librarian settles on an earlier day than the one asked for.
    const settled = addDays(DUE, 7);
    const given = await give(id, settled, 'A week is all we can do');
    expect(given.status).toBe(200);
    expect(given.body.moreTime).toMatchObject({ status: 'granted' });
    expect(dayOf(given.body.dueAt)).toBe(settled);
    expect(dayOf(given.body.firstDueAt)).toBe(DUE);
    expect((await toAnswer()).desk.map((request) => request.id)).not.toContain(
      id,
    );
    expect((await refuse(id)).status).toBe(409);

    const loan = await mine(reader, id);
    expect(dayOf(loan.dueAt)).toBe(settled);
    expect(loan.moreTime).toMatchObject({
      status: 'granted',
      librarianNote: 'A week is all we can do',
    });
    const good = await email(reader.email, 'You can keep Raakh until');
    expect(good.text).toContain(
      `Return by: ${longDate(new Date(loan.dueAt!))}`,
    );
    expect(good.text).toContain('A week is all we can do');
    const { body: news } =
      await reader.get<NotificationFeed>('/api/notifications');
    expect(news.unread).toBe(1);
    expect(news.mine[0]).toMatchObject({ id, unread: true });

    // A second extension still says when the book was due at first.
    await ask(reader, id, addDays(settled, 7));
    const longer = await give(id, addDays(settled, 7));
    expect(dayOf(longer.body.firstDueAt)).toBe(DUE);
  });

  it('can be declined, asked for again, and withdrawn', async () => {
    const { reader, id } = await borrow('Udas Naslain', 'Bilal Hopeful');
    await ask(reader, id, addDays(DUE, 5));
    const declined = await refuse(id, 'The owner needs it back');
    expect(declined.status).toBe(200);
    expect(dayOf(declined.body.dueAt)).toBe(DUE);
    const sorry = await email(
      reader.email,
      'About more time with Udas Naslain',
    );
    expect(sorry.text).toContain('as before');
    expect(sorry.text).toContain('The owner needs it back');

    expect((await ask(reader, id, addDays(DUE, 3))).status).toBe(201);
    const withdrawn = await reader.post<MyRequest>(
      `/api/requests/${id}/more-time/cancel`,
    );
    expect(withdrawn.body.moreTime).toMatchObject({
      status: 'declined',
      librarianNote: 'The owner needs it back',
    });
    expect((await toAnswer()).desk.map((request) => request.id)).not.toContain(
      id,
    );
    expect(
      (await reader.post(`/api/requests/${id}/more-time/cancel`)).status,
    ).toBe(409);
    expect((await give(id, addDays(DUE, 3))).status).toBe(409);
  });

  it('must be for a later day, and for a book the reader has', async () => {
    const { reader, id } = await borrow('Jangloos', 'Careful Dates');
    for (const day of [
      DUE,
      addDays(DUE, -1),
      addDays(today, -1),
      addDays(today, 400),
      'later',
    ]) {
      expect((await ask(reader, id, day)).status, day).toBe(400);
    }
    const stranger = await joinAsReader('Not Theirs', CITY);
    expect((await ask(stranger, id, addDays(DUE, 5))).status).toBe(404);
    expect((await ask(nadia, id, addDays(DUE, 5))).status).toBe(404);

    await ask(reader, id, addDays(DUE, 5));
    expect((await give(id, DUE)).status).toBe(400);
    const cheeky = await reader.post(
      `/api/manage/requests/${id}/more-time/accept`,
      { dueOn: addDays(DUE, 5) },
    );
    expect(cheeky.status).toBe(403);
    expect(
      (await stranger.post(`/api/requests/${id}/more-time/cancel`)).status,
    ).toBe(404);

    // Nothing to extend until the book is lent.
    const book = await addBook(nadia, {
      title: 'Not Lent Yet',
      ownerName: 'Sara Owner',
      city: CITY,
    });
    const { body: request } = await stranger.post<MyRequest>(
      `/api/books/${book.id}/requests`,
    );
    expect((await ask(stranger, request.id, addDays(DUE, 5))).status).toBe(409);
  });

  it('is one answer, even when two librarians give theirs at once', async () => {
    const { reader, id } = await borrow('Dastak Na Do', 'Two Answers');
    await ask(reader, id, addDays(DUE, 5));
    const replies = await Promise.all([give(id, addDays(DUE, 5)), refuse(id)]);
    expect(new Set(replies.map(({ status }) => status))).toEqual(
      new Set([200, 409]),
    );
    const { dueAt, moreTime } = await mine(reader, id);
    expect(dayOf(dueAt)).toBe(
      moreTime!.status === 'granted' ? addDays(DUE, 5) : DUE,
    );
  });

  it('is forgotten when the book comes back first', async () => {
    const { reader, id } = await borrow('Basti', 'Quick Finish');
    await ask(reader, id, addDays(DUE, 5));
    await nadia.post(`/api/manage/requests/${id}/return`);
    expect(await mine(reader, id)).toMatchObject({
      status: 'returned',
      moreTime: null,
    });
    expect((await toAnswer()).desk.map((request) => request.id)).not.toContain(
      id,
    );
    expect((await give(id, addDays(DUE, 5))).status).toBe(409);
    expect((await ask(reader, id, addDays(DUE, 5))).status).toBe(409);
  });

  it('clears an overdue label, and a return in that time is not late', async () => {
    const { reader, id } = await borrow('Aag Ka Darya', 'Forgiven Reader');
    await makeOverdue(id);
    expect((await mine(reader, id)).overdue).toBe(true);
    expect((await ask(reader, id, addDays(today, -1))).status).toBe(400);
    await ask(reader, id, addDays(today, 3));
    const alert = await email(nadia.email, 'more time with Aag Ka Darya');
    expect(alert.text).toContain('It was due back on');

    expect((await give(id, addDays(today, 3))).status).toBe(200);
    expect((await mine(reader, id)).overdue).toBe(false);
    await nadia.post(`/api/manage/requests/${id}/return`);
    const { body } = await reader.get<MyProfile>('/api/me/profile');
    expect(body.returns).toMatchObject({ returned: 1, late: 0, overdue: 0 });
  });

  it('emails the librarians who want to hear of new requests, and no others', async () => {
    const omar = await signInAsLibrarian('Omar Quiet');
    const { body: settings } = await omar.get<object>('/api/manage/alerts');
    await omar.put('/api/manage/alerts', { ...settings, newRequests: false });
    const { reader, id } = await borrow('Zindagi Gulzar Hai', 'Still Reading');
    await ask(reader, id, addDays(DUE, 5));
    await email(nadia.email, 'more time with Zindagi Gulzar Hai');
    // The others were sent in the same go, so by now theirs would be here.
    await email('admin@club.example', 'more time with Zindagi Gulzar Hai');
    const told = await emails(omar.email);
    expect(told.map(({ subject }) => subject).join()).not.toContain('Zindagi');
  });
});
