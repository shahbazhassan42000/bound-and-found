import { describe, expect, it } from 'vitest';
import type { FilledIn, MyProfile, SignInOptions } from '../../src/contract.js';
import type { GooglePerson } from '../../src/google/google-person.js';
import type { GoogleAccount } from './google-stand-in.js';
import {
  choosePassword,
  email,
  emails,
  joinAsReader,
  linkIn,
  type Problem,
  signIn,
  signUp,
  throughGoogle,
  uniqueEmail,
  Visitor,
} from './support.js';

/** What someone might keep in their Google account. */
const PERSON: GooglePerson = {
  photos: [{ url: 'https://lh3.googleusercontent.com/a/face=s100' }],
  birthdays: [{ date: { year: 1994, month: 7, day: 9 } }],
  genders: [{ value: 'female' }],
  phoneNumbers: [{ value: '0300 1234567', canonicalForm: '+923001234567' }],
  addresses: [{ formattedValue: '12 Mall Road\nLahore' }],
  organizations: [{ title: 'Teacher', name: 'City School', current: true }],
  biographies: [{ value: 'Reads on trains', contentType: 'TEXT_PLAIN' }],
};

const FILLED_IN = {
  photoUrl: expect.stringMatching(/^\/api\/photos\/[0-9a-f-]{36}\.webp$/),
  birthDate: '1994-07-09',
  gender: 'woman',
  phone: '+923001234567',
  address: '12 Mall Road, Lahore',
  occupation: 'Teacher, City School',
  bio: 'Reads on trains',
};

const EVERYTHING = Object.fromEntries(
  Object.keys(FILLED_IN).map((field) => [field, null]),
);

const googleAccount = (
  name: string,
  more: Partial<GoogleAccount> = {},
): GoogleAccount => {
  const address = uniqueEmail(name);
  return { sub: `google-${address}`, email: address, name, ...more };
};

const comeIn = async (account: GoogleAccount) => {
  const browser = new Visitor();
  const way = await throughGoogle(browser, account, '/api/auth/sign-in/social');
  return Object.assign(browser, way);
};

const connect = (browser: Visitor, account: GoogleAccount) =>
  throughGoogle(browser, account, '/api/auth/link-social');

const profileOf = async (who: Visitor) =>
  (await who.get<MyProfile>('/api/me/profile')).body;

const fillIn = (who: Visitor) =>
  who.post<FilledIn & Problem>('/api/me/google/details');

// Each test has a Google account of its own.
describe.concurrent('signing in with Google', () => {
  it('makes an account, with what Google knows about them', async () => {
    const account = googleAccount('Areeba Google', { person: PERSON });
    const areeba = await comeIn(account);
    // Nothing that Google would have to look into the club for.
    expect(areeba.scopes.sort()).toEqual(['email', 'openid', 'profile']);
    expect(areeba.page).toBe('/profile');
    expect(await areeba.me()).toMatchObject({
      name: 'Areeba Google',
      email: account.email,
      emailVerified: true,
      role: 'reader',
      city: null,
      hasPassword: false,
      hasGoogle: true,
    });
    const profile = await profileOf(areeba);
    expect(profile).toMatchObject(FILLED_IN);
    expect((await areeba.send(profile.photoUrl!)).status).toBe(200);
    // Google has seen that the address is theirs, so there is nothing to open.
    expect(await emails(account.email)).toEqual([]);
  });

  it('adds the photo that comes with it when Google keeps the rest back', async () => {
    const maha = await comeIn(googleAccount('Maha Photo'));
    expect(await profileOf(maha)).toMatchObject({
      ...EVERYTHING,
      photoUrl: FILLED_IN.photoUrl,
    });
  });

  it('finds the same account the next time, and leaves it as they left it', async () => {
    const account = googleAccount('Again Google', { person: PERSON });
    const first = await comeIn(account);
    const { id } = await first.me();
    const form = new FormData();
    form.set('name', 'My Own Name');
    form.set('bio', 'In my own words');
    form.set('removePhoto', 'true');
    await first.put('/api/me/profile', form);

    const second = await comeIn(account);
    expect(await second.me()).toMatchObject({ id, name: 'My Own Name' });
    expect(await profileOf(second)).toMatchObject({
      ...EVERYTHING,
      bio: 'In my own words',
    });
  });

  it('needs an address that Google knows to be theirs', async () => {
    const account = googleAccount('Unseen Address', { verified: false });
    const browser = await comeIn(account);
    expect(browser.page).toBe('/sign-in');
    expect(browser.error).toBe('email_not_verified');
    expect((await browser.get('/api/me')).status).toBe(401);
  });

  it('gives them the account that a stranger began with their address', async () => {
    const stranger = await signUp('Early Stranger', 'Quetta');
    await email(stranger.email, 'Confirm your email');
    const owner = await comeIn(
      googleAccount('Rightful Owner', { email: stranger.email }),
    );
    expect(owner.page).toBe('/profile');
    expect(await owner.me()).toMatchObject({
      email: stranger.email,
      hasPassword: false,
      hasGoogle: true,
    });
    expect((await signIn(stranger)).status).toBe(401);
  });

  it('opens the account they already have, and its password still works', async () => {
    const reader = await joinAsReader('Both Ways', 'Quetta');
    const { id } = await reader.me();
    const browser = await comeIn(
      googleAccount('Both Ways', { email: reader.email }),
    );
    expect(await browser.me()).toMatchObject({
      id,
      hasPassword: true,
      hasGoogle: true,
    });
    expect((await signIn(reader)).status).toBe(200);
  });
});

describe.concurrent('connecting a Google account', () => {
  it('fills in what is blank, and nothing else', async () => {
    const reader = await joinAsReader('Noor Connects', 'Quetta');
    const form = new FormData();
    form.set('name', 'Noor Connects');
    form.set('bio', 'I wrote this myself');
    await reader.put('/api/me/profile', form);
    expect((await fillIn(reader)).status).toBe(409);

    const { body: options } = await reader.get<SignInOptions>(
      '/api/sign-in-options',
    );
    expect(options.google).toBe(true);
    // It need not be the address they joined with.
    const account = googleAccount('Noor Elsewhere', { person: PERSON });
    const { scopes, page } = await throughGoogle(
      reader,
      account,
      '/api/auth/link-social',
      options.googleDetails,
    );
    expect(scopes).toEqual(expect.arrayContaining(options.googleDetails));
    expect(page).toBe('/profile');

    const { status, body } = await fillIn(reader);
    expect(status).toBe(200);
    expect(body.added.sort()).toEqual([
      'address',
      'birthDate',
      'gender',
      'occupation',
      'phone',
      'photo',
    ]);
    expect(await profileOf(reader)).toMatchObject({
      ...FILLED_IN,
      name: 'Noor Connects',
      email: reader.email,
      bio: 'I wrote this myself',
    });
    expect((await fillIn(reader)).body).toEqual({ added: [] });

    // From now on it is a way in.
    const { id } = await reader.me();
    expect(await (await comeIn(account)).me()).toMatchObject({ id });
  });

  it('says so when Google does not share the rest', async () => {
    const reader = await joinAsReader('Kept Private', 'Quetta');
    await connect(reader, googleAccount('Kept Private'));
    expect((await fillIn(reader)).body).toEqual({ added: ['photo'] });
    const { status, body } = await fillIn(reader);
    expect(status).toBe(502);
    expect(body.message).toContain('fill them in yourself');
  });

  it('is for one member only', async () => {
    const account = googleAccount('Shared Google');
    const [first, second] = await Promise.all([
      joinAsReader('First Of Two', 'Quetta'),
      joinAsReader('Second Of Two', 'Quetta'),
    ]);
    await connect(first, account);
    const { error } = await connect(second, account);
    expect(error).toBe('account_already_linked_to_different_user');
    expect((await second.me()).hasGoogle).toBe(false);
  });

  it('can be undone, as long as there is another way in', async () => {
    const account = googleAccount('Only Google');
    const member = await comeIn(account);
    const undo = () => member.delete<Problem>('/api/me/google');
    const stuck = await undo();
    expect(stuck.status).toBe(409);
    expect(stuck.body.message).toContain('Set a password first');

    await member.post('/api/auth/request-password-reset', {
      email: account.email,
    });
    const letter = await email(account.email, 'Set a new password');
    await choosePassword(linkIn(letter));
    await signIn(account, undefined, member);
    expect((await undo()).status).toBe(204);
    expect(await member.me()).toMatchObject({
      hasPassword: true,
      hasGoogle: false,
    });
    expect((await signIn(account)).status).toBe(200);
  });
});
