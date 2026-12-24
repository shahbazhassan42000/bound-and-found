import { beforeAll, describe, expect, inject, it } from 'vitest';
import { addDays, clubClock } from '../../src/common/dates.js';
import type {
  BookOffer,
  Condition,
  Loan,
  ManagedBook,
  ManagedRequest,
  Member,
  MyProfile,
  MyRequest,
  Page,
  ReaderSummary,
} from '../../src/contract.js';
import {
  addBook,
  email,
  emails,
  joinAsReader,
  lendNewBook,
  makeOverdue,
  type Problem,
  signInAsAdmin,
  Visitor,
} from './support.js';

const dueOn = addDays(clubClock(new Date()).day, 10);

let desk: Visitor;
beforeAll(async () => {
  desk = await signInAsAdmin();
});

const giveBack = (id: number, condition?: Condition, note?: string) =>
  desk.post<ManagedRequest & Problem>(`/api/manage/requests/${id}/return`, {
    condition,
    note,
  });

const review = (id: number, condition: string, note?: string) =>
  desk.put<ManagedRequest & Problem>(`/api/manage/requests/${id}/review`, {
    condition,
    note,
  });

const cardOf = async (reader: Visitor) =>
  (await reader.get<MyProfile>('/api/me/profile')).body;

const lend = (reader: Visitor, title: string, city: string) =>
  lendNewBook(desk, reader, { title, city, dueOn });

// Each test has books, readers and a city of its own.
describe.concurrent('how a book came back', () => {
  it('goes on the reader’s card, where librarians see it', async () => {
    const reader = await joinAsReader('Remarked Upon', 'Kohat');
    const [good, torn] = [
      await lend(reader, 'Kept Well', 'Kohat'),
      await lend(reader, 'Torn Pages', 'Kohat'),
    ];
    const back = await giveBack(good.id, 'good');
    expect(back).toMatchObject({
      status: 200,
      body: { status: 'returned', review: { condition: 'good', note: null } },
    });
    expect((await cardOf(reader)).trust).toEqual({ level: 'good', points: 2 });

    await giveBack(torn.id, 'damaged', 'Pages 10 to 12 are torn');
    const card = await cardOf(reader);
    // Two for the first book. One for being on time, less three, for the second.
    expect(card.trust).toEqual({ level: 'good', points: 0 });
    expect(card.returns).toMatchObject({
      returned: 2,
      late: 0,
      good: 1,
      lost: 0,
      remarks: [
        {
          title: 'Torn Pages',
          condition: 'damaged',
          note: 'Pages 10 to 12 are torn',
        },
      ],
    });
    const letter = await email(reader.email, 'A remark about Torn Pages');
    expect(letter.text).toContain('Pages 10 to 12 are torn');
    expect(letter.text).toContain('came back damaged');
    const { body: mine } = await reader.get<MyRequest[]>('/api/requests');
    expect(mine.find(({ id }) => id === torn.id)?.review).toEqual({
      condition: 'damaged',
      note: 'Pages 10 to 12 are torn',
      settled: null,
    });

    const { body: seen } = await desk.get<Member>(
      `/api/manage/members/${card.id}`,
    );
    expect(seen.returns).toEqual(card.returns);
    const { body: loans } = await desk.get<Page<Loan>>(
      `/api/manage/loans?reader=${card.id}`,
    );
    expect(loans.items.map((loan) => loan.review?.condition)).toEqual([
      'damaged',
      'good',
    ]);
    // A damaged book can still be lent. A good one is no news.
    const { body: book } = await desk.get<ManagedBook>(
      `/api/manage/books/${torn.book.id}`,
    );
    expect(book).toMatchObject({ status: 'available', hidden: false });
    expect(
      (await emails(reader.email)).map(({ subject }) => subject).join(),
    ).not.toContain('A remark about Kept Well');
  });

  it('hides a book that was lost, and tells nobody it is back', async () => {
    const [reader, waiting] = await Promise.all([
      joinAsReader('Loses Things', 'Tank'),
      joinAsReader('Still Waiting', 'Tank'),
    ]);
    const loan = await lend(reader, 'Never Seen Again', 'Tank');
    await waiting.call('PUT', `/api/books/${loan.book.id}/watch`);
    await giveBack(loan.id, 'lost', 'Left on a bus');

    const book = async () =>
      (await desk.get<ManagedBook>(`/api/manage/books/${loan.book.id}`)).body;
    expect(await book()).toMatchObject({ hidden: true, loan: null });
    expect((await waiting.get(`/api/books/${loan.book.id}`)).status).toBe(404);
    expect((await cardOf(reader)).returns).toMatchObject({
      returned: 0,
      late: 0,
      lost: 1,
    });
    expect((await cardOf(reader)).trust).toEqual({ level: 'low', points: -5 });
    await email(reader.email, 'A remark about Never Seen Again');
    expect(
      (await emails(waiting.email)).map(({ subject }) => subject).join(),
    ).not.toContain('Never Seen Again');

    // The desk is warned the next time they ask.
    const next = await addBook(desk, {
      title: 'Asks Again',
      ownerName: 'Ali',
      city: 'Tank',
    });
    await reader.post(`/api/books/${next.id}/requests`);
    const { body: asked } = await desk.get<Page<ManagedRequest>>(
      '/api/manage/requests',
    );
    expect(
      asked.items.find((item) => item.book.id === next.id)?.reader.trust,
    ).toEqual({ level: 'low', points: -5 });
    const { body: readers } = await desk.get<Page<ReaderSummary>>(
      '/api/manage/readers?q=loses%20things',
    );
    expect(readers.items).toMatchObject([{ trust: { level: 'low' } }]);

    // It turned up, a little worn. It is shown once a librarian says so.
    expect((await review(loan.id, 'worn')).status).toBe(200);
    expect(await book()).toMatchObject({ hidden: true });
    expect((await cardOf(reader)).trust).toEqual({ level: 'good', points: 1 });
    await desk.put(`/api/manage/books/${loan.book.id}/hidden`, {
      hidden: false,
    });
    await email(waiting.email, 'Never Seen Again is back');
  });

  it('can be said later, once the book is back', async () => {
    const reader = await joinAsReader('Reviewed Later', 'Sahiwal');
    const loan = await lend(reader, 'Found Later', 'Sahiwal');
    expect((await review(loan.id, 'damaged')).status).toBe(409);
    expect((await giveBack(loan.id)).body.review).toBeNull();
    expect((await review(loan.id, 'eaten')).body.fields).toEqual({
      condition: 'Say what condition it is in',
    });
    const path = `/api/manage/requests/${loan.id}/review`;
    expect((await reader.put(path, { condition: 'good' })).status).toBe(403);
    const said = await review(loan.id, 'damaged', 'The cover is stained');
    expect(said.body.review).toEqual({
      condition: 'damaged',
      note: 'The cover is stained',
      settled: null,
      owner: null,
    });

    // Someone has it now, so it was not lost the time before.
    const { body: again } = await reader.post<MyRequest>(
      `/api/books/${loan.book.id}/requests`,
    );
    await desk.post(`/api/manage/requests/${again.id}/accept`, { dueOn });
    expect((await review(loan.id, 'lost')).status).toBe(409);
    expect((await cardOf(reader)).returns.lost).toBe(0);
  });

  it('is made up for by lending books of their own', async () => {
    const reader = await joinAsReader('Earns It Back', 'Narowal');
    const loan = await lend(reader, 'Late And Torn', 'Narowal');
    await makeOverdue(loan.id);
    await giveBack(loan.id, 'damaged');
    expect((await cardOf(reader)).trust).toEqual({ level: 'low', points: -4 });

    const offerOne = async (title: string) => {
      const { body: offer } = await reader.post<BookOffer>('/api/offers', {
        title,
        city: 'Narowal',
      });
      return offer;
    };
    const first = await offerOne('Mine One');
    // Offering is not lending yet.
    expect((await cardOf(reader)).trust.points).toBe(-4);
    const shelve = (offer: BookOffer) =>
      addBook(desk, {
        title: offer.title,
        ownerName: 'Earns It Back',
        city: 'Narowal',
        offerId: String(offer.id),
      });
    await shelve(first);
    const second = await shelve(await offerOne('Mine Two'));
    expect(await cardOf(reader)).toMatchObject({
      trust: { level: 'good', points: 2 },
      booksLent: 2,
    });
    // Taking a book out of the library takes its points along.
    await desk.delete(`/api/manage/books/${second.id}`);
    expect(await cardOf(reader)).toMatchObject({
      trust: { level: 'low', points: -1 },
      booksLent: 1,
    });
  });

  it('loses its remark, and keeps the condition, when they leave', async () => {
    const reader = await joinAsReader('Leaves Soon', 'Layyah');
    const loan = await lend(reader, 'Left Behind', 'Layyah');
    await giveBack(loan.id, 'worn', 'Tea on page 3');
    const { id } = await reader.me();
    expect((await desk.delete(`/api/manage/users/${id}`)).status).toBe(204);
    const { body } = await desk.get<Page<Loan>>(
      `/api/manage/loans?book=${loan.book.id}`,
    );
    expect(body.items).toMatchObject([
      { reader: null, review: { condition: 'worn', note: null } },
    ]);
  });

  it.skipIf(!inject('hasPages'))('is on the pages', async () => {
    const reader = await joinAsReader('Paged Remarks', 'Bhakkar');
    const loan = await lend(reader, 'Paged And Torn', 'Bhakkar');
    await giveBack(loan.id, 'damaged', 'The spine is broken');
    const { id } = await reader.me();
    const next = await addBook(desk, {
      title: 'Paged Next',
      ownerName: 'Ali',
      city: 'Bhakkar',
    });
    await reader.post(`/api/books/${next.id}/requests`);
    const words = async (visitor: Visitor, path: string) =>
      (await (await visitor.send(path)).text())
        .replace(/<!--.*?-->/gs, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ');

    const onCard =
      /Standing Low trust , -2 points .*Returns 1 book returned, on time .*Paged And Torn , damaged in \w+ \d{4}: “ The spine is broken ”/;
    expect(await words(reader, '/profile')).toMatch(onCard);
    const member = await words(desk, `/manage/members/${id}`);
    expect(member).toMatch(onCard);
    expect(member).toMatch(
      /Returned on time Damaged “ ?The spine is broken ?” Change the remarks/,
    );
    expect(await words(desk, '/manage/requests')).toMatch(
      /Paged Remarks Low trust /,
    );
    expect(await words(desk, '/manage/readers?q=paged%20remarks')).toContain(
      'Low trust',
    );
    expect(await words(reader, '/requests')).toMatch(
      /Thank you\. It came back: damaged\. The librarian wrote The spine is broken/,
    );
    expect(await words(desk, '/manage/history')).toMatch(
      /Paged And Torn .*Damaged ?: “ The spine is broken ”/,
    );
  });
});
