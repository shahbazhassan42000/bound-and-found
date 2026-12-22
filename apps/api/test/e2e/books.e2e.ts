import sharp from 'sharp';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { addDays, clubClock } from '../../src/common/dates.js';
import type {
  BookPage,
  CatalogueBook,
  CityWithBooks,
  CoverSuggestion,
  ManagedBook,
  MyRequest,
  Page,
  WatchedBook,
} from '../../src/contract.js';
import {
  addBook,
  ADMIN_EMAIL,
  email,
  emails,
  joinAsReader,
  lendNewBook,
  linkIn,
  type Problem,
  signInAsAdmin,
  signInAsLibrarian,
  Visitor,
} from './support.js';

const dueOn = addDays(clubClock(new Date()).day, 10);

let desk: Visitor;
beforeAll(async () => {
  desk = await signInAsAdmin();
});

const picture = (colour: string) =>
  sharp({
    create: { width: 1600, height: 2400, channels: 3, background: colour },
  })
    .png()
    .toBuffer();

const formWith = (fields: Record<string, string>, cover?: Blob) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  if (cover) form.set('cover', cover, 'cover.png');
  return form;
};

describe('adding books', () => {
  it('needs only a title, an owner and a city', async () => {
    const book = await addBook(desk, {
      title: 'Raja Gidh',
      ownerName: 'Ayesha Siddiqui',
      city: 'gujrat',
    });
    expect(book).toMatchObject({
      title: 'Raja Gidh',
      author: null,
      coverUrl: null,
      borrowDays: 30,
      status: 'available',
      hidden: false,
      city: { name: 'Gujrat' },
      waiting: 0,
      loan: null,
      addedByName: 'Zainab Admin',
    });

    const { status, body } = await desk.post<Problem>(
      '/api/manage/books',
      formWith({ title: '  ' }),
    );
    expect(status).toBe(400);
    expect(Object.keys(body.fields ?? {}).sort()).toEqual([
      'city',
      'ownerName',
      'title',
    ]);
  });

  it('refuses a borrowing time outside a year', async () => {
    const { status, body } = await desk.post<Problem>(
      '/api/manage/books',
      formWith({ title: 'x', ownerName: 'y', city: 'Gujrat', borrowDays: '0' }),
    );
    expect(status).toBe(400);
    expect(body.fields).toHaveProperty('borrowDays');
  });

  it('is news for the admin, unless they did it themselves', async () => {
    const hina = await signInAsLibrarian('Hina Adds');
    await addBook(desk, {
      title: 'By The Admin',
      ownerName: 'Sara Owner',
      city: 'Gujrat',
    });
    const book = await addBook(hina, {
      title: 'Aab-e-Hayat',
      author: 'Umera Ahmed',
      ownerName: 'Sara Owner',
      ownerContact: '0321 7654321',
      city: 'Gujrat',
      borrowDays: '21',
    });
    const letter = await email(ADMIN_EMAIL, 'Hina Adds added Aab-e-Hayat');
    for (const fact of [
      'Title: Aab-e-Hayat',
      'Author: Umera Ahmed',
      'Owner: Sara Owner',
      'Contact: 0321 7654321',
      'City: Gujrat',
      'Borrowing time: 21 days',
      `Added by: Hina Adds, ${hina.email}`,
    ]) {
      expect(letter.text).toContain(fact);
    }
    expect(linkIn(letter)).toBe(`/manage/books/${book.id}`);

    const subjects = async (address: string) =>
      (await emails(address)).map(({ subject }) => subject).join();
    expect(await subjects(ADMIN_EMAIL)).not.toContain('By The Admin');
    expect(await subjects(hina.email)).not.toContain('Aab-e-Hayat');
  });
});

describe('covers', () => {
  it('are shrunk, kept in object storage, served, replaced and removed', async () => {
    const fields = {
      title: 'Umrao Jaan Ada',
      author: 'Mirza Hadi Ruswa',
      ownerName: 'Hamza',
      ownerContact: '0300 1234567',
      city: 'Gujrat',
      borrowDays: '45',
    };
    const added = await desk.post<ManagedBook>(
      '/api/manage/books',
      formWith(fields, new Blob([await picture('#7a3b3b')])),
    );
    expect(added.status).toBe(201);
    const { id, coverUrl } = added.body;
    expect(coverUrl).toMatch(/^\/api\/covers\/[0-9a-f-]{36}\.webp$/);

    // Anyone can load it: it is in an <img> tag, signed in or not.
    const served = await new Visitor().send(coverUrl!);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/webp');
    expect(served.headers.get('cache-control')).toContain('immutable');
    const stored = sharp(Buffer.from(await served.arrayBuffer()));
    expect(await stored.metadata()).toMatchObject({
      format: 'webp',
      width: 640,
      height: 960,
    });

    // The bucket itself is private.
    const { AWS_ENDPOINT_URL_S3 } = inject('env');
    const direct = await fetch(
      `${AWS_ENDPOINT_URL_S3}/books/${coverUrl!.replace('/api/', '')}`,
    );
    expect(direct.status).toBeGreaterThanOrEqual(400);

    // Editing without touching the cover keeps it.
    const kept = await desk.put<ManagedBook>(
      `/api/manage/books/${id}`,
      formWith({ ...fields, title: 'Umrao Jaan' }),
    );
    expect(kept.body).toMatchObject({ title: 'Umrao Jaan', coverUrl });

    const replaced = await desk.put<ManagedBook>(
      `/api/manage/books/${id}`,
      formWith(fields, new Blob([await picture('#4c5d6e')])),
    );
    expect(replaced.body.coverUrl).not.toBe(coverUrl);
    expect((await desk.send(coverUrl!)).status).toBe(404);
    expect((await desk.send(replaced.body.coverUrl!)).status).toBe(200);

    const removed = await desk.put<ManagedBook>(
      `/api/manage/books/${id}`,
      formWith({ ...fields, removeCover: 'true' }),
    );
    expect(removed.body.coverUrl).toBeNull();
  });

  it('must be pictures, and can only come from known sites', async () => {
    const fields = { title: 'x', ownerName: 'y', city: 'Gujrat' };
    const notAPicture = await desk.post<Problem>(
      '/api/manage/books',
      formWith(fields, new Blob(['<svg onload="alert(1)"/>'])),
    );
    expect(notAPicture.status).toBe(400);
    expect(notAPicture.body.message).toMatch(/could not read that picture/i);

    for (const coverUrl of [
      'http://169.254.169.254/latest/meta-data',
      'https://localhost:4000/api/me',
      'https://example.com/cover.jpg',
    ]) {
      const { status } = await desk.post(
        '/api/manage/books',
        formWith({ ...fields, coverUrl }),
      );
      expect(status, coverUrl).toBe(400);
    }
    expect((await desk.send('/api/covers/..%2F..%2Fsecret')).status).toBe(400);
  });

  it('are suggested from the title, and a suggestion can be used', async () => {
    const { status, body } = await desk.get<CoverSuggestion[]>(
      '/api/manage/cover-suggestions?title=Pride%20and%20Prejudice&author=Jane%20Austen',
    );
    expect(status).toBe(200);
    expect(body.length).toBeGreaterThan(0);
    expect(body[0]!.title).toMatch(/pride and prejudice/i);
    expect(new Set(body.map(({ source }) => source)).size).toBeGreaterThan(0);

    const book = await addBook(desk, {
      title: 'Pride and Prejudice',
      ownerName: 'Hamza',
      city: 'Gujrat',
      coverUrl: body[0]!.imageUrl,
    });
    const cover = await desk.send(book.coverUrl!);
    expect(cover.status).toBe(200);
    expect(cover.headers.get('content-type')).toBe('image/webp');
  });
});

describe('the catalogue', () => {
  it('shows a reader the books in their own city, and no others', async () => {
    const [near, far] = await Promise.all([
      addBook(desk, {
        title: 'The 100% Guide to Tea',
        author: 'M. Butt',
        ownerName: 'Ali',
        ownerContact: 'ali@example.com',
        city: 'Hyderabad',
      }),
      addBook(desk, {
        title: 'Tea in the Mountains',
        ownerName: 'Zoya',
        city: 'Skardu',
      }),
    ]);
    const reader = await joinAsReader('Hassan Ali', 'Hyderabad');
    const titles = async (query = '') =>
      (
        await reader.get<Page<CatalogueBook>>(`/api/books${query}`)
      ).body.items.map(({ title }) => title);

    expect(await titles()).toEqual([near.title]);
    expect(await titles('?q=butt')).toEqual([near.title]);
    expect(await titles('?q=mountains')).toEqual([]);
    // A percent sign is a character here, not a wildcard.
    expect(await titles('?q=100%25')).toEqual([near.title]);
    expect(await titles('?q=1%25e')).toEqual([]);
    expect(await titles('?status=lent')).toEqual([]);

    expect((await reader.get(`/api/books/${far.id}`)).status).toBe(404);
    const seen = await reader.get<CatalogueBook>(`/api/books/${near.id}`);
    expect(seen.body.ownerName).toBe('Ali');
    // How to reach the owner is not shown until the book is lent.
    expect(JSON.stringify(seen.body)).not.toContain('ali@example.com');

    await reader.put('/api/me/city', { city: 'skardu' });
    expect(await titles()).toEqual([far.title]);

    const cities = await reader.get<CityWithBooks[]>('/api/cities');
    expect(cities.body).toContainEqual({ ...far.city, bookCount: 1 });
  });

  it('drops a book that has been removed', async () => {
    const book = await addBook(desk, {
      title: 'Gone Soon',
      ownerName: 'Ali',
      city: 'Turbat',
    });
    const reader = await joinAsReader('Mehwish', 'Turbat');
    expect((await desk.delete(`/api/manage/books/${book.id}`)).status).toBe(
      204,
    );
    expect((await reader.get(`/api/books/${book.id}`)).status).toBe(404);
    expect((await desk.get(`/api/manage/books/${book.id}`)).status).toBe(404);
    const cities = await reader.get<CityWithBooks[]>('/api/cities');
    expect(cities.body.map(({ name }) => name)).not.toContain('Turbat');
  });
});

// Each test has books, readers and a city of its own.
describe.concurrent('a book that is hidden', () => {
  const hide = (id: number, hidden = true) =>
    desk.put<ManagedBook>(`/api/manage/books/${id}/hidden`, { hidden });

  const titlesFor = async (reader: Visitor) =>
    (await reader.get<Page<CatalogueBook>>('/api/books')).body.items.map(
      ({ title }) => title,
    );

  const atDesk = async (query: string) =>
    (
      await desk.get<Page<ManagedBook>>(`/api/manage/books?${query}`)
    ).body.items.map(({ title }) => title);

  it('is off the shelves until it is shown again', async () => {
    const shelve = (title: string) =>
      addBook(desk, { title, ownerName: 'Ali', city: 'Kasur' });
    const [reader, secret] = await Promise.all([
      joinAsReader('Saira Shelves', 'Kasur'),
      shelve('Kept Back'),
      shelve('In Plain Sight'),
    ]);
    const page = `/api/books/${secret.id}`;
    const hidden = await hide(secret.id);
    expect(hidden).toMatchObject({ status: 200, body: { hidden: true } });

    expect(await titlesFor(reader)).toEqual(['In Plain Sight']);
    expect((await reader.get(page)).status).toBe(404);
    expect((await reader.post(`${page}/requests`)).status).toBe(404);
    const { body: cities } = await reader.get<CityWithBooks[]>('/api/cities');
    expect(cities).toContainEqual({ ...secret.city, bookCount: 1 });
    // Readers cannot do it, or undo it.
    const change = { hidden: false };
    const theirs = await reader.put(
      `/api/manage${page.slice(4)}/hidden`,
      change,
    );
    expect(theirs.status).toBe(403);

    const inKasur = `city=${secret.city.id}`;
    expect(await atDesk(inKasur)).toEqual(['In Plain Sight', 'Kept Back']);
    expect(await atDesk(`${inKasur}&status=hidden`)).toEqual(['Kept Back']);
    expect(await atDesk(`${inKasur}&status=available`)).toEqual([
      'In Plain Sight',
    ]);

    await hide(secret.id, false);
    expect(await titlesFor(reader)).toEqual(['In Plain Sight', 'Kept Back']);
    expect((await reader.get(page)).status).toBe(200);
  });

  it('stays with whoever has it, and can be answered for', async () => {
    const [asker, book] = await Promise.all([
      joinAsReader('Asked Before', 'Okara'),
      addBook(desk, { title: 'Asked For', ownerName: 'Ali', city: 'Okara' }),
    ]);
    const page = `/api/books/${book.id}`;
    const { body: request } = await asker.post<MyRequest>(`${page}/requests`);
    await hide(book.id);
    expect((await asker.get<BookPage>(page)).body).toMatchObject({
      myRequest: { id: request.id, status: 'pending' },
    });
    const accepted = await desk.post(
      `/api/manage/requests/${request.id}/accept`,
      { dueOn },
    );
    expect(accepted.status).toBe(200);
    const { body: mine } = await asker.get<MyRequest[]>('/api/requests');
    expect(mine).toMatchObject([{ status: 'lent', book: { listed: false } }]);
    expect((await asker.get(page)).status).toBe(200);
  });

  it('is only news to readers waiting for it once it is shown', async () => {
    const [holder, waiting] = await Promise.all([
      joinAsReader('Has It Now', 'Bannu'),
      joinAsReader('Would Like It', 'Bannu'),
    ]);
    const { id, book } = await lendNewBook(desk, holder, {
      title: 'Back In Secret',
      city: 'Bannu',
      dueOn,
    });
    const watch = () => waiting.call('PUT', `/api/books/${book.id}/watch`);
    expect((await watch()).status).toBe(204);
    await hide(book.id);
    expect((await watch()).status).toBe(404);
    await desk.post(`/api/manage/requests/${id}/return`);
    const { body: none } = await waiting.get<WatchedBook[]>('/api/watches');
    expect(none).toEqual([]);

    await hide(book.id, false);
    const letter = await email(waiting.email, 'Back In Secret is back');
    expect(linkIn(letter)).toBe(`/books/${book.id}`);
    const { body: back } = await waiting.get<WatchedBook[]>('/api/watches');
    expect(back).toMatchObject([
      { book: { id: book.id }, toldAt: expect.any(String) },
    ]);
    // Once is enough.
    await hide(book.id, false);
    const told = (await emails(waiting.email)).filter(({ subject }) =>
      subject.startsWith('Back In Secret'),
    );
    expect(told).toHaveLength(1);
  });
});

describe('a book’s own page', () => {
  it('says when it was out before, and not with whom', async () => {
    const [borrower, reader] = await Promise.all([
      joinAsReader('Nimra Before', 'Hangu'),
      joinAsReader('Looks Later', 'Hangu'),
    ]);
    const { id, book } = await lendNewBook(desk, borrower, {
      title: 'Twice Told',
      city: 'Hangu',
      dueOn,
    });
    const look = async () =>
      (await reader.get<BookPage>(`/api/books/${book.id}`)).body;
    const out = { lentAt: expect.any(String), returnedAt: null };
    expect(await look()).toMatchObject({ timesLent: 1, outings: [out] });

    await desk.post(`/api/manage/requests/${id}/return`);
    const { body: again } = await borrower.post<MyRequest>(
      `/api/books/${book.id}/requests`,
    );
    // Asking is not borrowing.
    expect(await look()).toMatchObject({ status: 'requested', timesLent: 1 });
    await desk.post(`/api/manage/requests/${again.id}/accept`, { dueOn });
    const after = await look();
    expect(after).toMatchObject({
      timesLent: 2,
      outings: [out, { ...out, returnedAt: expect.any(String) }],
    });
    expect(JSON.stringify(after)).not.toMatch(/nimra/i);
  });
});
