import sharp from 'sharp';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { addDays, clubClock } from '../../src/common/dates.js';
import type {
  BookOffer,
  BookPage,
  CatalogueBook,
  ManagedBook,
  MyRequest,
  Page,
} from '../../src/contract.js';
import {
  addBook,
  joinAsReader,
  type Problem,
  signInAsAdmin,
  Visitor,
} from './support.js';

const dueOn = addDays(clubClock(new Date()).day, 10);

let desk: Visitor;
beforeAll(async () => {
  desk = await signInAsAdmin();
});

const addCopy = async (id: number, fields: Record<string, string>) => {
  const { status, body } = await desk.post<ManagedBook>(
    `/api/manage/books/${id}/copies`,
    fields,
  );
  expect(status).toBe(201);
  return body;
};

const shelf = async (reader: Visitor, query = '') =>
  (await reader.get<Page<CatalogueBook>>(`/api/books${query}`)).body;

const listed = async (title: string) =>
  (
    await desk.get<ManagedBook[]>(
      `/api/manage/books/listed?title=${encodeURIComponent(title)}`,
    )
  ).body.map(({ id }) => id);

const ask = (reader: Visitor, id: number) =>
  reader.post<MyRequest & Problem>(`/api/books/${id}/requests`);

// Each test has books, readers and a city of its own.
describe.concurrent('copies of a book', () => {
  it('are lent on their own, and on the shelf once', async () => {
    const first = await addBook(desk, {
      title: 'Copied Often',
      author: 'A. Writer',
      ownerName: 'Shahbaz',
      city: 'Mingora',
      borrowDays: '20',
    });
    const second = await addCopy(first.id, {
      ownerName: 'Bano',
      ownerContact: '0300 1112223',
      city: 'mingora',
      borrowDays: '14',
    });
    expect(second).toMatchObject({
      title: 'Copied Often',
      author: 'A. Writer',
      ownerName: 'Bano',
      ownerContact: '0300 1112223',
      borrowDays: 14,
      city: first.city,
      copies: 2,
    });
    // A copy of a copy is a copy of the first.
    const away = await addCopy(second.id, { ownerName: 'Chand', city: 'Swabi' });
    const { body: others } = await desk.get<ManagedBook[]>(
      `/api/manage/books/${second.id}/copies`,
    );
    expect(others.map(({ id }) => id)).toEqual([first.id, away.id]);
    expect(others[0]).toMatchObject({ copies: 3 });

    const [reader, other] = await Promise.all([
      joinAsReader('Copy Reader', 'Mingora'),
      joinAsReader('Copy Other', 'Mingora'),
    ]);
    expect(await shelf(reader)).toMatchObject({
      total: 1,
      items: [{ id: first.id, copies: 2 }],
    });

    const { body: request } = await ask(reader, first.id);
    await desk.post(`/api/manage/requests/${request.id}/accept`, { dueOn });
    // Whoever has one sees theirs, and everyone else sees the free one.
    expect((await shelf(reader)).items).toMatchObject([{ id: first.id }]);
    expect(await shelf(other)).toMatchObject({
      total: 1,
      items: [{ id: second.id, status: 'available' }],
    });
    expect((await shelf(other, '?status=lent')).items).toMatchObject([
      { id: first.id },
    ]);
    const page = await other.get<BookPage>(`/api/books/${first.id}`);
    expect(page.body.otherCopies).toEqual([
      {
        id: second.id,
        ownerName: 'Bano',
        status: 'available',
        myRequest: null,
      },
    ]);

    const greedy = await ask(reader, second.id);
    expect(greedy).toMatchObject({
      status: 409,
      body: { message: 'You already have another copy of this book' },
    });
    expect((await ask(other, second.id)).status).toBe(201);
  });

  it('need an owner and a city, and a book that is listed', async () => {
    const book = await addBook(desk, {
      title: 'Only One',
      ownerName: 'Ali',
      city: 'Hunza',
    });
    const path = `/api/manage/books/${book.id}/copies`;
    const empty = await desk.post<Problem>(path);
    expect(empty.status).toBe(400);
    expect(Object.keys(empty.body.fields ?? {}).sort()).toEqual([
      'city',
      'ownerName',
    ]);
    const reader = await joinAsReader('Not Staff', 'Hunza');
    const copy = { ownerName: 'Me', city: 'Hunza' };
    expect((await reader.post(path, copy)).status).toBe(403);
    await desk.delete(`/api/manage/books/${book.id}`);
    expect((await desk.post(path, copy)).status).toBe(404);
  });

  it('share a title and a cover, whichever one is edited', async () => {
    const picture = await sharp({
      create: { width: 60, height: 90, channels: 3, background: '#7a3b3b' },
    })
      .png()
      .toBuffer();
    const form = (fields: Record<string, string>, cover = false) => {
      const data = new FormData();
      for (const [name, value] of Object.entries(fields)) data.set(name, value);
      if (cover) data.set('cover', new Blob([picture]), 'cover.png');
      return data;
    };
    const { body: first } = await desk.post<ManagedBook>(
      '/api/manage/books',
      form({ title: 'Typpo', ownerName: 'Ali', city: 'Khaplu' }, true),
    );
    const copy = await addCopy(first.id, { ownerName: 'Bano', city: 'Astore' });
    expect(copy.coverUrl).toBe(first.coverUrl);

    const theirs = { ownerName: 'Bano Bibi', city: 'Astore' };
    await desk.put(
      `/api/manage/books/${copy.id}`,
      form({ title: 'Typo', ...theirs }, true),
    );
    const read = async (id: number) =>
      (await desk.get<ManagedBook>(`/api/manage/books/${id}`)).body;
    const [one, two] = await Promise.all([read(first.id), read(copy.id)]);
    expect(one).toMatchObject({
      title: 'Typo',
      ownerName: 'Ali',
      city: { name: 'Khaplu' },
      coverUrl: two.coverUrl,
    });
    expect(two.ownerName).toBe('Bano Bibi');
    expect((await desk.send(first.coverUrl!)).status).toBe(404);
    expect((await desk.send(two.coverUrl!)).status).toBe(200);

    // The first one can go without taking the others along.
    await desk.delete(`/api/manage/books/${first.id}`);
    expect(await read(copy.id)).toMatchObject({ copies: 1 });
    expect((await desk.send(two.coverUrl!)).status).toBe(200);
    const next = await addCopy(copy.id, { ownerName: 'Chand', city: 'Khaplu' });
    expect(next).toMatchObject({ title: 'Typo', copies: 2 });
  });

  it('can answer a reader’s offer', async () => {
    const [reader, book] = await Promise.all([
      joinAsReader('Has One Too', 'Chitral'),
      addBook(desk, { title: 'Offered Twice', ownerName: 'Ali', city: 'Dir' }),
    ]);
    const { body: offer } = await reader.post<BookOffer>('/api/offers', {
      title: 'offered twice',
      city: 'Chitral',
    });
    const copy = await addCopy(book.id, {
      ownerName: 'Has One Too',
      city: 'Chitral',
      offerId: String(offer.id),
    });
    const { body: offers } = await reader.get<BookOffer[]>('/api/offers');
    expect(offers).toMatchObject([{ status: 'listed', book: { id: copy.id } }]);
    const { body: page } = await reader.get<BookPage>(`/api/books/${copy.id}`);
    expect(page).toMatchObject({ yours: true, title: 'Offered Twice' });
  });

  it('are found by title before a book is added twice', async () => {
    const add = (title: string) =>
      addBook(desk, { title, ownerName: 'Ali', city: 'Mastung' });
    const [quilt, urdu, subtitled] = await Promise.all([
      add('The Patchwork-Quilt'),
      add('خدا کی بستی'),
      add('Zebra Crossing: A History'),
    ]);
    await addCopy(quilt.id, { ownerName: 'Bano', city: 'Mastung' });

    for (const typed of [
      'patchwork quilt',
      'THE PATCHWORK QUILT!',
      'the pachwork qiult',
    ]) {
      expect(await listed(typed), typed).toEqual([quilt.id]);
    }
    expect(await listed('خدا کی بستی')).toEqual([urdu.id]);
    expect(await listed('آنگن کے پار')).toEqual([]);
    expect(await listed('Zebra crossing')).toEqual([subtitled.id]);
    expect(await listed('Zebra Crossing: The Sequel')).toEqual([]);
    expect(await listed('Patchwork')).toEqual([]);
    expect(await listed('?!')).toEqual([]);

    await desk.delete(`/api/manage/books/${urdu.id}`);
    expect(await listed('خدا کی بستی')).toEqual([]);
    const reader = await joinAsReader('Nosy Reader', 'Mastung');
    const { status } = await reader.get('/api/manage/books/listed?title=x');
    expect(status).toBe(403);
  });

  it.skipIf(!inject('hasPages'))('have a place on the pages', async () => {
    const first = await addBook(desk, {
      title: 'Paged Twice',
      ownerName: 'Shahbaz',
      city: 'Nushki',
    });
    const words = async (visitor: Visitor, path: string) =>
      (await (await visitor.send(path)).text())
        .replace(/<!--.*?-->/gs, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ');
    const page = `/manage/books/${first.id}`;
    expect(await words(desk, page)).toMatch(
      /Other copies This is the only one\. .*Add a copy .*Lending history/,
    );
    expect(await words(desk, `${page}/copies/new`)).toMatch(
      /Add a copy of Paged Twice .*Owner’s name .*City the owner lives in .*Add this copy/,
    );
    const second = await addCopy(first.id, {
      ownerName: 'Bano',
      city: 'Nushki',
    });
    expect(await words(desk, page)).toMatch(
      /Other copies The same book, from other owners\. .*Bano , Nushki .*Available/,
    );
    expect(await words(desk, '/manage/books?q=paged')).toContain(
      'One of 2 copies.',
    );
    expect(await words(desk, `/manage/books/${second.id}/edit`)).toContain(
      'change on all 2 copies of this book',
    );
    const reader = await joinAsReader('Paged Reader', 'Nushki');
    expect(await words(reader, '/books')).toMatch(/Paged Twice .*2 copies/);
    expect(await words(reader, `/books/${first.id}`)).toMatch(
      /Other copies .*From Bano .*Available .*Who had it before/,
    );
    await ask(reader, second.id);
    expect(await words(reader, `/books/${first.id}`)).toContain(
      'You have already asked for another copy of this book.',
    );
  });
});

describe('the order of the shelves', () => {
  it('puts free books first, and the most wanted first among them', async () => {
    const add = (title: string) =>
      addBook(desk, { title, ownerName: 'Ali', city: 'Pasni' });
    const [plain, opened, asked] = [
      await add('A Plain One'),
      await add('B Opened'),
      await add('C Asked For'),
    ];
    const [reader, far] = await Promise.all([
      joinAsReader('Orders Shelves', 'Pasni'),
      joinAsReader('Far From There', 'Astore'),
    ]);
    const titles = async () =>
      (await shelf(reader)).items.map(({ title }) => title);
    const look = async (who: Visitor, id: number) =>
      (await who.post(`/api/books/${id}/opened`)).status;

    expect(await titles()).toEqual(['A Plain One', 'B Opened', 'C Asked For']);

    // Only books on their own shelves count, and nobody is told which those are.
    expect(await look(far, asked.id)).toBe(204);
    expect(await look(reader, opened.id)).toBe(204);
    expect(await titles()).toEqual(['B Opened', 'A Plain One', 'C Asked For']);

    // However much it is wanted, a book that is out goes to the end.
    const { body: request } = await ask(reader, asked.id);
    const atDesk = async () =>
      (
        await desk.get<Page<ManagedBook>>(
          `/api/manage/books?city=${plain.city.id}`,
        )
      ).body.items.map(({ title }) => title);
    const outLast = ['B Opened', 'A Plain One', 'C Asked For'];
    expect(await titles()).toEqual(outLast);
    await desk.post(`/api/manage/requests/${request.id}/accept`, { dueOn });
    expect(await titles()).toEqual(outLast);
    expect(await atDesk()).toEqual(outLast);

    await desk.post(`/api/manage/requests/${request.id}/return`);
    const wanted = ['C Asked For', 'B Opened', 'A Plain One'];
    expect(await titles()).toEqual(wanted);
    expect(await atDesk()).toEqual(wanted);

    // Requested books come before those on loan.
    const again = await ask(reader, asked.id);
    await desk.post(`/api/manage/requests/${again.body.id}/accept`, { dueOn });
    const waiting = await ask(reader, plain.id);
    expect(await titles()).toEqual(['B Opened', 'A Plain One', 'C Asked For']);
    await desk.post(`/api/manage/requests/${again.body.id}/return`);

    // A change of mind does not count.
    await reader.post(`/api/requests/${waiting.body.id}/cancel`);
    expect(await titles()).toEqual(wanted);

    // Copies count together.
    const copy = await addCopy(plain.id, { ownerName: 'Bano', city: 'Pasni' });
    await look(reader, plain.id);
    await look(reader, copy.id);
    expect(await titles()).toEqual(['C Asked For', 'A Plain One', 'B Opened']);
    expect((await new Visitor().post(`/api/books/${plain.id}/opened`)).status)
      .toBe(401);
  });
});
