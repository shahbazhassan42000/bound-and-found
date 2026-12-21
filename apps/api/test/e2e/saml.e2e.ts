import { beforeAll, describe, expect, inject, it } from 'vitest';
import type { SamlSetup, SignInOptions } from '../../src/contract.js';
import { identityProvider, type Person } from './identity-provider.js';
import { PASSWORD, signInAsAdmin, Visitor } from './support.js';

type Problem = { message: string };

const university = identityProvider(inject('workdir'), 'sso.example.edu');
const amna: Person = {
  email: 'amna.sheikh@example.edu',
  givenName: 'Amna',
  surname: 'Sheikh',
};

let admin: Visitor;
let ourMetadata: string;

beforeAll(async () => {
  admin = await signInAsAdmin();
  const { status, body } = await admin.post<SamlSetup & Problem>(
    '/api/manage/sso',
    {
      id: 'example-university',
      domain: '@example.edu',
      metadata: university.metadata,
    },
  );
  expect(status, body.message).toBe(201);
  expect(body.providers).toHaveLength(1);
  const [provider] = body.providers;
  expect(provider).toMatchObject({
    domain: 'example.edu',
    entryPoint: 'https://sso.example.edu/sso',
    acsUrl: `${body.acsUrlBase}example-university`,
  });
  const metadata = await fetch(provider!.metadataUrl);
  ourMetadata = await metadata.text();
  expect(ourMetadata).toContain(provider!.acsUrl);
  expect(ourMetadata).toContain('WantAssertionsSigned="true"');
});

const askToSignIn = async (email: string) =>
  (
    await new Visitor().post<{ url: string }>('/api/auth/sign-in/sso', {
      email,
      callbackURL: '/books',
      errorCallbackURL: '/sign-in',
    })
  ).body.url;

/**
 * The answer arrives as a form posted from the university's site. Browsers
 * leave our cookies out of that, so this starts with none.
 */
async function deliver(address: string, form: URLSearchParams) {
  const browser = new Visitor();
  const response = await browser.send(address, {
    method: 'POST',
    headers: {
      origin: 'https://sso.example.edu',
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: form.toString(),
  });
  const location = response.headers.get('location') ?? '';
  return { browser, status: response.status, location };
}

describe('signing in with SAML', () => {
  it('is offered once an organisation has been added', async () => {
    const { body } = await new Visitor().get<SignInOptions>(
      '/api/sign-in-options',
    );
    expect(body.sso).toBe(true);
  });

  it('makes a reader account, which still has to choose a city', async () => {
    const url = await askToSignIn(amna.email);
    expect(url).toMatch(/^https:\/\/sso\.example\.edu\/sso\?/);
    const { address, form } = await university.answer(url, ourMetadata, amna);
    const { browser, status, location } = await deliver(address, form);
    expect(status).toBe(302);
    expect(location).toMatch(/\/books$/);
    expect(await browser.me()).toMatchObject({
      name: 'Amna Sheikh',
      email: amna.email,
      role: 'reader',
      city: null,
      hasPassword: false,
    });
    expect((await browser.get('/api/books')).status).toBe(409);
    await browser.put('/api/me/city', { city: 'Lahore' });
    expect((await browser.get('/api/books')).status).toBe(200);

    // The same answer cannot be used by someone who copied it.
    const replay = await deliver(address, form);
    expect(replay.location).toContain('error=');
    expect((await replay.browser.get('/api/me')).status).toBe(401);

    // Coming back finds the same account.
    const again = await university.answer(
      await askToSignIn(amna.email),
      ourMetadata,
      amna,
    );
    const { browser: later } = await deliver(again.address, again.form);
    expect((await later.me()).city?.name).toBe('Lahore');
  });

  it('refuses an answer that was changed, or signed by someone else', async () => {
    const url = await askToSignIn(amna.email);
    const { address, form } = await university.answer(url, ourMetadata, amna);
    const xml = Buffer.from(form.get('SAMLResponse')!, 'base64')
      .toString()
      .replaceAll(amna.email, 'dean@example.edu');
    const tampered = new URLSearchParams({
      SAMLResponse: Buffer.from(xml).toString('base64'),
      RelayState: form.get('RelayState')!,
    });
    const first = await deliver(address, tampered);
    expect((await first.browser.get('/api/me')).status).toBe(401);

    const impostor = identityProvider(inject('workdir'), 'evil.example');
    const forged = await impostor.answer(
      await askToSignIn(amna.email),
      ourMetadata,
      amna,
    );
    const second = await deliver(forged.address, forged.form);
    expect((await second.browser.get('/api/me')).status).toBe(401);
  });

  it('only speaks for people at its own domain', async () => {
    const url = await askToSignIn(amna.email);
    const { address, form } = await university.answer(url, ourMetadata, {
      ...amna,
      email: 'admin@club.example',
    });
    const { browser, location } = await deliver(address, form);
    expect(location).toContain('error=');
    expect((await browser.get('/api/me')).status).toBe(401);
  });

  it('does not take over an account that has a password', async () => {
    const email = 'bilal@example.edu';
    await new Visitor().post('/api/auth/sign-up/email', {
      name: 'Bilal Ahmed',
      email,
      password: PASSWORD,
      city: 'Lahore',
    });
    const { address, form } = await university.answer(
      await askToSignIn(email),
      ourMetadata,
      { email, givenName: 'Bilal', surname: 'Ahmed' },
    );
    const { browser, location } = await deliver(address, form);
    expect(location).toContain('error=account_not_linked');
    expect((await browser.get('/api/me')).status).toBe(401);
  });

  it('explains metadata it cannot use', async () => {
    const add = (metadata: string) =>
      admin.post<Problem>('/api/manage/sso', {
        id: 'broken',
        domain: 'broken.example',
        metadata,
      });
    for (const metadata of ['hello', '<a/>', '<!DOCTYPE x><a/>']) {
      const { status, body } = await add(metadata);
      expect(status).toBe(400);
      expect(body.message).toMatch(/metadata/);
    }
  });

  it('stops when the organisation is removed', async () => {
    expect(
      (await admin.delete('/api/manage/sso/example-university')).status,
    ).toBe(204);
    const { body } = await new Visitor().get<SignInOptions>(
      '/api/sign-in-options',
    );
    expect(body.sso).toBe(false);
  });
});
