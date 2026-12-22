import { beforeAll, describe, expect, it } from 'vitest';
import type { CityWithBooks, LibrarianInvite, Me } from '../../src/contract.js';
import {
  choosePassword,
  email,
  emails,
  joinAsReader,
  linkIn,
  PASSWORD,
  type Problem,
  signIn,
  signInAsAdmin,
  signUp,
  uniqueEmail,
  Visitor,
} from './support.js';

const isIn = async (visitor: Visitor) =>
  (await visitor.get('/api/me')).status === 200;

describe.concurrent('readers', () => {
  it('sign up with a name, email, password and city, and are in once they confirm the email', async () => {
    const reader = await signUp('Hina  Malik', '  multan ');
    expect(await isIn(reader)).toBe(false);

    const link = linkIn(await email(reader.email, 'Confirm your email'));
    const confirmed = await reader.send(link);
    expect(confirmed.status).toBe(302);
    expect(confirmed.headers.get('location')).toBe('/sign-in?confirmed=1');
    expect(await reader.me()).toMatchObject({
      name: 'Hina Malik',
      role: 'reader',
      city: { name: 'Multan' },
      hasPassword: true,
      hasGoogle: false,
      emailVerified: true,
    });

    // Whoever finds the link later cannot come in with it.
    const later = new Visitor();
    expect((await later.send(link)).status).toBe(302);
    expect(await isIn(later)).toBe(false);
  });

  it('cannot sign in before that, but are sent the link again', async ({
    // Polling needs this test’s own, as the others run at the same time.
    expect,
  }) => {
    const reader = await signUp('Early Bird', 'Multan');
    const letters = async () => (await emails(reader.email)).length;
    await expect.poll(letters, { timeout: 40_000 }).toBe(1);
    expect((await signIn(reader, 'not the password')).status).toBe(401);

    const early = await signIn(reader, PASSWORD, reader);
    expect(early.status).toBe(403);
    expect(early.body.code).toBe('EMAIL_NOT_VERIFIED');
    expect(await isIn(reader)).toBe(false);
    await expect.poll(letters, { timeout: 40_000 }).toBe(2);

    // Nobody can have one sent to an address without knowing its password.
    const spam = await new Visitor().send('/api/auth/send-verification-email', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: reader.email }),
    });
    expect(spam.status).toBe(404);

    const link = linkIn(await email(reader.email, 'Confirm your email'));
    const broken = link.replace(/token=[^&]+/, 'token=made.up.token');
    const refused = await reader.send(broken);
    expect(refused.headers.get('location')).toMatch(
      /^\/sign-in\?confirmed=1&error=INVALID_TOKEN$/,
    );
    expect(await isIn(reader)).toBe(false);
    await reader.send(link);
    expect(await isIn(reader)).toBe(true);
    expect((await signIn(reader)).status).toBe(200);
  });

  it('get their address back from someone who joined with it first', async () => {
    const stranger = await signUp('A Stranger', 'Multan');
    const { email: address } = stranger;
    const mine = 'a password of my own';
    const owner = await signUp('True Owner', 'Multan', {
      email: address,
      password: mine,
    });
    // The stranger has no way in any more, whatever the owner opens.
    expect((await signIn(stranger)).status).toBe(401);

    const letter = await email(address, 'Finish joining Bound and Found');
    expect((await choosePassword(linkIn(letter), mine)).status).toBe(200);
    expect((await signIn(stranger)).status).toBe(401);
    expect((await signIn(owner, mine, owner)).status).toBe(200);
    expect(await owner.me()).toMatchObject({ emailVerified: true });
  });

  it('who join twice are told by email, and by nothing else', async () => {
    const reader = await joinAsReader('Joins Twice', 'Multan');
    const form = {
      name: 'Someone',
      city: 'Multan',
      password: 'something else',
    };
    const [taken, free] = await Promise.all(
      [reader.email, uniqueEmail('not.taken')].map((address) =>
        new Visitor().post<object>('/api/auth/sign-up/email', {
          ...form,
          email: address,
        }),
      ),
    );
    expect(taken!.status).toBe(200);
    expect(Object.keys(taken!.body)).toEqual(Object.keys(free!.body));
    expect(taken!.body).toMatchObject({ token: null });

    const letter = await email(reader.email, 'You already have an account');
    expect(linkIn(letter)).toBe('/sign-in');
    // Their own password still works, and the other one does not.
    expect((await signIn(reader)).status).toBe(200);
    expect((await signIn(reader, 'something else')).status).toBe(401);
  });

  it('cannot sign up without a city, or make themselves staff', async () => {
    const visitor = new Visitor();
    const form = { name: 'Omar Raza', password: PASSWORD, role: 'admin' };
    const missing = await visitor.post<Problem>('/api/auth/sign-up/email', {
      ...form,
      email: uniqueEmail('omar'),
    });
    expect(missing.status).toBe(400);
    expect(missing.body.message).toMatch(/city/i);

    const address = uniqueEmail('omar');
    const sneaky = await visitor.post('/api/auth/sign-up/email', {
      ...form,
      email: address,
      city: 'Multan',
    });
    if (sneaky.status === 200) {
      await visitor.send(linkIn(await email(address, 'Confirm your email')));
      expect((await visitor.me()).role).toBe('reader');
    } else {
      expect(sneaky.status).toBe(400);
    }
  });

  // More of them than the API has database connections.
  it('can all sign up at the same moment', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `Meeting Guest ${i}`);
    const guests = await Promise.all(
      names.map((name, i) => joinAsReader(name, i % 2 ? 'Multan' : 'Vehari')),
    );
    const cities = await Promise.all(
      guests.map(async (guest) => (await guest.me()).city?.name),
    );
    expect(cities.filter((city) => city === 'Vehari')).toHaveLength(6);
    expect(cities.filter((city) => city === 'Multan')).toHaveLength(6);
  });

  it('move city, and one city has one name however it is typed', async () => {
    const reader = await joinAsReader('Bilal Khan', 'Quetta');
    const before = (await reader.me()).city;
    const { body: moved } = await reader.put<Me>('/api/me/city', {
      city: 'Sialkot',
    });
    expect(moved.city?.name).toBe('Sialkot');
    const { body: back } = await reader.put<Me>('/api/me/city', {
      city: 'QUETTA ',
    });
    expect(back.city).toEqual(before);
    const { status } = await reader.put('/api/me/city', { city: '  ' });
    expect(status).toBe(400);
  });

  it('get a new password by email, and the link works once', async () => {
    const reader = await joinAsReader('Sana Iqbal', 'Multan');
    await reader.post('/api/auth/request-password-reset', {
      email: reader.email,
    });
    const link = linkIn(await email(reader.email, 'Set a new password'));
    expect(link).toMatch(/^\/set-password\?token=/);
    const change = () => choosePassword(link, 'another good password');
    expect((await change()).status).toBe(200);
    expect((await change()).status).toBe(400);
    // Whoever was signed in with the old password is signed out.
    expect(await isIn(reader)).toBe(false);
    expect((await signIn(reader)).status).toBe(401);
    expect((await signIn(reader, 'another good password')).status).toBe(200);
  });

  it('sign out', async () => {
    const reader = await joinAsReader('Usman Tariq', 'Multan');
    await reader.post('/api/auth/sign-out');
    expect(await isIn(reader)).toBe(false);
  });
});

describe.concurrent('who may do what', () => {
  it('keeps signed-out visitors out, but lets them see the cities', async () => {
    const visitor = new Visitor();
    for (const path of ['/api/me', '/api/books', '/api/manage/books']) {
      expect((await visitor.get(path)).status, path).toBe(401);
    }
    const cities = await visitor.get<CityWithBooks[]>('/api/cities');
    expect(cities.status).toBe(200);
    expect(Array.isArray(cities.body)).toBe(true);
  });

  it('keeps readers away from the desk', async () => {
    const reader = await joinAsReader('Farah Aziz', 'Multan');
    for (const path of [
      '/api/manage/books',
      '/api/manage/requests',
      '/api/manage/alerts',
      '/api/manage/loans',
      '/api/manage/readers',
      '/api/manage/users',
      '/api/manage/librarians',
      '/api/manage/sso',
      '/api/manage/cover-suggestions?title=Dune',
    ]) {
      expect((await reader.get(path)).status, path).toBe(403);
    }
    expect(
      (await reader.post('/api/manage/requests/1/accept', {})).status,
    ).toBe(403);
  });

  it('refuses changes sent from another site', async () => {
    const reader = await joinAsReader('Adeel Shah', 'Multan');
    const forged = await reader.send('/api/me/city', {
      method: 'PUT',
      headers: {
        origin: 'https://evil.example',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ city: 'Karachi' }),
    });
    expect(forged.status).toBe(403);
    expect((await reader.me()).city?.name).toBe('Multan');
  });
});

describe.concurrent('librarians', () => {
  let admin: Visitor;
  beforeAll(async () => {
    admin = await signInAsAdmin();
  });

  const invite = (name: string, address: string) =>
    admin.post<LibrarianInvite & Problem>('/api/manage/librarians', {
      name,
      email: address,
    });

  it('are invited by the admin and set a password on their first visit', async () => {
    const address = uniqueEmail('nadia');
    const { status, body } = await invite('Nadia Librarian', address);
    expect(status).toBe(201);
    expect(body).toMatchObject({
      emailed: true,
      librarian: { role: 'librarian', status: 'invited' },
    });

    const link = linkIn(await email(address, 'You are now a librarian'));
    expect(new URL(body.inviteUrl!).pathname).toBe('/set-password');
    expect(body.inviteUrl).toContain(link);

    const nadia = new Visitor();
    await choosePassword(link);
    await signIn({ email: address }, PASSWORD, nadia);
    expect((await nadia.me()).role).toBe('librarian');
    expect((await nadia.get('/api/manage/requests')).status).toBe(200);
    // Only the admin adds librarians, and looks after everyone's account.
    expect((await nadia.get('/api/manage/librarians')).status).toBe(403);
    expect((await nadia.get('/api/manage/users')).status).toBe(403);

    // Taking the desk away works at once, without signing her out.
    const { id } = body.librarian;
    expect((await admin.delete(`/api/manage/librarians/${id}`)).status).toBe(
      204,
    );
    expect((await nadia.get('/api/manage/requests')).status).toBe(403);
    expect((await nadia.me()).role).toBe('reader');
  });

  it('get a fresh link when an invitation is sent again', async () => {
    const address = uniqueEmail('kamran');
    const { body: first } = await invite('Kamran', address);
    const { body: second } = await admin.post<LibrarianInvite>(
      `/api/manage/librarians/${first.librarian.id}/resend`,
    );
    expect((await choosePassword(first.inviteUrl!)).status).toBe(400);
    expect((await choosePassword(second.inviteUrl!)).status).toBe(200);
  });

  it('can be readers who are given the desk', async () => {
    const reader = await joinAsReader('Rabia Noor', 'Multan');
    const { body } = await invite('Rabia Noor', reader.email);
    expect(body).toMatchObject({ inviteUrl: null, emailed: true });
    expect((await reader.me()).role).toBe('librarian');
    const again = await invite('Rabia Noor', reader.email);
    expect(again.status).toBe(409);
  });

  it('come in by their own link only, if someone joined with their address', async () => {
    const stranger = await signUp('Not Kiran', 'Multan');
    const confirm = linkIn(await email(stranger.email, 'Confirm your email'));
    const { body } = await invite('Kiran Invited', stranger.email);
    expect(body.librarian).toMatchObject({
      role: 'librarian',
      status: 'invited',
    });
    const link = linkIn(await email(stranger.email, 'You are now a librarian'));
    expect(body.inviteUrl).toContain(link);

    // Even if the owner of the address opens the stranger's email first.
    const kiran = new Visitor();
    await kiran.send(confirm);
    expect((await signIn(stranger)).status).toBe(401);
    const own = 'a password of my own';
    expect((await choosePassword(link, own)).status).toBe(200);
    expect((await signIn(stranger)).status).toBe(401);
    expect((await signIn(stranger, own, kiran)).status).toBe(200);
    expect((await kiran.get('/api/manage/requests')).status).toBe(200);
  });

  it('cannot include a bad email, and the admin cannot be removed', async () => {
    const bad = await invite('Someone', 'not-an-email');
    expect(bad.status).toBe(400);
    expect(bad.body.fields).toHaveProperty('email');
    const { id } = await admin.me();
    expect((await admin.delete(`/api/manage/librarians/${id}`)).status).toBe(
      409,
    );
  });
});
