import sharp from 'sharp';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { addDays, clubClock } from '../../src/common/dates.js';
import type {
  BookOffer,
  BookPage,
  CatalogueBook,
  Loan,
  LoanPhoto,
  ManagedBook,
  ManagedRequest,
  MyProfile,
  MyRequest,
  NotificationFeed,
  OwnerReturn,
  Page,
  RequestCounts,
} from '../../src/contract.js';
import {
  addBook,
  ADMIN_EMAIL,
  email,
  emails,
  joinAsReader,
  lendNewBook,
  type Problem,
  signInAsAdmin,
  Visitor,
} from './support.js';

const dueOn = addDays(clubClock(new Date()).day, 10);

let desk: Visitor;
let picture: Buffer;
beforeAll(async () => {
  desk = await signInAsAdmin();
  picture = await sharp({
    create: { width: 1600, height: 900, channels: 3, background: '#7a2233' },
  })
    .jpeg()
    .toBuffer();
});

const manage = (id: number, what: string) =>
  `/api/manage/requests/${id}/${what}`;

const giveBack = (id: number, condition: string, note?: string) =>
  desk.post<ManagedRequest & Problem>(manage(id, 'return'), {
    condition,
    note,
  });

const trustOf = async (reader: Visitor) =>
  (await reader.get<MyProfile>('/api/me/profile')).body.trust;

const photo = (stage: string, bytes: Buffer = picture) => {
  const form = new FormData();
  form.set('stage', stage);
  form.set('photo', new Blob([new Uint8Array(bytes)]), 'book.jpg');
  return form;
};

const words = async (visitor: Visitor, path: string) =>
  (await (await visitor.send(path)).text())
    .replace(/<!--.*?-->/gs, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

const subjects = async (person: { email: string }) =>
  (await emails(person.email)).map(({ subject }) => subject);

/** A reader puts books of their own on the shelf. Each is worth three points. */
async function lendOwn(
  reader: Visitor,
  city: string,
  titles: string[],
  trustedOnly = false,
) {
  const books: ManagedBook[] = [];
  for (const title of titles) {
    const { body: offer } = await reader.post<BookOffer>('/api/offers', {
      title,
      city,
      ...(trustedOnly && { trustedOnly: 'on' }),
    });
    books.push(
      await addBook(desk, {
        title,
        city,
        ownerName: 'A Reader',
        offerId: String(offer.id),
        ...(trustedOnly && { trustedOnly: 'on' }),
      }),
    );
  }
  return books;
}

// Each test has books, readers and a city of its own.
describe.concurrent('keeping lent books safe', () => {
  it('gives points back once a damaged book is put right', async () => {
    const reader = await joinAsReader('Mends Things', 'Zhob');
    const loan = await lendNewBook(desk, reader, {
      title: 'To Be Mended',
      city: 'Zhob',
      dueOn,
    });
    const settle = (as: string, note?: string) =>
      desk.put<ManagedRequest & Problem>(manage(loan.id, 'settled'), {
        as,
        note,
      });
    expect((await settle('repaired')).status).toBe(409);
    await giveBack(loan.id, 'damaged', 'Loose pages');
    expect(await trustOf(reader)).toEqual({ level: 'low', points: -2 });
    expect((await settle('prayed')).body.fields).toEqual({
      as: 'Say how it was put right',
    });
    expect(
      (await reader.put(manage(loan.id, 'settled'), { as: 'repaired' })).status,
    ).toBe(403);

    const settled = await settle('repaired', 'Glued by a binder');
    expect(settled.body.review).toMatchObject({
      condition: 'damaged',
      settled: { as: 'repaired', note: 'Glued by a binder' },
    });
    expect(await trustOf(reader)).toEqual({ level: 'good', points: 0 });
    const letter = await email(reader.email, 'putting To Be Mended right');
    expect(letter.text).toContain('Glued by a binder');
    const { body: mine } = await reader.get<MyRequest[]>('/api/requests');
    expect(mine[0]?.review?.settled?.as).toBe('repaired');

    // It was a mistake, then it was not.
    const undone = await desk.delete<ManagedRequest>(
      manage(loan.id, 'settled'),
    );
    expect(undone.body.review?.settled).toBeNull();
    expect((await trustOf(reader)).points).toBe(-2);
    await settle('agreed');

    // A new remark on the same damage keeps it. Another condition does not.
    const review = (condition: string) =>
      desk.put<ManagedRequest>(manage(loan.id, 'review'), { condition });
    expect((await review('damaged')).body.review?.settled?.as).toBe('agreed');
    expect((await review('worn')).body.review?.settled).toBeNull();
    expect((await settle('replaced')).status).toBe(409);
  });

  it('keeps photos of a book from when it was lent and came back', async () => {
    const [reader, stranger] = await Promise.all([
      joinAsReader('Takes Photos', 'Loralai'),
      joinAsReader('Not Their Loan', 'Loralai'),
    ]);
    const loan = await lendNewBook(desk, reader, {
      title: 'Well Photographed',
      city: 'Loralai',
      dueOn,
    });
    const own = `/api/requests/${loan.id}/photos`;
    const added = await reader.post<LoanPhoto[]>(own, photo('lent'));
    expect(added).toMatchObject({
      status: 201,
      body: [{ stage: 'lent', byReader: true }],
    });
    expect((await stranger.post(own, photo('lent'))).status).toBe(404);
    expect((await reader.post(own, photo('middle'))).status).toBe(400);
    expect(
      (await reader.post(own, photo('lent', Buffer.from('not one')))).status,
    ).toBe(400);
    const both = await desk.post<LoanPhoto[]>(
      manage(loan.id, 'photos'),
      photo('lent'),
    );
    expect(both.body.map(({ byReader }) => byReader)).toEqual([true, false]);
    const [theirs, librarians] = both.body as [LoanPhoto, LoanPhoto];

    const file = await reader.send(theirs.url);
    expect(file.headers.get('content-type')).toBe('image/webp');
    expect(file.headers.get('cache-control')).toContain('private');
    const { width } = await sharp(
      Buffer.from(await file.arrayBuffer()),
    ).metadata();
    expect(width).toBe(1200);
    expect((await new Visitor().send(theirs.url)).status).toBe(401);

    // They can take back their own, but not what a librarian saw.
    expect((await reader.delete(`${own}/${librarians.id}`)).status).toBe(404);
    expect(
      (await reader.delete<LoanPhoto[]>(`${own}/${theirs.id}`)).body,
    ).toMatchObject([{ id: librarians.id }]);
    expect((await reader.send(theirs.url)).status).toBe(404);

    // Six, even when they all arrive at once.
    const many = await Promise.all(
      Array.from({ length: 7 }, () => reader.post(own, photo('back'))),
    );
    expect(many.map(({ status }) => status).sort((a, b) => a - b)).toEqual([
      201, 201, 201, 201, 201, 201, 409,
    ]);

    await giveBack(loan.id, 'good');
    expect((await reader.post(own, photo('lent'))).status).toBe(409);
    expect((await reader.delete(`${own}/${theirs.id}`)).status).toBe(409);
    const later = await desk.post(manage(loan.id, 'photos'), photo('lent'));
    expect(later.status).toBe(201);
    const { body: history } = await desk.get<Page<Loan>>(
      `/api/manage/loans?book=${loan.book.id}`,
    );
    expect(history.items[0]?.photos).toHaveLength(8);

    // They go with the reader.
    const { id } = await reader.me();
    await desk.delete(`/api/manage/users/${id}`);
    expect((await desk.send(librarians.url)).status).toBe(404);
    const { body: after } = await desk.get<Page<Loan>>(
      `/api/manage/loans?book=${loan.book.id}`,
    );
    expect(after.items[0]?.photos).toEqual([]);
  });

  it('asks the owner whether it came back as a librarian said', async () => {
    const [owner, byEmail, reader] = await Promise.all([
      joinAsReader('Owns It', 'Sibi'),
      joinAsReader('Written Down', 'Sibi'),
      joinAsReader('Borrowed It', 'Sibi'),
    ]);
    const [offered] = await lendOwn(owner, 'Sibi', ['An Heirloom']);
    const listed = await addBook(desk, {
      title: 'Known By Email',
      city: 'Sibi',
      ownerName: 'Written Down',
      ownerContact: ` ${byEmail.email.toUpperCase()} `,
    });
    // Nobody borrows from themselves.
    for (const [person, book] of [
      [owner, offered!],
      [byEmail, listed],
    ] as const) {
      expect(
        (await person.post(`/api/books/${book.id}/requests`)).status,
      ).toBe(409);
      const { body } = await person.get<BookPage>(`/api/books/${book.id}`);
      expect(body.yours).toBe(true);
    }

    const borrow = async (book: ManagedBook) => {
      const { body } = await reader.post<MyRequest>(
        `/api/books/${book.id}/requests`,
      );
      await desk.post(manage(body.id, 'accept'), { dueOn });
      return body;
    };
    const loan = await borrow(offered!);
    await giveBack(loan.id, 'good', 'As new');
    const other = await borrow(listed);
    await giveBack(other.id, 'worn');

    const letter = await email(owner.email, 'Your book An Heirloom is back');
    expect(letter.text).toContain('As new');
    expect(letter.text).not.toContain('Borrowed It');
    await email(byEmail.email, 'Your book Known By Email is back');

    const returns = async (person: Visitor) =>
      (await person.get<OwnerReturn[]>('/api/owned-returns')).body;
    expect(await returns(reader)).toEqual([]);
    expect(await returns(byEmail)).toMatchObject([
      { requestId: other.id, review: { condition: 'worn' }, answer: null },
    ]);
    const before = await returns(owner);
    expect(before).toMatchObject([
      { requestId: loan.id, review: { condition: 'good' }, answer: null },
    ]);
    expect(JSON.stringify(before)).not.toContain('Borrowed It');

    const path = `/api/owned-returns/${loan.id}`;
    expect((await reader.post(path, { agrees: true })).status).toBe(404);
    expect(
      (await owner.post<Problem>(path, { agrees: false })).body.fields,
    ).toEqual({ note: 'Tell the librarians what is wrong' });
    await owner.post(path, { agrees: false, note: 'Page 9 is gone' });
    const warned = await email(ADMIN_EMAIL, 'Owns It disagrees about');
    expect(warned.text).toContain('Page 9 is gone');

    const disputes = async () => {
      const [list, counts, feed] = await Promise.all([
        desk.get<Page<Loan>>('/api/manage/loans?disputed=true'),
        desk.get<RequestCounts>('/api/manage/requests/counts'),
        desk.get<NotificationFeed>('/api/notifications'),
      ]);
      return {
        ids: list.body.items.map(({ requestId }) => requestId),
        counted: counts.body.disputes,
        inBell: feed.body.disputes,
      };
    };
    expect(await disputes()).toEqual({
      ids: [loan.id],
      counted: 1,
      inBell: 1,
    });
    // The reader does not see what the owner wrote.
    const mine = await reader.get<MyRequest[]>('/api/requests');
    expect(JSON.stringify(mine.body)).not.toContain('Page 9');
    if (inject('hasPages')) {
      expect(await words(desk, '/manage/requests')).toMatch(
        /Owners who disagree with a remark .*An Heirloom .*Borrowed It .*The owner disagrees “ ?Page 9 is gone ?” .*Look at it again/,
      );
      expect(await words(owner, '/requests')).toMatch(
        /Books of yours that came back An Heirloom .*in good condition\. .*You said this is not right\./,
      );
    }

    // A librarian looks again, and the owner is asked again.
    await desk.put(manage(loan.id, 'review'), {
      condition: 'damaged',
      note: 'Page 9 is missing',
    });
    expect(await disputes()).toEqual({ ids: [], counted: 0, inBell: 0 });
    expect(await returns(owner)).toMatchObject([
      { review: { condition: 'damaged' }, answer: null },
    ]);
    expect(
      (await subjects(owner)).filter((subject) =>
        subject.includes('An Heirloom is back'),
      ).length,
    ).toBeGreaterThan(0);
    await owner.post(path, { agrees: true });
    const { body: history } = await desk.get<Page<Loan>>(
      `/api/manage/loans?book=${offered!.id}`,
    );
    expect(history.items[0]?.review?.owner).toMatchObject({ agrees: true });
  });

  it('lets someone with low trust have one book for two weeks', async () => {
    const reader = await joinAsReader('Must Earn It', 'Kalat');
    const lost = await lendNewBook(desk, reader, {
      title: 'Gone For Good',
      city: 'Kalat',
      dueOn,
    });
    await giveBack(lost.id, 'lost');
    const [first, second] = [
      await addBook(desk, { title: 'One', city: 'Kalat', ownerName: 'Ali' }),
      await addBook(desk, { title: 'Two', city: 'Kalat', ownerName: 'Ali' }),
    ];
    const ask = (book: ManagedBook, days?: number) =>
      reader.post<MyRequest & Problem>(`/api/books/${book.id}/requests`, {
        days,
      });
    const terms = async (book: ManagedBook) =>
      (await reader.get<BookPage>(`/api/books/${book.id}`)).body.terms;

    expect(await terms(first)).toEqual({ maxDays: 14, barrier: null });
    expect((await ask(first, 15)).body.message).toContain('up to 14 days');
    // The book's usual thirty days are too many, so they get what they can.
    const both = await Promise.all([ask(first), ask(second)]);
    expect(both.map(({ status }) => status).sort((a, b) => a - b)).toEqual([201, 409]);
    const asked = both.find(({ status }) => status === 201)!.body;
    expect(asked.requestedDays).toBe(14);
    const left = asked.book.id === first.id ? second : first;
    expect(await terms(left)).toMatchObject({ barrier: 'one_at_a_time' });
    if (inject('hasPages')) {
      expect(await words(reader, `/books/${left.id}`)).toContain(
        'You can have one book at a time for now',
      );
    }

    // A librarian can still give them longer.
    const longer = addDays(clubClock(new Date()).day, 40);
    expect(
      (await desk.post(manage(asked.id, 'accept'), { dueOn: longer })).status,
    ).toBe(200);
    // Lending two of their own makes up for the lost one.
    await lendOwn(reader, 'Kalat', ['Mine To Lend', 'Mine As Well']);
    expect(await trustOf(reader)).toEqual({ level: 'good', points: 1 });
    expect((await ask(left, 60)).status).toBe(201);
  });

  it('keeps a book for trusted readers if its owner says so', async () => {
    const [owner, reader] = await Promise.all([
      joinAsReader('Careful Owner', 'Kharan'),
      joinAsReader('Becomes Trusted', 'Kharan'),
    ]);
    const [rare] = await lendOwn(owner, 'Kharan', ['A First Edition'], true);
    const { body: offers } = await owner.get<BookOffer[]>('/api/offers');
    expect(offers[0]?.trustedOnly).toBe(true);
    expect(rare).toMatchObject({ trustedOnly: true });

    const onShelf = async () => {
      const { body } = await reader.get<Page<CatalogueBook>>(
        '/api/books?q=first%20edition',
      );
      return body.items;
    };
    expect(await onShelf()).toMatchObject([
      { id: rare!.id, trustedOnly: true },
    ]);
    const ask = () =>
      reader.post<Problem>(`/api/books/${rare!.id}/requests`);
    expect(await ask()).toMatchObject({
      status: 409,
      body: { message: 'Its owner lends this book to trusted readers only' },
    });
    const page = `/api/books/${rare!.id}`;
    expect((await reader.get<BookPage>(page)).body.terms.barrier).toBe(
      'trusted_only',
    );
    if (inject('hasPages')) {
      expect(await words(reader, '/books')).toContain('For trusted readers');
      const seen = await words(reader, `/books/${rare!.id}`);
      expect(seen).toContain('Trusted readers only');
      expect(seen).not.toContain('How long do you need it?');
      expect(await words(desk, `/manage/books/${rare!.id}/edit`)).toContain(
        'Lend it to trusted readers only',
      );
    }

    // Someone else's copy that anyone can have is the one they are shown.
    const { body: open } = await desk.post<ManagedBook>(
      `/api/manage/books/${rare!.id}/copies`,
      { ownerName: 'Ali', city: 'Kharan' },
    );
    expect(open.trustedOnly).toBe(false);
    expect(await onShelf()).toMatchObject([
      { id: open.id, trustedOnly: false, copies: 2 },
    ]);

    await lendOwn(reader, 'Kharan', ['T One', 'T Two', 'T Three', 'T Four']);
    expect(await trustOf(reader)).toEqual({ level: 'trusted', points: 12 });
    expect((await reader.get<BookPage>(page)).body.terms.barrier).toBeNull();
    expect((await ask()).status).toBe(201);
  });
});
