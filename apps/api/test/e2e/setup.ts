import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseEnv, promisify } from 'node:util';
import { simpleParser } from 'mailparser';
import { SMTPServer } from 'smtp-server';
import type { TestProject } from 'vitest/node';
import { runSql } from './database.js';

/*
 * Runs the built app against a throwaway copy of the database and the covers:
 *
 *   1. makes a Neon branch, and gets that branch's own credentials
 *   2. runs the migrations on it, then empties it, so no test sees a real person
 *   3. starts the API, the site if it has been built, a mail server that keeps
 *      what it is given, and a stand-in for Google
 *   4. deletes the branch when the tests are done
 *
 * Each run has ports and a branch of its own, so several can go on at once.
 * Nothing here reads .env, so it cannot reach the real database, send a real
 * email or sign in to a real Google account.
 */

const API = resolve(import.meta.dirname, '../..');
const ROOT = resolve(API, '../..');
const WEB = resolve(ROOT, 'apps/web');
const API_PORT = 20_000 + (process.pid % 5_000) * 2;
const WEB_PORT = API_PORT + 1;

export const ADMIN_EMAIL = 'admin@club.example';
/** Everyone's, unless a test says otherwise. */
export const PASSWORD = 'correct horse battery';

/** Lets Node run a .ts file from any directory. */
export const TYPESCRIPT = [
  '--import',
  join(ROOT, 'node_modules/tsx/dist/loader.mjs'),
];

export interface CaughtEmail {
  to: string;
  subject: string;
  text: string;
}

declare module 'vitest' {
  export interface ProvidedContext {
    site: string;
    /** Whether the site was built, so its pages can be read as well. */
    hasPages: boolean;
    mailbox: string;
    env: Record<string, string>;
    workdir: string;
  }
}

const EMPTY_EVERY_TABLE = `
  do $$ begin
    execute (
      select 'truncate ' || string_agg(format('%I', tablename), ', ')
      from pg_tables
      where schemaname = 'public'
    );
  end $$`;

const run = promisify(execFile);
const neon = (...args: string[]) => run('neon', args, { cwd: ROOT });

export default async function setup(project: TestProject) {
  const branch = `e2e-${Date.now()}-${randomBytes(2).toString('hex')}`;
  const workdir = await mkdtemp(join(tmpdir(), 'bound-and-found-e2e-'));
  const running: ChildProcess[] = [];
  const undo: (() => unknown)[] = [
    () => rm(workdir, { recursive: true, force: true }),
  ];
  const teardown = async () => {
    for (const child of running) child.kill();
    await Promise.allSettled(undo.map((step) => step()));
  };

  try {
    const expires = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    await neon(
      'branches',
      'create',
      '--no-secrets',
      `--name=${branch}`,
      `--expires-at=${expires}`,
    );
    undo.push(() => neon('branches', 'delete', branch));

    const file = join(workdir, 'branch.env');
    await neon('env', 'pull', '--branch', branch, '--file', file);
    const credentials = parseEnv(await readFile(file, 'utf8'));
    if (credentials.NEON_BRANCH !== branch) {
      throw new Error('These are not the test branch’s credentials. Stopping.');
    }

    const mail = await catchMail();
    undo.push(mail.close);

    const throughWeb = existsSync(join(WEB, '.next/BUILD_ID'));
    const site = `http://localhost:${throughWeb ? WEB_PORT : API_PORT}`;
    const env: Record<string, string> = {
      PATH: process.env.PATH ?? '',
      HOME: process.env.HOME ?? '',
      NODE_ENV: 'test',
      // tsx looks for this in the working directory, which is elsewhere.
      TSX_TSCONFIG_PATH: join(API, 'tsconfig.json'),
      ...(credentials as Record<string, string>),
      PORT: String(API_PORT),
      APP_URL: site,
      ADMIN_EMAIL,
      ADMIN_NAME: 'Zainab Admin',
      BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
      CLUB_TIMEZONE: 'Asia/Karachi',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(mail.port),
      SMTP_SECURE: 'false',
      MAIL_FROM: 'Bound and Found <club@example.com>',
      GOOGLE_CLIENT_ID: 'the-club.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'not-a-secret',
    };

    // Everything runs outside the repository, where there is no .env to read.
    const migrate = () =>
      run(
        process.execPath,
        [...TYPESCRIPT, join(API, 'src/database/migrate.ts')],
        { cwd: workdir, env },
      );
    // Once over what the library really holds, as it will be when it goes live.
    await migrate();
    await runSql(credentials.DATABASE_URL_UNPOOLED!, EMPTY_EVERY_TABLE);
    // And again for the admin account.
    await migrate();

    const start = (args: string[], cwd: string, extra = {}) => {
      const child = spawn(process.execPath, args, {
        cwd,
        env: { ...env, ...extra },
        stdio: ['ignore', 'pipe', 'inherit'],
      });
      child.stdout?.on('data', (data: Buffer) => {
        if (/ERROR|WARN/.test(data.toString())) process.stdout.write(data);
      });
      running.push(child);
    };
    start(
      [
        '--import',
        join(import.meta.dirname, 'google-stand-in.ts'),
        join(API, 'dist/main.js'),
      ],
      workdir,
    );
    await ready(`http://localhost:${API_PORT}/api/health`);
    if (throughWeb) {
      start(
        [
          join(ROOT, 'node_modules/next/dist/bin/next'),
          'start',
          '-p',
          String(WEB_PORT),
        ],
        WEB,
        {
          NODE_ENV: 'production',
          API_INTERNAL_URL: `http://localhost:${API_PORT}`,
        },
      );
      await ready(`${site}/api/health`);
    }
    await welcomeAdmin(site, mail.url);

    project.provide('site', site);
    project.provide('hasPages', throughWeb);
    project.provide('mailbox', mail.url);
    project.provide('env', env);
    project.provide('workdir', workdir);
    console.log(`Testing ${site} on the Neon branch ${branch}`);
  } catch (error) {
    await teardown();
    throw error;
  }
  return teardown;
}

/** Asks again and again, until there is an answer. */
async function wait<T>(
  what: string,
  ask: () => Promise<T | undefined>,
): Promise<T> {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const answer = await ask().catch(() => undefined);
    if (answer) return answer;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Waited too long for ${what}`);
}

const ready = (url: string) =>
  wait(url, async () => (await fetch(url)).ok || undefined);

/**
 * The admin sets a password through an emailed link, as on their first day. The
 * test files share one admin, so it is done before any of them start.
 */
async function welcomeAdmin(site: string, mailbox: string) {
  const post = async (path: string, data: object) => {
    const response = await fetch(`${site}/api/auth/${path}`, {
      method: 'POST',
      headers: { origin: site, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) throw new Error(`${path}: ${await response.text()}`);
  };
  await post('request-password-reset', { email: ADMIN_EMAIL });
  const token = await wait('the email to the admin', async () => {
    const [letter] = (await (await fetch(mailbox)).json()) as CaughtEmail[];
    return /set-password\?token=(\S+)/.exec(letter?.text ?? '')?.[1];
  });
  await post('reset-password', { newPassword: PASSWORD, token });
}

/** A mail server that delivers nothing, and a page listing what it was given. */
async function catchMail() {
  const caught: CaughtEmail[] = [];
  const smtp = new SMTPServer({
    authOptional: true,
    disabledCommands: ['STARTTLS'],
    onData(stream, session, done) {
      simpleParser(stream)
        .then(({ subject = '', text = '' }) => {
          for (const { address } of session.envelope.rcptTo) {
            caught.push({ to: address, subject, text });
          }
          done();
        })
        .catch(done);
    },
  });
  const http = createServer((_, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify(caught));
  });
  const listen = (server: { listen: typeof http.listen }) =>
    new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  await Promise.all([
    listen(http),
    new Promise<void>((resolve) => smtp.listen(0, '127.0.0.1', resolve)),
  ]);
  return {
    port: (smtp.server.address() as AddressInfo).port,
    url: `http://127.0.0.1:${(http.address() as AddressInfo).port}`,
    close: () => {
      smtp.close();
      http.close();
    },
  };
}
