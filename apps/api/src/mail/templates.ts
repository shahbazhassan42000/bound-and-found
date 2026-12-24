import { type Day, longDate, longDay } from '../common/dates.js';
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
  const { heading, body, facts, list, quote, action, closing, alert } = content;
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

const passwordPage = (token: string) =>
  `/set-password?token=${encodeURIComponent(token)}`;

const WORKS_FOR_A_WEEK =
  'The link works once and expires in 7 days. If it has expired, use "Forgot your password?" on the sign-in page to get a new one.';

export const librarianInvite = (to: { name: string }, token: string) =>
  compose({
    kind: 'librarian-invite',
    subject: 'You are now a librarian at Bound and Found',
    heading: `Welcome, ${firstName(to.name)}`,
    body: [
      'You have been added as a librarian. Choose a password and you can start adding books and answering requests.',
    ],
    action: { label: 'Set your password', path: passwordPage(token) },
    closing: WORKS_FOR_A_WEEK,
  });

/** An admin added them as a reader. */
export const readerInvite = (to: { name: string }, token: string) =>
  compose({
    kind: 'reader-invite',
    subject: 'You have been added to Bound and Found',
    heading: `Welcome, ${firstName(to.name)}`,
    body: [
      'You are now a member of our book club. Choose a password and you can borrow books from other members in your city.',
    ],
    action: { label: 'Set your password', path: passwordPage(token) },
    closing: WORKS_FOR_A_WEEK,
  });

/** An admin sent them a new link, most likely because they asked for one. */
export const passwordLink = (to: { name: string }, token: string) =>
  compose({
    kind: 'password-link',
    subject: 'Choose a new password',
    heading: 'Choose a new password',
    body: [
      `Hello ${firstName(to.name)}, here is a link to choose a new password for your account.`,
      'Nothing changes until you use it.',
    ],
    action: { label: 'Choose a new password', path: passwordPage(token) },
    closing: WORKS_FOR_A_WEEK,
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
    action: { label: 'Choose a new password', path: passwordPage(token) },
    closing:
      'The link works once and expires in an hour. If this was not you, ignore this email and your password stays the same.',
  });

export const confirmEmail = (to: { name: string }, path: string) =>
  compose({
    kind: 'confirm-email',
    subject: 'Confirm your email',
    heading: `Welcome, ${firstName(to.name)}`,
    body: [
      'There is one step left. Confirm that this address is yours, and you can start borrowing.',
    ],
    action: { label: 'Confirm my email', path },
    closing:
      'The link works for 3 days. If you did not join Bound and Found, ignore this email.',
  });

/** Someone filled in the sign-up form with an address that has an account. */
export const alreadyJoined = (to: { name: string }) =>
  compose({
    kind: 'already-joined',
    subject: 'You already have an account',
    heading: 'You already have an account',
    body: [
      `Hello ${firstName(to.name)}, someone tried to join Bound and Found with this address. It already has an account, so sign in instead.`,
      'If you do not know your password, use "Forgot your password?" on the sign-in page to choose a new one.',
    ],
    action: { label: 'Sign in', path: '/sign-in' },
    closing: 'If this was not you, ignore this email. Nothing has changed.',
  });

/** The same, for an account that nobody ever confirmed. */
export const finishJoining = (to: { name: string }, token: string) =>
  compose({
    kind: 'finish-joining',
    subject: 'Finish joining Bound and Found',
    heading: 'Finish joining Bound and Found',
    body: [
      'This address was used to join before, but it was never confirmed. To make sure the account is yours, choose a password for it now. That confirms your address as well.',
    ],
    action: { label: 'Choose a password', path: passwordPage(token) },
    closing:
      'The link works once and expires in 7 days. If you did not try to join, ignore this email.',
  });

/* ---------------------------------------------------------------- */
/* Books                                                             */
/* ---------------------------------------------------------------- */

/** To admins, when a librarian adds a book. */
export const newBook = (input: {
  book: BookFacts & { id: number; borrowDays: number };
  librarian: Person;
}) =>
  compose({
    kind: 'new-book',
    subject: `${input.librarian.name} added ${input.book.title}`,
    heading: 'A new book is on the shelf',
    body: [`${input.librarian.name} has added ${bookLine(input.book)}.`],
    facts: [
      ['Title', input.book.title],
      ...(input.book.author
        ? ([['Author', input.book.author]] satisfies [string, string][])
        : []),
      ['Owner', input.book.ownerName],
      ...contact(input.book),
      ['City', input.book.cityName],
      ['Borrowing time', days(input.book.borrowDays)],
      ['Added by', `${input.librarian.name}, ${input.librarian.email}`],
    ],
    action: { label: 'See the book', path: `/manage/books/${input.book.id}` },
    alert: true,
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

/** How to reach the owner, if we were told. */
const contact = (book: BookFacts): [string, string][] =>
  book.ownerContact ? [['Contact', book.ownerContact]] : [];

const contactOnly = (book: BookFacts) =>
  book.ownerContact ? contact(book) : undefined;

const YOUR_BOOKS = { label: 'See your books', path: '/requests' };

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
      ...contact(input.book),
      ['City', input.book.cityName],
    ],
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: YOUR_BOOKS,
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
      ...contact(input.book),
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
  book: BookFacts & { id: number };
  reader: Person;
}) =>
  compose({
    kind: 'request-passed-over',
    subject: `${input.book.title} went to another reader`,
    heading: `Sorry, ${firstName(input.reader.name)}`,
    body: [
      `${bookLine(input.book)} was requested by another reader before you asked for it, so it has been lent to them.`,
      'You can ask again once it is back on the shelf. Open its page if you would like us to tell you when that is.',
    ],
    action: { label: 'Open its page', path: `/books/${input.book.id}` },
  });

/** To everyone who pressed "Tell me when it's back". */
export const bookBack = (input: {
  book: BookFacts & { id: number };
  reader: Person;
}) =>
  compose({
    kind: 'book-back',
    subject: `${input.book.title} is back on the shelf`,
    heading: `${input.book.title} is back`,
    body: [
      `Hello ${firstName(input.reader.name)}, you asked us to tell you when ${bookLine(input.book)} came back. It is on the shelf again, and it goes to whoever asks for it first.`,
    ],
    action: { label: 'Ask for this book', path: `/books/${input.book.id}` },
  });

/* ---------------------------------------------------------------- */
/* More time with a book                                             */
/* ---------------------------------------------------------------- */

const isPast = (date: Date) => date.getTime() < Date.now();

export const moreTimeAsked = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
  until: Date;
  readerNote: string | null;
}) =>
  compose({
    kind: 'more-time-asked',
    subject: `${input.reader.name} would like more time with ${input.book.title}`,
    heading: `${input.reader.name} would like more time with a book`,
    body: [
      `${isPast(input.dueAt) ? 'It was due back on' : 'It is due back on'} ${longDate(input.dueAt)}. That date stays until a librarian gives them another.`,
    ],
    facts: [
      ['Book', bookLine(input.book)],
      ['Keep it until', longDate(input.until)],
      ['Owner', input.book.ownerName],
      ['City', input.book.cityName],
      ['Reader', `${input.reader.name}, ${input.reader.email}`],
    ],
    quote: input.readerNote
      ? { from: input.reader.name, text: input.readerNote }
      : undefined,
    action: { label: 'Answer this request', path: '/manage/requests' },
    alert: true,
  });

export const moreTimeGiven = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
  librarianNote: string | null;
  librarianName: string;
}) =>
  compose({
    kind: 'more-time-given',
    subject: `You can keep ${input.book.title} until ${longDate(input.dueAt)}`,
    heading: `Good news, ${firstName(input.reader.name)}`,
    body: [
      `${input.librarianName} has given you more time with ${bookLine(input.book)}.`,
    ],
    facts: [
      ['Return by', longDate(input.dueAt)],
      ['Owner', input.book.ownerName],
      ...contact(input.book),
    ],
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: YOUR_BOOKS,
    closing: 'We will email you again a few days before it is due.',
  });

export const moreTimeDeclined = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
  librarianNote: string | null;
  librarianName: string;
}) =>
  compose({
    kind: 'more-time-declined',
    subject: `About more time with ${input.book.title}`,
    heading: `We could not give you more time with ${input.book.title}`,
    body: [
      `Sorry, ${firstName(input.reader.name)}. ${
        isPast(input.dueAt)
          ? `It was due on ${longDate(input.dueAt)}, so please return it to ${input.book.ownerName} now.`
          : `Please return it to ${input.book.ownerName} by ${longDate(input.dueAt)}, as before.`
      }`,
    ],
    facts: contactOnly(input.book),
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: YOUR_BOOKS,
  });

/* ---------------------------------------------------------------- */
/* Giving a book back                                                */
/* ---------------------------------------------------------------- */

/** The reader says it is back. A librarian checks, and puts it on the shelf. */
export const givenBackSaid = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
  on: Day;
}) =>
  compose({
    kind: 'given-back-said',
    subject: `${input.reader.name} says ${input.book.title} is back`,
    heading: `${input.reader.name} says they gave a book back`,
    body: [
      `They say it went back to ${input.book.ownerName} on ${longDay(input.on)}. It stays on loan until a librarian confirms it is back.`,
    ],
    facts: [
      ['Book', bookLine(input.book)],
      ['Given back on', longDay(input.on)],
      ['Was due', longDate(input.dueAt)],
      ['Owner', input.book.ownerName],
      ...contact(input.book),
      ['City', input.book.cityName],
      ['Reader', `${input.reader.name}, ${input.reader.email}`],
    ],
    action: { label: 'Confirm it is back', path: '/manage/requests' },
    alert: true,
  });

export const givenBackNotYet = (input: {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
  on: Day;
  librarianNote: string | null;
  librarianName: string;
}) =>
  compose({
    kind: 'given-back-declined',
    subject: `${input.book.title} is not back yet`,
    heading: `${input.book.title} is not back yet`,
    body: [
      `Hello ${firstName(input.reader.name)}, you told us you gave ${bookLine(input.book)} back on ${longDay(input.on)}. ${input.librarianName} could not confirm that ${input.book.ownerName} has it, so it is still on loan to you.`,
      isPast(input.dueAt)
        ? `It was due on ${longDate(input.dueAt)}. Please return it now, then tell us again under "My requests".`
        : `Please return it by ${longDate(input.dueAt)}, then tell us again under "My requests".`,
    ],
    facts: contactOnly(input.book),
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: YOUR_BOOKS,
  });

/** A book came back damaged, or not at all. It is on their card now. */
export const returnRemark = (input: {
  book: { title: string; author: string | null };
  reader: Person;
  condition: 'damaged' | 'lost';
  librarianNote: string | null;
  librarianName: string;
}) => {
  const how = input.condition === 'lost' ? 'was lost' : 'came back damaged';
  return compose({
    kind: 'return-remark',
    subject: `A remark about ${input.book.title}`,
    heading: `${input.book.title} ${how}`,
    body: [
      `Hello ${firstName(input.reader.name)}, ${input.librarianName} noted that ${bookLine(input.book)} ${how} after you borrowed it. This is on your member card, where librarians see it when you ask for a book.`,
      'If that is not right, reply to this email and a librarian can change it.',
      'You can put it right: repair or replace it, or agree something else with its owner. Then tell a librarian, and most of the points it cost you come back.',
      'Bringing books back on time and in good condition builds trust again, and so does lending a book of your own.',
    ],
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: { label: 'See your card', path: '/profile' },
  });
};

const PUT_RIGHT = {
  repaired: 'you repaired it',
  replaced: 'you replaced it',
  agreed: 'you settled it with its owner',
};

/** They repaired or replaced a book that came back damaged, or not at all. */
export const remarkSettled = (input: {
  book: { title: string; author: string | null };
  reader: Person;
  as: keyof typeof PUT_RIGHT;
  librarianNote: string | null;
  librarianName: string;
}) =>
  compose({
    kind: 'remark-settled',
    subject: `Thank you for putting ${input.book.title} right`,
    heading: `Thank you, ${firstName(input.reader.name)}`,
    body: [
      `${input.librarianName} noted that ${PUT_RIGHT[input.as]}: ${bookLine(input.book)}. Your card says so now, and most of the points it cost you are back.`,
    ],
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: { label: 'See your card', path: '/profile' },
  });

const FOR_THE_OWNER = {
  good: 'It came back in good condition.',
  worn: 'It came back with small marks or wear.',
  damaged: 'It came back damaged.',
  lost: 'It was lost while it was on loan. A librarian will help you and the borrower settle it.',
};

/** To a book's owner, once its loan is over. It never says who had it. */
export const bookBackToOwner = (input: {
  book: { title: string; author: string | null };
  owner: Person;
  /** Null if nobody has said. */
  condition: keyof typeof FOR_THE_OWNER | null;
  librarianNote: string | null;
  librarianName: string;
}) => {
  const { condition, book } = input;
  const isLost = condition === 'lost';
  return compose({
    kind: 'owner-book-back',
    subject: isLost
      ? `About your book, ${book.title}`
      : `Your book ${book.title} is back`,
    heading: isLost
      ? `${book.title} was lost`
      : `${book.title} is back from its loan`,
    body: [
      `Hello ${firstName(input.owner.name)}, ${input.librarianName} noted how the loan of your book, ${bookLine(book)}, ended.${condition ? ` ${FOR_THE_OWNER[condition]}` : ''}`,
      ...(condition
        ? ['Is that right? Tell us, and if it is not, a librarian will look again.']
        : ['If anything is wrong with it, reply to this email.']),
    ],
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: condition
      ? { label: 'Say whether that is right', path: '/requests#back' }
      : YOUR_BOOKS,
  });
};

/** To librarians, when an owner says a book did not come back as they said. */
export const ownerDisagrees = (input: {
  book: { title: string; author: string | null };
  owner: Person;
  condition: 'good' | 'worn' | 'damaged' | 'lost';
  note: string | null;
}) =>
  compose({
    kind: 'owner-disagrees',
    subject: `${input.owner.name} disagrees about ${input.book.title}`,
    heading: 'An owner disagrees with a remark',
    body: [
      `${input.owner.name} says their book did not come back as a librarian noted. Check with them, then correct the remark or save it again as it is.`,
    ],
    facts: [
      ['Book', bookLine(input.book)],
      ['Noted as', input.condition],
      ['Owner', `${input.owner.name}, ${input.owner.email}`],
    ],
    quote: input.note ? { from: input.owner.name, text: input.note } : undefined,
    action: { label: 'Look at it', path: '/manage/requests#disputes' },
    alert: true,
  });

/* ---------------------------------------------------------------- */
/* A reader's own books                                              */
/* ---------------------------------------------------------------- */

interface OfferFacts {
  title: string;
  author: string | null;
  city: string;
  contact: string | null;
  borrowDays: number;
  readerNote: string | null;
}

/** To librarians, when a reader offers to lend a book of their own. */
export const bookOffered = (input: { offer: OfferFacts; reader: Person }) =>
  compose({
    kind: 'book-offered',
    subject: `${input.reader.name} would like to lend ${input.offer.title}`,
    heading: `${input.reader.name} would like to lend a book`,
    body: [
      'They have offered a book of their own to the club. Put it on the shelf, or tell them why not.',
    ],
    facts: [
      ['Book', bookLine(input.offer)],
      ['City', input.offer.city],
      ['Lend it for', days(input.offer.borrowDays)],
      ...(input.offer.contact
        ? ([['Contact', input.offer.contact]] satisfies [string, string][])
        : []),
      ['Reader', `${input.reader.name}, ${input.reader.email}`],
    ],
    quote: input.offer.readerNote
      ? { from: input.reader.name, text: input.offer.readerNote }
      : undefined,
    action: { label: 'Answer this offer', path: '/manage/requests#offers' },
    alert: true,
  });

/** To the reader, once a librarian has put their book on the shelf. */
export const offerListed = (input: {
  book: Pick<BookFacts, 'title' | 'author' | 'cityName'> & {
    id: number;
    borrowDays: number;
  };
  reader: Person;
  librarianName: string;
}) =>
  compose({
    kind: 'offer-listed',
    subject: `${input.book.title} is on the shelf`,
    heading: `Thank you, ${firstName(input.reader.name)}`,
    body: [
      `${input.librarianName} has put ${bookLine(input.book)} on the shelf in ${input.book.cityName}. Readers there can now ask to borrow it, for up to ${days(input.book.borrowDays)} at a time.`,
      'When a librarian lends it, the borrower is given the contact details on the book, so they can arrange to collect it from you.',
    ],
    action: { label: 'See your book', path: `/books/${input.book.id}` },
  });

/** To the reader, when a librarian cannot take their book. */
export const offerDeclined = (input: {
  offer: Pick<OfferFacts, 'title' | 'author'>;
  reader: Person;
  librarianNote: string | null;
  librarianName: string;
}) =>
  compose({
    kind: 'offer-declined',
    subject: `About the book you offered, ${input.offer.title}`,
    heading: `We cannot put ${input.offer.title} on the shelf`,
    body: [
      `Thank you for offering ${bookLine(input.offer)}, ${firstName(input.reader.name)}. A librarian could not add it to the shelves this time.`,
    ],
    quote: input.librarianNote
      ? { from: input.librarianName, text: input.librarianNote }
      : undefined,
    action: YOUR_BOOKS,
  });

/* ---------------------------------------------------------------- */
/* Follow-ups                                                        */
/* ---------------------------------------------------------------- */

interface LoanFacts {
  book: BookFacts;
  reader: Person;
  dueAt: Date;
  /** The day they have asked to keep it until, if nobody has answered yet. */
  askedUntil: Date | null;
}

const ifTheyNeedLonger = ({ askedUntil }: LoanFacts) =>
  askedUntil
    ? `You have asked to keep it until ${longDate(askedUntil)}. No librarian has answered that yet, so the date is still the same.`
    : 'If you need it for longer, you can ask for more time under "My requests".';

const ifTheyAskedForMore = ({ askedUntil }: LoanFacts) =>
  askedUntil
    ? [
        `They have asked to keep it until ${longDate(askedUntil)}, and are waiting for an answer.`,
      ]
    : [];

export const dueSoonReader = (input: LoanFacts) =>
  compose({
    kind: 'due-soon-reader',
    subject: `${input.book.title} is due back on ${longDate(input.dueAt)}`,
    heading: `${input.book.title} is due back soon`,
    body: [
      `Hello ${firstName(input.reader.name)}, please arrange with ${input.book.ownerName} to return it by ${longDate(input.dueAt)}.`,
      ifTheyNeedLonger(input),
    ],
    facts: contactOnly(input.book),
    action: YOUR_BOOKS,
  });

export const dueSoonLibrarian = (input: LoanFacts) =>
  compose({
    kind: 'due-soon-librarian',
    subject: `${input.book.title} is due back on ${longDate(input.dueAt)}`,
    heading: `${input.book.title} is due back soon`,
    body: [
      `${input.reader.name} has it until ${longDate(input.dueAt)}. We have reminded them too.`,
      ...ifTheyAskedForMore(input),
    ],
    facts: [
      ['Reader', `${input.reader.name}, ${input.reader.email}`],
      ['Owner', input.book.ownerName],
    ],
    action: { label: 'See books on loan', path: '/manage/loans' },
    alert: true,
  });

export const overdueReader = (input: LoanFacts & { daysLate: number }) =>
  compose({
    kind: 'overdue-reader',
    subject: `Overdue: please return ${input.book.title}`,
    heading: `${input.book.title} is overdue`,
    body: [
      `Hello ${firstName(input.reader.name)}, this was due on ${longDate(input.dueAt)}, ${days(input.daysLate)} ago. Please return it to ${input.book.ownerName}.`,
      'If you have given it back already, say so under "My requests" and a librarian will check.',
      ifTheyNeedLonger(input),
    ],
    facts: contactOnly(input.book),
    action: YOUR_BOOKS,
  });

export const overdueLibrarian = (input: LoanFacts & { daysLate: number }) =>
  compose({
    kind: 'overdue-librarian',
    subject: `Overdue: ${input.book.title}, with ${input.reader.name}`,
    heading: `${input.book.title} has not come back`,
    body: [
      `It was due on ${longDate(input.dueAt)}, ${days(input.daysLate)} ago. We have emailed ${input.reader.name}. If it is already back, mark it returned.`,
      ...ifTheyAskedForMore(input),
    ],
    facts: [
      ['Reader', `${input.reader.name}, ${input.reader.email}`],
      ['Owner', input.book.ownerName],
    ],
    action: { label: 'See books on loan', path: '/manage/loans' },
    alert: true,
  });

export interface WaitingRequest {
  title: string;
  readerName: string;
  /**
   * What they are waiting for: the book, more time with a book they have, a
   * librarian to confirm that a book they gave back is back, or an answer to
   * their offer of a book of their own.
   */
  kind: 'book' | 'more-time' | 'given-back' | 'offer';
  waitingDays: number;
}

const SAID_TODAY = {
  book: 'asked today',
  'more-time': 'asked today',
  'given-back': 'told us today',
  offer: 'offered today',
};

const waitingLine = ({
  title,
  readerName,
  kind,
  waitingDays,
}: WaitingRequest) =>
  [
    {
      book: `${title}, for ${readerName}`,
      'more-time': `More time with ${title}, for ${readerName}`,
      'given-back': `Confirm ${title} is back from ${readerName}`,
      offer: `${title}, offered by ${readerName}`,
    }[kind],
    waitingDays < 1 ? SAID_TODAY[kind] : `waiting ${days(waitingDays)}`,
  ].join(', ');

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

/* ---------------------------------------------------------------- */
/* Help                                                              */
/* ---------------------------------------------------------------- */

/** To librarians, when the bot could not answer a reader. */
export const questionWaiting = (input: {
  reader: Person;
  /** Null for a voice note. */
  text: string | null;
  chatId: number;
}) =>
  compose({
    kind: 'question-waiting',
    subject: `${input.reader.name} has a question`,
    heading: `${input.reader.name} has a question for a librarian`,
    body: [
      input.text
        ? 'The help bot had no answer to this, so they are waiting for one of you.'
        : 'They sent a voice note, which the help bot cannot answer. Open the chat to listen to it.',
    ],
    quote: input.text
      ? { from: input.reader.name, text: input.text }
      : undefined,
    action: { label: 'Answer them', path: `/manage/help/${input.chatId}` },
    closing:
      'The chat shows if another librarian is already looking at it or typing.',
    alert: true,
  });

/** To the reader, when a librarian answers while they are away. */
export const questionAnswered = (input: {
  reader: Person;
  librarianName: string;
  text: string | null;
}) =>
  compose({
    kind: 'question-answered',
    subject: 'A librarian answered your question',
    heading: `${firstName(input.reader.name)}, you have an answer`,
    body: [
      input.text
        ? `${input.librarianName} wrote back about your question.`
        : `${input.librarianName} sent you a voice note about your question.`,
    ],
    quote: input.text
      ? { from: input.librarianName, text: input.text }
      : undefined,
    action: { label: 'Open the chat', path: '/help#chat' },
  });
