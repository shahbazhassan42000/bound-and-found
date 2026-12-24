import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, clubClock } from '../../src/common/dates.js';
import type {
  Librarian,
  ManagedRequest,
  Member,
  MyProfile,
  Page,
} from '../../src/contract.js';
import {
  addBook,
  joinAsReader,
  lendNewBook,
  makeOverdue,
  type Problem,
  signInAsAdmin,
  signInAsLibrarian,
  Visitor,
} from './support.js';

const CITY = 'Mardan';
const today = clubClock(new Date()).day;
const thisYear = Number(today.slice(0, 4));

/** The form as a browser sends it: every field, whether filled in or not. */
function formWith(fields: Record<string, string>, photo?: Blob) {
  const form = new FormData();
  const blank = {
    tag: '',
    bio: '',
    reads: '',
    occupation: '',
    phone: '',
    address: '',
    gender: '',
    birthDate: '',
  };
  for (const [name, value] of Object.entries({ ...blank, ...fields })) {
    form.set(name, value);
  }
  if (photo) form.set('photo', photo, 'photo.jpg');
  return form;
}

const FILLED_IN = {
  name: 'Hina  Malik',
  tag: ' Night reader ',
  bio: 'I read on trains.\r\nBooks come back on time.',
  reads: 'Urdu poetry, crime novels',
  occupation: 'Schoolteacher',
  phone: '+92 300 123-4567',
  address: 'Near the clock tower',
  gender: 'woman',
  birthDate: `${thisYear - 30}-01-01`,
};

/** What librarians may see of it. */
const ON_THE_CARD = {
  name: 'Hina Malik',
  tag: 'Night reader',
  bio: 'I read on trains.\nBooks come back on time.',
  reads: 'Urdu poetry, crime novels',
  occupation: 'Schoolteacher',
  phone: '+92 300 123-4567',
  address: 'Near the clock tower',
};

const save = (who: Visitor, form: FormData) =>
  who.put<MyProfile & Problem>('/api/me/profile', form);

const NO_BOOKS = {
  returned: 0,
  late: 0,
  overdue: 0,
  lateReturns: [],
  good: 0,
  lost: 0,
  remarks: [],
};
const NOBODY_KNOWS = { level: 'new', points: 0 };

// Each test has a reader of its own.
describe.concurrent('a profile', () => {
  let librarian: Awaited<ReturnType<typeof signInAsLibrarian>>;
  beforeAll(async () => {
    librarian = await signInAsLibrarian('Kamran Card');
  });

  it('starts with what was given at sign-up, and can be filled in and cleared', async () => {
    const reader = await joinAsReader('Hina', CITY);
    const { body: before } = await reader.get<MyProfile>('/api/me/profile');
    const nothing = {
      photoUrl: null,
      tag: null,
      bio: null,
      reads: null,
      occupation: null,
      phone: null,
      address: null,
      gender: null,
      birthDate: null,
      age: null,
    };
    expect(before).toEqual({
      id: (await reader.me()).id,
      name: 'Hina',
      email: reader.email,
      role: 'reader',
      cityName: CITY,
      joinedAt: expect.any(String),
      returns: NO_BOOKS,
      trust: NOBODY_KNOWS,
      booksLent: 0,
      ...nothing,
    });

    const saved = await save(reader, formWith(FILLED_IN));
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({
      ...before,
      ...ON_THE_CARD,
      gender: 'woman',
      birthDate: FILLED_IN.birthDate,
      age: 30,
    });
    expect((await reader.get('/api/me/profile')).body).toEqual(saved.body);
    expect((await reader.me()).name).toBe('Hina Malik');

    const cleared = await save(reader, formWith({ name: 'Hina' }));
    expect(cleared.body).toEqual(before);
  });

  it('is there for librarians and the admin as well', async () => {
    const admin = await signInAsAdmin();
    const { body: librarians } = await admin.get<Librarian[]>(
      '/api/manage/librarians',
    );
    const own = librarians.find(({ email }) => email === librarian.email)!;
    await save(
      librarian,
      formWith({ name: 'Kamran Card', tag: 'Keeper of keys', gender: 'man' }),
    );
    const seen = await admin.get<Member>(`/api/manage/members/${own.id}`);
    expect(seen.body).toMatchObject({
      name: 'Kamran Card',
      role: 'librarian',
      tag: 'Keeper of keys',
      returns: NO_BOOKS,
    });
    const { body: after } = await admin.get<Librarian[]>(
      '/api/manage/librarians',
    );
    expect(after.find(({ id }) => id === own.id)?.tag).toBe('Keeper of keys');

    const { body: mine } = await admin.get<MyProfile>('/api/me/profile');
    expect(mine).toMatchObject({ role: 'admin', gender: null });
  });

  it('shows librarians everything but gender and date of birth, and readers nothing', async () => {
    const reader = await joinAsReader('Hina', CITY);
    const { body: own } = await save(reader, formWith(FILLED_IN));
    const path = `/api/manage/members/${own.id}`;

    const { gender, birthDate, age, ...card } = own;
    expect([gender, birthDate, age]).toEqual([
      'woman',
      FILLED_IN.birthDate,
      30,
    ]);
    expect((await librarian.get(path)).body).toEqual(card);

    // Their tag goes with them to the desk.
    const book = await addBook(librarian, {
      title: 'Tagged Along',
      ownerName: 'Sara Owner',
      city: CITY,
    });
    await reader.post(`/api/books/${book.id}/requests`);
    const { body: desk } = await librarian.get<Page<ManagedRequest>>(
      '/api/manage/requests',
    );
    const request = desk.items.find((item) => item.book.id === book.id);
    expect(request?.reader).toEqual({
      id: own.id,
      name: 'Hina Malik',
      email: reader.email,
      tag: 'Night reader',
      cityName: CITY,
      trust: NOBODY_KNOWS,
    });

    const other = await joinAsReader('Nosy', CITY);
    expect((await other.get(path)).status).toBe(403);
    expect((await reader.get(path)).status).toBe(403);
    expect((await new Visitor().get(path)).status).toBe(401);
    expect((await new Visitor().get('/api/me/profile')).status).toBe(401);
    expect((await librarian.get('/api/manage/members/nobody')).status).toBe(
      404,
    );
  });

  it('shows a reader’s late returns, by the day each book came back', async () => {
    const reader = await joinAsReader('Rida Record', CITY);
    const lend = (title: string) =>
      lendNewBook(librarian, reader, {
        title,
        city: CITY,
        dueOn: addDays(today, 5),
      });
    const [onTime, late, heardOfLate, stillOut] = await Promise.all([
      lend('On Time'),
      lend('Came Back Late'),
      lend('Heard Of Late'),
      lend('Still Out'),
    ]);
    await Promise.all([
      makeOverdue(late.id, 3),
      makeOverdue(heardOfLate.id, 6),
      makeOverdue(stillOut.id, 1),
    ]);
    const giveBack = (id: number, returnedOn?: string) =>
      librarian.post<ManagedRequest & Problem>(
        `/api/manage/requests/${id}/return`,
        { returnedOn },
      );

    // It cannot have come back tomorrow, or before it was lent.
    expect((await giveBack(late.id, addDays(today, 1))).status).toBe(400);
    expect((await giveBack(late.id, addDays(today, -14))).status).toBe(400);
    expect((await giveBack(late.id, 'last week')).body.fields).toEqual({
      returnedOn: 'Choose the day it came back',
    });

    expect((await giveBack(onTime.id)).status).toBe(200);
    expect((await giveBack(late.id, addDays(today, -1))).status).toBe(200);
    // The librarian only heard today of a book that was back on its last day.
    const heard = await giveBack(heardOfLate.id, addDays(today, -6));
    expect(heard.status).toBe(200);
    expect(clubClock(new Date(heard.body.returnedAt!)).day).toBe(
      addDays(today, -6),
    );

    const { body: own } = await reader.get<MyProfile>('/api/me/profile');
    expect(own.returns).toEqual({
      returned: 3,
      late: 1,
      overdue: 1,
      lateReturns: [
        {
          requestId: late.id,
          title: 'Came Back Late',
          returnedAt: expect.any(String),
          daysLate: 2,
        },
      ],
      good: 0,
      lost: 0,
      remarks: [],
    });
    // Two on time and one late. The one still out counts once it is back.
    expect(own.trust).toEqual({ level: 'good', points: 1 });
    const card = await librarian.get<Member>(`/api/manage/members/${own.id}`);
    expect(card.body.returns).toEqual(own.returns);
  });

  it('says which field is wrong, and changes nothing', async () => {
    const reader = await joinAsReader('Careful', CITY);
    const { body: before } = await reader.get('/api/me/profile');
    const { status, body } = await save(
      reader,
      formWith({
        name: 'C',
        tag: 'a tag that goes on for far too long to fit',
        bio: 'x'.repeat(501),
        phone: 'call me',
        birthDate: `${thisYear + 1}-06-01`,
      }),
    );
    expect(status).toBe(400);
    expect(body.fields).toEqual({
      name: 'Enter your full name',
      tag: 'Keep this to 30 characters',
      bio: 'Keep this to 500 characters',
      phone: 'Enter a phone number like 0300 1234567',
      birthDate: 'That day has not come yet',
    });
    for (const [field, value] of [
      ['gender', 'Woman'],
      ['birthDate', '1891-02-30'],
      ['birthDate', '1850-01-01'],
    ] as const) {
      const wrong = await save(
        reader,
        formWith({ name: 'Careful', [field]: value }),
      );
      expect(wrong.status, value).toBe(400);
      expect(wrong.body.fields, value).toHaveProperty(field);
    }
    expect((await reader.get('/api/me/profile')).body).toEqual(before);
  });

  it('can have a photo, for signed-in people only, with nothing hidden in it', async () => {
    const reader = await joinAsReader('Photo Genic', CITY);
    const photo = async (colour: string) => {
      const picture = await sharp({
        create: { width: 900, height: 1600, channels: 3, background: colour },
      })
        .withExif({ IFD0: { Copyright: 'taken at home' } })
        .jpeg()
        .toBuffer();
      expect((await sharp(picture).metadata()).exif).toBeDefined();
      return new Blob([picture]);
    };
    const { body: first } = await save(
      reader,
      formWith({ name: 'Photo Genic' }, await photo('#7a3b3b')),
    );
    const url = first.photoUrl!;
    expect(url).toMatch(/^\/api\/photos\/[0-9a-f-]{36}\.webp$/);

    const served = await librarian.send(url);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/webp');
    expect(served.headers.get('cache-control')).toMatch(/^private/);
    const { format, width, height, exif } = await sharp(
      Buffer.from(await served.arrayBuffer()),
    ).metadata();
    expect({ format, width, height, exif }).toEqual({
      format: 'webp',
      width: 400,
      height: 400,
      exif: undefined,
    });
    const signedOut = await new Visitor().send(url);
    expect(signedOut.status).toBe(401);
    expect(signedOut.headers.get('cache-control')).not.toContain('immutable');

    // Saving without a new photo keeps it, and so does one that cannot be read.
    const kept = await save(
      reader,
      formWith({ name: 'Photo Genic', tag: 'Same face' }),
    );
    expect(kept.body.photoUrl).toBe(url);
    const broken = await save(
      reader,
      formWith({ name: 'Photo Genic' }, new Blob(['<svg/>'])),
    );
    expect(broken.status).toBe(400);
    expect((await reader.send(url)).status).toBe(200);

    const { body: second } = await save(
      reader,
      formWith({ name: 'Photo Genic' }, await photo('#4c5d6e')),
    );
    expect(second.photoUrl).not.toBe(url);
    expect((await reader.send(url)).status).toBe(404);
    const { body: bare } = await save(
      reader,
      formWith({ name: 'Photo Genic', removePhoto: 'true' }),
    );
    expect(bare.photoUrl).toBeNull();
    expect((await reader.send(second.photoUrl!)).status).toBe(404);
  });
});
