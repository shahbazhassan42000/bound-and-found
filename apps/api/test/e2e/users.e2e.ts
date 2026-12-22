import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDays, clubClock } from '../../src/common/dates.js';
import type {
  Loan,
  ManagedRequest,
  MyProfile,
  MyRequest,
  Page,
  PasswordLink,
  PastRequest,
  UserAccount,
} from '../../src/contract.js';
import {
  addBook,
  choosePassword,
  email,
  joinAsReader,
  lendNewBook,
  linkIn,
  PASSWORD,
  type Problem,
  signIn,
  signInAsAdmin,
  signInAsLibrarian,
  signUp,
  throughGoogle,
  uniqueEmail,
  Visitor,
} from './support.js';

const CITY = 'Jhelum';
const today = clubClock(new Date()).day;
const dueOn = addDays(today, 10);

let admin: Visitor;
let nadia: Visitor & { email: string };
beforeAll(async () => {
  [admin, nadia] = await Promise.all([
    signInAsAdmin(),
    signInAsLibrarian('Nadia Users'),
  ]);
});

const find = async (q: string, show?: string) => {
  const query = new URLSearchParams({ q, ...(show && { show }) });
  const { body } = await admin.get<Page<UserAccount>>(
    `/api/manage/users?${query}`,
  );
  return body.items;
};

const change = (id: string, what: 'hold' | 'release' | 'password-link') =>
  admin.post<UserAccount & PasswordLink & Problem>(
    `/api/manage/users/${id}/${what}`,
  );

const remove = (id: string) => admin.delete<Problem>(`/api/manage/users/${id}`);

const askFor = async (reader: Visitor, bookId: number, note?: string) =>
  (await reader.post<MyRequest>(`/api/books/${bookId}/requests`, { note }))
    .body;

const shelve = (title: string) =>
  addBook(nadia, { title, ownerName: 'Sara Owner', city: CITY });

const lend = (reader: Visitor, title: string) =>
  lendNewBook(nadia, reader, { title, city: CITY, dueOn });

const atDesk = async (view: 'pending' | 'loans') =>
  (await nadia.get<Page<ManagedRequest>>(`/api/manage/requests?view=${view}`))
    .body.items;

// Each test has people and books of its own.
describe.concurrent('an admin', () => {
  it('sees everyone who has an account, and how far they got', async () => {
    const [reader, unconfirmed] = await Promise.all([
      joinAsReader('Rabia Listed', CITY),
      signUp('Umar Unopened', CITY),
    ]);
    const { id } = await reader.me();
    expect(await find(reader.email)).toEqual([
      {
        id,
        name: 'Rabia Listed',
        email: reader.email,
        role: 'reader',
        photoUrl: null,
        tag: null,
        cityName: CITY,
        joinedAt: expect.any(String),
        status: 'active',
        booksOut: 0,
      },
    ]);
    expect(await find('rabia listed', 'readers')).toHaveLength(1);
    expect(await find('rabia listed', 'librarians')).toEqual([]);
    expect(await find(nadia.email, 'librarians')).toMatchObject([
      { role: 'librarian', status: 'active' },
    ]);
    expect(await find(reader.email, 'not_joined')).toEqual([]);
    expect(await find(unconfirmed.email, 'not_joined')).toMatchObject([
      { status: 'unconfirmed' },
    ]);
    expect((await admin.get('/api/manage/users?show=all')).status).toBe(400);
  });

  it('adds a reader, who only has to choose a password', async () => {
    const address = uniqueEmail('sadia.added');
    const add = (form: object) =>
      admin.post<PasswordLink & Problem>('/api/manage/users', form);
    const added = await add({
      name: ' Sadia  Added',
      email: address.toUpperCase(),
      city: 'jhelum',
    });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({
      emailed: true,
      user: {
        name: 'Sadia Added',
        email: address,
        role: 'reader',
        cityName: CITY,
        status: 'invited',
      },
    });
    const taken = 'Someone with that email already has an account';
    const again = await add({ name: 'Sadia', email: address, city: CITY });
    expect(again.status).toBe(409);
    expect(again.body.fields).toEqual({ email: taken });
    const wrong = await add({ name: 'S', email: 'nowhere', city: '' });
    expect(wrong.status).toBe(400);
    expect(Object.keys(wrong.body.fields!).sort()).toEqual([
      'city',
      'email',
      'name',
    ]);

    const link = linkIn(await email(address, 'You have been added to Bound'));
    expect(added.body.url).toBe(new URL(link, admin.site).href);
    await choosePassword(link);
    const sadia = new Visitor();
    await signIn({ email: address }, PASSWORD, sadia);
    expect(await sadia.me()).toMatchObject({
      city: { name: CITY },
      emailVerified: true,
    });
    expect(await find(address)).toMatchObject([{ status: 'active' }]);
  });

  it('sends someone a link to choose a new password', async () => {
    const reader = await joinAsReader('Lost Password', CITY);
    const { id } = await reader.me();
    const sent = await change(id, 'password-link');
    expect(sent).toMatchObject({
      status: 200,
      body: { emailed: true, user: { status: 'active' } },
    });
    const link = linkIn(await email(reader.email, 'Choose a new password'));
    // Until they use it, everything is as it was.
    expect((await reader.get('/api/me')).status).toBe(200);
    expect((await signIn(reader)).status).toBe(200);

    expect((await choosePassword(link, 'brand new password')).status).toBe(200);
    expect((await choosePassword(link, 'once more')).status).toBe(400);
    expect((await reader.get('/api/me')).status).toBe(401);
    expect((await signIn(reader)).status).toBe(401);
    expect((await signIn(reader, 'brand new password')).status).toBe(200);
  });

  it('puts someone on hold, and lets them back in', async () => {
    const [held, next, other, wanted] = await Promise.all([
      joinAsReader('Held Reader', CITY),
      joinAsReader('Next Reader', CITY),
      joinAsReader('Other Reader', CITY),
      shelve('Wanted By Two'),
    ]);
    const [loan, away] = await Promise.all([
      lend(held, 'Held On To'),
      lend(other, 'Away For Now'),
    ]);
    const asked = await askFor(held, wanted.id);
    const behind = await askFor(next, wanted.id);
    await Promise.all([
      held.call('PUT', `/api/books/${away.book.id}/watch`),
      held.post(`/api/requests/${loan.id}/more-time`, {
        dueOn: addDays(dueOn, 7),
      }),
    ]);

    const { id } = await held.me();
    expect(await change(id, 'hold')).toMatchObject({
      status: 200,
      body: { status: 'on_hold', booksOut: 1 },
    });
    // They are out, and there is no way back in.
    expect((await held.get('/api/me')).status).toBe(401);
    expect(await signIn(held)).toMatchObject({
      status: 403,
      body: { code: 'account_halted' },
    });
    const { error } = await throughGoogle(
      new Visitor(),
      { sub: `google-${held.email}`, email: held.email, name: 'Held Reader' },
      '/api/auth/sign-in/social',
    );
    expect(error).toBe('account_halted');
    expect((await change(id, 'password-link')).status).toBe(409);
    expect(await find(held.email, 'on_hold')).toHaveLength(1);
    expect(await find(held.email, 'not_joined')).toEqual([]);

    // The next reader moves up. The book they have is still theirs to return.
    const [waiting, loans] = await Promise.all([
      atDesk('pending'),
      atDesk('loans'),
    ]);
    expect(
      waiting.filter(({ reader }) =>
        [held.name, next.name].includes(reader.name),
      ),
    ).toMatchObject([{ id: behind.id, position: 1, queueLength: 1 }]);
    expect(loans.find((one) => one.id === loan.id)?.moreTime).toBeNull();
    expect(loans.find((one) => one.id === away.id)?.watchers).toBe(0);

    expect((await change(id, 'release')).body.status).toBe('active');
    expect((await signIn(held, PASSWORD, held)).status).toBe(200);
    const { body: theirs } = await held.get<MyRequest[]>('/api/requests');
    expect(theirs).toMatchObject([
      {
        id: asked.id,
        status: 'declined',
        librarianNote: 'Your account was put on hold.',
      },
      { id: loan.id, status: 'lent' },
    ]);
  });

  it('removes someone, and the books they had keep their history', async () => {
    const [leaver, next, wanted] = await Promise.all([
      joinAsReader('Leaving Reader', CITY),
      joinAsReader('Staying Reader', CITY),
      shelve('Left Behind'),
    ]);
    const loan = await lend(leaver, 'Kept Its History');
    await askFor(leaver, wanted.id, 'Something personal');
    const behind = await askFor(next, wanted.id);
    await leaver.post(`/api/requests/${loan.id}/given-back`, {
      returnedOn: today,
    });
    await nadia.post(`/api/manage/requests/${loan.id}/given-back/decline`, {
      note: 'Something personal about Sara',
    });
    const form = new FormData();
    form.set('name', leaver.name);
    const face = sharp({
      create: { width: 9, height: 9, channels: 3, background: '#7a3b3b' },
    });
    form.set('photo', new Blob([await face.png().toBuffer()]), 'me.png');
    const { body: profile } = await leaver.put<MyProfile>(
      '/api/me/profile',
      form,
    );

    const early = await remove(profile.id);
    expect(early.status).toBe(409);
    expect(early.body.message).toContain('still have a book');
    await nadia.post(`/api/manage/requests/${loan.id}/return`);
    expect((await remove(profile.id)).status).toBe(204);

    expect((await leaver.get('/api/me')).status).toBe(401);
    expect((await signIn(leaver)).status).toBe(401);
    expect(await find(leaver.email)).toEqual([]);
    const card = await nadia.get(`/api/manage/members/${profile.id}`);
    expect(card.status).toBe(404);
    expect((await nadia.send(profile.photoUrl!)).status).toBe(404);
    expect((await remove(profile.id)).status).toBe(404);

    const [{ body: history }, { body: past }, waiting] = await Promise.all([
      nadia.get<Page<Loan>>(`/api/manage/loans?book=${loan.book.id}`),
      nadia.get<Page<PastRequest>>('/api/manage/requests?view=history'),
      atDesk('pending'),
    ]);
    expect(history).toMatchObject({
      total: 1,
      items: [{ requestId: loan.id, reader: null, lentByName: 'Nadia Users' }],
    });
    expect(past.items.find(({ id }) => id === loan.id)).toMatchObject({
      status: 'returned',
      reader: null,
      givenBack: null,
    });
    expect(waiting.filter(({ book }) => book.id === wanted.id)).toMatchObject([
      { id: behind.id, position: 1 },
    ]);
    expect(JSON.stringify([history, past, waiting])).not.toMatch(
      /leaving reader|something personal/i,
    );

    // They may join again, as someone new.
    await signUp('Leaving Reader', CITY, { email: leaver.email });
    const [fresh] = await find(leaver.email);
    expect(fresh).toMatchObject({ status: 'unconfirmed' });
    expect(fresh!.id).not.toBe(profile.id);
  });

  it('is the only one who can, and not to another admin', async () => {
    const [{ id }, reader] = await Promise.all([
      admin.me(),
      joinAsReader('Curious Reader', CITY),
    ]);
    for (const who of [nadia, reader]) {
      expect((await who.get('/api/manage/users')).status).toBe(403);
      const hold = await who.post(`/api/manage/users/${id}/hold`);
      expect(hold.status).toBe(403);
      const gone = await who.delete(`/api/manage/users/${id}`);
      expect(gone.status).toBe(403);
    }
    for (const what of ['hold', 'release', 'password-link'] as const) {
      expect((await change(id, what)).status, what).toBe(409);
      expect((await change('nobody', what)).status, what).toBe(404);
    }
    expect((await remove(id)).status).toBe(409);
    expect((await remove('nobody')).status).toBe(404);
  });
});
