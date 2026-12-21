import { longDate } from '../common/dates.js';
import { env } from '../config/env.js';

export interface Email {
  /** Stored in the log so a librarian's "I never got it" can be checked. */
  kind: string;
  subject: string;
  html: string;
  text: string;
}

interface Content {
  kind: string;
  subject: string;
  heading: string;
  /** Paragraphs of plain text. They are escaped here, never by the caller. */
  body: string[];
  facts?: [label: string, value: string][];
  list?: string[];
  quote?: { from: string; text: string };
  action?: { label: string; path: string };
  closing?: string;
  /** One of the emails a librarian can turn off, so it says where. */
  alert?: boolean;
}

const ALERTS = {
  label: 'Email alerts',
  url: `${env.appUrl}/manage/alerts`,
};

const BURGUNDY = '#7a3b3b';
const SLATE = '#4c5d6e';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Subjects are headers, so nothing a reader typed may break the line. */
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();

function compose(content: Content): Email {
  const { heading, body, facts, list, quote, action, closing, alert } =
    content;
  const url = action ? `${env.appUrl}${action.path}` : null;

  const text = [
    heading,
    ...body,
    facts?.map(([label, value]) => `${label}: ${value}`).join('\n'),
    list?.map((item) => `- ${item}`).join('\n'),
    quote && `${quote.from} wrote: "${quote.text}"`,
    action && `${action.label}: ${url}`,
    closing,
    alert && `Choose which emails you get, or turn them off: ${ALERTS.url}`,
    'Bound and Found',
  ]
    .filter(Boolean)
    .join('\n\n');

  const paragraph = (value: string) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.55">${escapeHtml(value)}</p>`;

  const small = (markup: string) =>
    `<p style="margin:0;font-size:14px;line-height:1.5;color:${SLATE}">${markup}</p>`;

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(content.subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#f5f5f5;color:#000;font-family:Georgia,'Times New Roman',serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 12px;border-bottom:2px solid ${BURGUNDY};color:${BURGUNDY};font-size:18px">Bound and Found</td></tr>
<tr><td style="padding:28px 4px">
<h1 style="margin:0 0 18px;font-size:24px;line-height:1.3;font-weight:normal">${escapeHtml(heading)}</h1>
${body.map(paragraph).join('\n')}
${
  facts
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;width:100%;background:#fff;border:1px solid #d9d9d9;border-radius:8px">${facts
        .map(
          ([label, value]) =>
            `<tr><td style="padding:10px 16px;color:${SLATE};font-size:15px;width:36%;vertical-align:top">${escapeHtml(label)}</td><td style="padding:10px 16px;font-size:15px">${escapeHtml(value)}</td></tr>`,
        )
        .join('')}</table>`
    : ''
}
${
  list
    ? `<ul style="margin:0 0 20px;padding-left:20px;font-size:16px;line-height:1.55">${list
        .map((item) => `<li style="margin-bottom:6px">${escapeHtml(item)}</li>`)
        .join('')}</ul>`
    : ''
}
${
  quote
    ? `<blockquote style="margin:0 0 20px;padding:4px 0 4px 16px;border-left:3px solid ${BURGUNDY};font-size:16px;line-height:1.55"><span style="color:${SLATE}">${escapeHtml(quote.from)} wrote</span><br>${escapeHtml(quote.text).replace(/\n/g, '<br>')}</blockquote>`
    : ''
}
${
  action && url
    ? `<p style="margin:0 0 20px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 22px;background:${BURGUNDY};color:#f5f5f5;text-decoration:none;border-radius:10px;font-size:16px">${escapeHtml(action.label)}</a></p>`
    : ''
}
${closing ? small(escapeHtml(closing)) : ''}
${alert ? small(`Choose which emails you get, or turn them off, under <a href="${escapeHtml(ALERTS.url)}" style="color:${BURGUNDY}">${ALERTS.label}</a>.`) : ''}
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;

  return { kind: content.kind, subject: oneLine(content.subject), html, text };
}

const days = (count: number) => (count === 1 ? '1 day' : `${count} days`);

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/* ---------------------------------------------------------------- */
/* Accounts                                                          */
/* ---------------------------------------------------------------- */

export const librarianInvite = (to: { name: string }, token: string) =>
  compose({
    kind: 'librarian-invite',
    subject: 'You are now a librarian at Bound and Found',
    heading: `Welcome, ${firstName(to.name)}`,
    body: [
      'You have been added as a librarian. Choose a password and you can start adding books and answering requests.',
    ],
    action: {
      label: 'Set your password',
      path: `/set-password?token=${encodeURIComponent(token)}`,
    },
    closing:
      'The link works once and expires in 7 days. If it has expired, use "Forgot your password?" on the sign-in page to get a new one.',
  });

export const librarianPromoted = (to: { name: string }) =>
  compose({
    kind: 'librarian-promoted',
    subject: 'You are now a librarian at Bound and Found',
    heading: `Welcome to the desk, ${firstName(to.name)}`,
    body: [
      'Your account can now add books and answer requests. Sign in the way you always have.',
    ],
    action: { label: 'Open the library desk', path: '/manage/requests' },
  });

export const passwordReset = (to: { name: string }, token: string) =>
  compose({
    kind: 'password-reset',
    subject: 'Set a new password',
    heading: 'Set a new password',
    body: [
      `Hello ${firstName(to.name)}, someone asked to reset the password on your account.`,
    ],
    action: {
      label: 'Choose a new password',
      path: `/set-password?token=${encodeURIComponent(token)}`,
    },
    closing:
      'The link works once and expires in an hour. If this was not you, ignore this email and your password stays the same.',
  });

export const confirmEmail = (to: { name: string }, path: string) =>
  compose({
    kind: 'confirm-email',
    subject: 'Confirm your email',
    heading: `Welcome, ${firstName(to.name)}`,
    body: [
      'Confirm this address so we can tell you when a librarian answers and when a book is due back.',
    ],
    action: { label: 'Confirm my email', path },
    closing: 'If you did not join Bound and Found, ignore this email.',
  });

/* ---------------------------------------------------------------- */
/* Requests                                                          */
/* ---------------------------------------------------------------- */

interface BookFacts {
  title: string;
  author: string | null;
  ownerName: string;
  ownerContact: string | null;
  cityName: string;
}

interface Person {
  name: string;
  email: string;
}

const bookLine = (book: Pick<BookFacts, 'title' | 'author'>) =>
  book.author ? `${book.title} by ${book.author}` : book.title;

export const newRequest = (input: {
  book: BookFacts;
  reader: Person;
  requestedDays: number;
  readerNote: string | null;
  position: number;
}) =>
  compose({
    kind: 'new-request',
    subject: `${input.reader.name} would like to borrow ${input.book.title}`,
    heading: `${input.reader.name} would like to borrow a book`,
    body: [
      input.position === 1
        ? 'They are first in line for it.'
        : `They are number ${input.position} in line. Answer the earlier request first.`,
    ],
    facts: [
      ['Book', bookLine(input.book)],
      ['Owner', input.book.ownerName],
      ['City', input.book.cityName],
      ['Asked for', days(input.requestedDays)],
      ['Reader', `${input.reader.name}, ${input.reader.email}`],
    ],
    quote: input.readerNote
      ? { from: input.reader.name, text: input.readerNote }
      : undefined,
    action: { label: 'Answer this request', path: '/manage/requests' },
    alert: true,
  });

export const requestAccepted = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
  librarianNote: string | null;
  librarianName: string;
}) =>
  compose({
    kind: 'request-accepted',
    subject: `${input.book.title} is yours until ${longDate(input.dueAt)}`,
    heading: `Good news, ${firstName(input.reader.name)}`,
    body: [
      `${input.librarianName} has lent you ${bookLine(input.book)}. Get in touch with ${input.book.ownerName} to pick it up.`,
    ],
    facts: [
      ['Return by', longDate(input.dueAt)],
      ['Owner', input.book.ownerName],
      ...(input.book.ownerContact
        ? ([['Contact', input.book.ownerContact]] as [string, string][])
        : []),
      ['City', input.book.cityName],
    ],
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: { label: 'See your books', path: '/profile' },
    closing: 'We will email you again a few days before it is due.',
  });

export const loanConfirmed = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
}) =>
  compose({
    kind: 'loan-confirmed',
    subject: `You lent ${input.book.title} to ${input.reader.name}`,
    heading: `${input.book.title} is on loan`,
    body: [
      `You lent it to ${input.reader.name}. We will remind you both before it is due, and tell you if it runs late.`,
    ],
    facts: [
      ['Return by', longDate(input.dueAt)],
      ['Reader', `${input.reader.name}, ${input.reader.email}`],
      ['Owner', input.book.ownerName],
      ...(input.book.ownerContact
        ? ([['Contact', input.book.ownerContact]] as [string, string][])
        : []),
    ],
    action: { label: 'See books on loan', path: '/manage/loans' },
    alert: true,
  });

export const requestDeclined = (input: {
  book: BookFacts;
  reader: Person;
  librarianNote: string | null;
  librarianName: string;
}) =>
  compose({
    kind: 'request-declined',
    subject: `About your request for ${input.book.title}`,
    heading: `We could not lend you ${input.book.title}`,
    body: [
      `Sorry, ${firstName(input.reader.name)}. A librarian could not say yes to this request.`,
    ],
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: { label: 'Find another book', path: '/books' },
  });

export const requestPassedOver = (input: {
  book: BookFacts;
  reader: Person;
}) =>
  compose({
    kind: 'request-passed-over',
    subject: `${input.book.title} went to another reader`,
    heading: `Sorry, ${firstName(input.reader.name)}`,
    body: [
      `${bookLine(input.book)} was requested by another reader before you asked for it, so it has been lent to them.`,
      'You can ask again once it is back on the shelf.',
    ],
    action: { label: 'Find another book', path: '/books' },
  });

/* ---------------------------------------------------------------- */
/* Follow-ups                                                        */
/* ---------------------------------------------------------------- */

export const dueSoonReader = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
}) =>
  compose({
    kind: 'due-soon-reader',
    subject: `${input.book.title} is due back on ${longDate(input.dueAt)}`,
    heading: `${input.book.title} is due back soon`,
    body: [
      `Hello ${firstName(input.reader.name)}, please arrange with ${input.book.ownerName} to return it by ${longDate(input.dueAt)}.`,
    ],
    facts: input.book.ownerContact
      ? [['Contact', input.book.ownerContact]]
      : undefined,
    action: { label: 'See your books', path: '/profile' },
  });

export const dueSoonLibrarian = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
}) =>
  compose({
    kind: 'due-soon-librarian',
    subject: `${input.book.title} is due back on ${longDate(input.dueAt)}`,
    heading: `${input.book.title} is due back soon`,
    body: [
      `${input.reader.name} has it until ${longDate(input.dueAt)}. We have reminded them too.`,
    ],
    facts: [
      ['Reader', `${input.reader.name}, ${input.reader.email}`],
      ['Owner', input.book.ownerName],
    ],
    action: { label: 'See books on loan', path: '/manage/loans' },
    alert: true,
  });

export const overdueReader = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
  daysLate: number;
}) =>
  compose({
    kind: 'overdue-reader',
    subject: `Overdue: please return ${input.book.title}`,
    heading: `${input.book.title} is overdue`,
    body: [
      `Hello ${firstName(input.reader.name)}, this was due on ${longDate(input.dueAt)}, ${days(input.daysLate)} ago. Please return it to ${input.book.ownerName}, or reply to a librarian if you need more time.`,
    ],
    facts: input.book.ownerContact
      ? [['Contact', input.book.ownerContact]]
      : undefined,
    action: { label: 'See your books', path: '/profile' },
  });

export const overdueLibrarian = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
  daysLate: number;
}) =>
  compose({
    kind: 'overdue-librarian',
    subject: `Overdue: ${input.book.title}, with ${input.reader.name}`,
    heading: `${input.book.title} has not come back`,
    body: [
      `It was due on ${longDate(input.dueAt)}, ${days(input.daysLate)} ago. We have emailed ${input.reader.name}. If it is already back, mark it returned.`,
    ],
    facts: [
      ['Reader', `${input.reader.name}, ${input.reader.email}`],
      ['Owner', input.book.ownerName],
    ],
    action: { label: 'See books on loan', path: '/manage/loans' },
    alert: true,
  });

interface WaitingRequest {
  title: string;
  readerName: string;
  waitingDays: number;
}

const waitingLine = ({ title, readerName, waitingDays }: WaitingRequest) =>
  waitingDays < 1
    ? `${title}, for ${readerName}, asked today`
    : `${title}, for ${readerName}, waiting ${days(waitingDays)}`;

const LISTED = 20;

function waitingList(requests: WaitingRequest[]) {
  const listed = requests.slice(0, LISTED).map(waitingLine);
  const rest = requests.length - listed.length;
  return rest > 0 ? [...listed, `and ${rest} more`] : listed;
}

const countRequests = (count: number) =>
  count === 1 ? '1 request' : `${count} requests`;

export const dailyUnanswered = (
  to: { name: string },
  requests: WaitingRequest[],
) =>
  compose({
    kind: 'daily-unanswered',
    subject: `${countRequests(requests.length)} waiting more than a day`,
    heading: `${countRequests(requests.length)} waiting more than a day`,
    body: [
      `Hello ${firstName(to.name)}, these readers have not had an answer in 24 hours.`,
    ],
    list: waitingList(requests),
    action: { label: 'Answer requests', path: '/manage/requests' },
    alert: true,
  });

export const scheduledReminder = (
  to: { name: string },
  requests: WaitingRequest[],
) =>
  compose({
    kind: 'scheduled-reminder',
    subject: `Your reminder: ${countRequests(requests.length)} to answer`,
    heading: `${countRequests(requests.length)} still to answer`,
    body: [
      `Hello ${firstName(to.name)}, here is everything still waiting for an answer.`,
    ],
    list: waitingList(requests),
    action: { label: 'Answer requests', path: '/manage/requests' },
    alert: true,
  });
