import sharp from 'sharp';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import type {
  CatalogueBook,
  CityWithBooks,
  CoverSuggestion,
  ManagedBook,
  Page,
} from '../../src/contract.js';
import { addBook, joinAsReader, signInAsAdmin, Visitor } from './support.js';

type Problem = { message: string; fields?: Record<string, string> };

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
      city: { name: 'Gujrat' },
      waiting: 0,
      loan: null,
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
      (await reader.get<Page<CatalogueBook>>(`/api/books${query}`)).body.items.map(
        ({ title }) => title,
      );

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
