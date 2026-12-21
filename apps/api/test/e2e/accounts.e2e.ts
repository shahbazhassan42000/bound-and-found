import { beforeAll, describe, expect, it } from 'vitest';
import type { CityWithBooks, LibrarianInvite, Me } from '../../src/contract.js';
import {
  email,
  joinAsReader,
  linkIn,
  PASSWORD,
  signInAsAdmin,
  uniqueEmail,
  Visitor,
} from './support.js';

type Problem = { message: string; fields?: Record<string, string> };

describe('readers', () => {
  it('sign up with a name, email, password and city', async () => {
    const reader = await joinAsReader('Hina  Malik', '  multan ');
    const me = await reader.me();
    expect(me).toMatchObject({
      name: 'Hina Malik',
      role: 'reader',
      city: { name: 'Multan' },
      hasPassword: true,
      emailVerified: false,
    });

    const confirm = linkIn(await email(reader.email, 'Confirm your email'));
    const confirmed = await reader.send(confirm);
    expect(confirmed.status).toBe(302);
    expect((await reader.me()).emailVerified).toBe(true);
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

    const sneaky = await visitor.post('/api/auth/sign-up/email', {
      ...form,
      email: uniqueEmail('omar'),
      city: 'Multan',
    });
    if (sneaky.status === 200) {
      expect((await visitor.me()).role).toBe('reader');
    } else {
      expect(sneaky.status).toBe(400);
    }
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
    const token = new URLSearchParams(link.split('?')[1]).get('token');

    const fresh = new Visitor();
    const change = () =>
      fresh.post('/api/auth/reset-password', {
        newPassword: 'another good password',
        token,
      });
    expect((await change()).status).toBe(200);
    expect((await change()).status).toBe(400);
    // Whoever was signed in with the old password is signed out.
    expect((await reader.get('/api/me')).status).toBe(401);
    const signIn = (password: string) =>
      fresh.post('/api/auth/sign-in/email', { email: reader.email, password });
    expect((await signIn(PASSWORD)).status).toBe(401);
    expect((await signIn('another good password')).status).toBe(200);
  });

  it('sign out', async () => {
    const reader = await joinAsReader('Usman Tariq', 'Multan');
    await reader.post('/api/auth/sign-out');
    expect((await reader.get('/api/me')).status).toBe(401);
  });
});

describe('who may do what', () => {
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

describe('librarians', () => {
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
    const token = new URLSearchParams(link.split('?')[1]).get('token');

    const nadia = new Visitor();
    await nadia.post('/api/auth/reset-password', {
      newPassword: PASSWORD,
      token,
    });
    await nadia.post('/api/auth/sign-in/email', {
      email: address,
      password: PASSWORD,
    });
    expect((await nadia.me()).role).toBe('librarian');
    expect((await nadia.get('/api/manage/requests')).status).toBe(200);
    // Only the admin adds librarians.
    expect((await nadia.get('/api/manage/librarians')).status).toBe(403);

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
    const tokenOf = (url: string | null) =>
      new URL(url!).searchParams.get('token');
    const use = (url: string | null) =>
      new Visitor().post('/api/auth/reset-password', {
        newPassword: PASSWORD,
        token: tokenOf(url),
      });
    expect((await use(first.inviteUrl)).status).toBe(400);
    expect((await use(second.inviteUrl)).status).toBe(200);
  });

  it('can be readers who are given the desk', async () => {
    const reader = await joinAsReader('Rabia Noor', 'Multan');
    const { body } = await invite('Rabia Noor', reader.email);
    expect(body).toMatchObject({ inviteUrl: null, emailed: true });
    expect((await reader.me()).role).toBe('librarian');
    const again = await invite('Rabia Noor', reader.email);
    expect(again.status).toBe(409);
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
