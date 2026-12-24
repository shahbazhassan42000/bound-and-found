import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { addDays, clubClock, weekdayOf } from '../../src/common/dates.js';
import type {
  AlertSettings,
  BookOffer,
  MyRequest,
} from '../../src/contract.js';
import { TYPESCRIPT } from './setup.js';
import {
  addBook,
  email,
  emails,
  joinAsReader,
  signInAsLibrarian,
  type Visitor,
} from './support.js';

const CITY = 'Khuzdar';
const today = clubClock(new Date()).day;
/** The first Monday after everything the earlier tests do. */
const monday = addDays(today, 36 - weekdayOf(addDays(today, 28)));

let nadia: Visitor & { email: string };
beforeAll(async () => {
  nadia = await signInAsLibrarian('Nadia Reminded');
});

/** Runs the hourly job at each of these club hours, in order. */
async function runJobAt(...times: [day: string, hour: number][]) {
  await promisify(execFile)(
    process.execPath,
    [
      ...TYPESCRIPT,
      join(import.meta.dirname, 'run-reminders.ts'),
      ...times.map(
        ([day, hour]) => `${day}T${String(hour).padStart(2, '0')}:05:00+05:00`,
      ),
    ],
    { cwd: inject('workdir'), env: inject('env') },
  );
}

const settings = (change: Partial<AlertSettings>) =>
  nadia.put<AlertSettings>('/api/manage/alerts', {
    enabled: true,
    newRequests: true,
    dailyUnanswered: false,
    loans: true,
    reminderEnabled: false,
    reminderFrequency: 'weekly',
    reminderWeekday: 1,
    reminderMonthday: 1,
    ...change,
  });

const sent = async (to: string, subject: string) =>
  (await emails(to)).filter((message) => message.subject.includes(subject));

const lend = (request: MyRequest, dueOn: string) =>
  nadia.post(`/api/manage/requests/${request.id}/accept`, { dueOn });

const ask = async (title: string, name: string) => {
  const [reader, book] = await Promise.all([
    joinAsReader(name, CITY),
    addBook(nadia, { title, ownerName: 'Sara Owner', city: CITY }),
  ]);
  const { body } = await reader.post<MyRequest>(
    `/api/books/${book.id}/requests`,
  );
  return { reader, request: body };
};

// These share one clock that only moves forward, so they run in order.
describe('email alerts and reminders', () => {
  it('stop one kind at a time, when a librarian turns it off', async () => {
    const saved = await settings({ newRequests: false, loans: false });
    expect(saved.body).toMatchObject({ newRequests: false, loans: false });
    await ask('Quiet Request', 'Quiet Reader');
    const { reader, request } = await ask('Quiet Loan', 'Borrowing Reader');
    await lend(request, addDays(today, 200));
    // Others still get theirs, so by now this one would have too.
    await email('admin@club.example', 'would like to borrow Quiet Request');
    await email(reader.email, 'Quiet Loan is yours until');
    expect(await sent(nadia.email, 'Quiet')).toHaveLength(0);
  });

  it('chases requests a day old, once a day, if that is wanted', async () => {
    const subject = 'waiting more than a day';
    await settings({ dailyUnanswered: true });
    await runJobAt([today, 23]);
    expect(await sent(nadia.email, subject)).toHaveLength(0);

    await runJobAt([addDays(today, 2), 10], [addDays(today, 2), 11]);
    const digests = await sent(nadia.email, subject);
    expect(digests).toHaveLength(1);
    expect(digests[0]!.text).toContain('Quiet Request, for Quiet Reader');

    await settings({ dailyUnanswered: false });
    await runJobAt([addDays(today, 3), 12]);
    expect(await sent(nadia.email, subject)).toHaveLength(1);
  });

  it('sends a librarian’s own reminder on the day they chose', async () => {
    const subject = 'Your reminder';
    await settings({ reminderEnabled: true, reminderFrequency: 'weekly' });
    // A week is not up yet, and then it is but the day has not started.
    await runJobAt([addDays(today, 6), 10], [addDays(today, 7), 7]);
    expect(await sent(nadia.email, subject)).toHaveLength(0);
    await runJobAt([addDays(today, 7), 9], [addDays(today, 7), 10]);
    const reminders = await sent(nadia.email, subject);
    expect(reminders).toHaveLength(1);
    expect(reminders[0]!.text).toContain('Quiet Request');
    await settings({});
  });

  it('follows up a loan before it is due, and when it is late', async () => {
    const { reader, request } = await ask('Late Book', 'Slow Reader');
    const dueOn = addDays(today, 20);
    await lend(request, dueOn);

    await runJobAt([addDays(dueOn, -4), 10]);
    expect(await sent(reader.email, 'is due back on')).toHaveLength(0);
    await runJobAt([addDays(dueOn, -3), 10], [addDays(dueOn, -2), 10]);
    expect(await sent(reader.email, 'is due back on')).toHaveLength(1);
    expect(await sent(nadia.email, 'Late Book is due back')).toHaveLength(1);
    expect(await sent(reader.email, 'Overdue')).toHaveLength(0);

    // The next day, once the day has started, and then a week later.
    await runJobAt(
      [addDays(dueOn, 1), 8],
      [addDays(dueOn, 1), 9],
      [addDays(dueOn, 2), 9],
      [addDays(dueOn, 8), 9],
    );
    const late = await sent(reader.email, 'Overdue: please return Late Book');
    expect(late.map(({ text }) => /(\d+ days?) ago/.exec(text)?.[1])).toEqual([
      '1 day',
      '8 days',
    ]);
    expect(
      await sent(nadia.email, 'Overdue: Late Book, with Slow Reader'),
    ).toHaveLength(2);
    // Long after they were lent, the first test's loan was never mentioned.
    expect(await sent(nadia.email, 'Quiet Loan')).toHaveLength(0);
  });

  it('are all on for a librarian who has never changed them', async () => {
    const omar = await signInAsLibrarian('Omar Default');
    const { body } = await omar.get<AlertSettings>('/api/manage/alerts');
    expect(body).toEqual({
      enabled: true,
      newRequests: true,
      dailyUnanswered: true,
      loans: true,
      newBooks: true,
      questions: true,
      reminderEnabled: true,
      reminderFrequency: 'weekday',
      reminderWeekday: 1,
      reminderMonthday: 1,
    });

    // On their Monday, the whole list goes out in place of the daily email.
    await runJobAt([monday, 8], [monday, 9], [monday, 11]);
    expect(await sent(omar.email, 'Your reminder')).toHaveLength(1);
    expect(await sent(omar.email, 'waiting more than a day')).toHaveLength(0);
    await runJobAt([addDays(monday, 1), 9]);
    expect(await sent(omar.email, 'Your reminder')).toHaveLength(1);
    expect(await sent(omar.email, 'waiting more than a day')).toHaveLength(1);
  });

  it('stop together when a librarian turns them all off, and readers’ do not', async () => {
    const saved = await settings({
      enabled: false,
      dailyUnanswered: true,
      reminderEnabled: true,
      reminderFrequency: 'weekday',
    });
    // The choices underneath are kept for when they turn it back on.
    expect(saved.body).toMatchObject({ enabled: false, dailyUnanswered: true });
    const before = await emails(nadia.email);

    const { reader, request } = await ask('Silent Book', 'Told Anyway');
    await email('admin@club.example', 'would like to borrow Silent Book');
    await lend(request, addDays(monday, 6));
    await runJobAt([addDays(monday, 7), 10], [addDays(monday, 8), 10]);
    await email(reader.email, 'Silent Book is yours until');
    await email(reader.email, 'Overdue: please return Silent Book');
    expect(await emails(nadia.email)).toEqual(before);
  });

  it('chase a request for more time, and then keep to the new date', async () => {
    await settings({ dailyUnanswered: true });
    const { reader, request } = await ask('Slow Read', 'Unhurried Reader');
    const dueOn = addDays(monday, 20);
    const laterOn = addDays(dueOn, 14);
    await lend(request, dueOn);
    await reader.post(`/api/requests/${request.id}/more-time`, {
      dueOn: laterOn,
    });

    // Until somebody answers, the first date still counts.
    await runJobAt([addDays(dueOn, -3), 10]);
    const [first] = await sent(reader.email, 'Slow Read is due back on');
    expect(first!.text).toContain('You have asked to keep it until');
    const [copy] = await sent(nadia.email, 'Slow Read is due back on');
    expect(copy!.text).toContain('They have asked to keep it until');
    const digest = await email(nadia.email, 'waiting more than a day');
    expect(digest.text).toMatch(
      /More time with Slow Read, for Unhurried Reader, waiting \d+ days/,
    );

    await nadia.post(`/api/manage/requests/${request.id}/more-time/accept`, {
      dueOn: laterOn,
    });
    await runJobAt([addDays(dueOn, 1), 10], [addDays(laterOn, -3), 10]);
    expect(await sent(reader.email, 'Overdue')).toHaveLength(0);
    const again = await sent(reader.email, 'Slow Read is due back on');
    expect(again).toHaveLength(2);
    expect(again[1]!.text).toContain('you can ask for more time');
    expect(
      (await sent(nadia.email, 'waiting more than a day')).at(-1)!.text,
    ).not.toContain('Slow Read');
  });

  it('wait while a reader says a book is back, and start again if it is not', async () => {
    await settings({ dailyUnanswered: true });
    const { reader, request } = await ask('Gone Back', 'Returning Reader');
    const dueOn = addDays(monday, 45);
    await lend(request, dueOn);
    const said = await reader.post(`/api/requests/${request.id}/given-back`, {
      returnedOn: today,
    });
    expect(said.status).toBe(201);

    // Nobody is chased about it until a librarian has checked.
    await runJobAt([addDays(dueOn, -3), 10], [addDays(dueOn, 1), 10]);
    expect(await sent(reader.email, 'Gone Back is due back on')).toHaveLength(
      0,
    );
    expect(await sent(reader.email, 'Overdue')).toHaveLength(0);
    expect(await sent(nadia.email, 'Gone Back is due back')).toHaveLength(0);
    expect(await sent(nadia.email, 'Overdue: Gone Back')).toHaveLength(0);
    expect(
      (await sent(nadia.email, 'waiting more than a day')).at(-1)!.text,
    ).toMatch(
      /Confirm Gone Back is back from Returning Reader, waiting \d+ days/,
    );

    await nadia.post(`/api/manage/requests/${request.id}/given-back/decline`, {
      note: 'Sara has not seen it',
    });
    await email(reader.email, 'Gone Back is not back yet');
    await runJobAt([addDays(dueOn, 2), 10]);
    const late = await sent(reader.email, 'Overdue: please return Gone Back');
    expect(late).toHaveLength(1);
    expect(late[0]!.text).toContain('2 days ago');
    expect(late[0]!.text).toContain('If you have given it back already');
    expect(
      (await sent(nadia.email, 'waiting more than a day')).at(-1)!.text,
    ).not.toContain('Gone Back');
  });

  it('chase an offer of a book until a librarian answers it', async () => {
    await settings({ dailyUnanswered: true });
    const subject = 'waiting more than a day';
    const lender = await joinAsReader('Lending Reader', CITY);
    const { body } = await lender.post<BookOffer>('/api/offers', {
      title: 'Offered Book',
      city: CITY,
    });
    const later = addDays(monday, 50);
    await runJobAt([later, 10]);
    const before = await sent(nadia.email, subject);
    expect(before.at(-1)!.text).toMatch(
      /Offered Book, offered by Lending Reader, waiting \d+ days/,
    );

    await nadia.post(`/api/manage/offers/${body.id}/decline`, {});
    await runJobAt([addDays(later, 1), 10]);
    const after = await sent(nadia.email, subject);
    expect(after).toHaveLength(before.length + 1);
    expect(after.at(-1)!.text).not.toContain('Offered Book');
  });
});
