import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', ['admin', 'librarian', 'reader']);
export const bookStatus = pgEnum('book_status', [
  'available',
  'requested',
  'lent',
]);
export const requestStatus = pgEnum('request_status', [
  'pending',
  'lent',
  'declined',
  // Someone who asked earlier got the book.
  'passed_over',
  'cancelled',
  'returned',
]);
export const extensionStatus = pgEnum('extension_status', [
  'pending',
  'granted',
  'declined',
]);
export const givenBackStatus = pgEnum('given_back_status', [
  'pending',
  'confirmed',
  'declined',
]);
export const offerStatus = pgEnum('book_offer_status', [
  'pending',
  // A librarian put it on the shelf.
  'listed',
  'declined',
]);
export const reminderFrequency = pgEnum('reminder_frequency', [
  'weekly',
  'weekend',
  'weekday',
  'monthday',
]);
export const emailStatus = pgEnum('email_status', [
  'sending',
  'sent',
  'failed',
  'skipped',
]);
export const gender = pgEnum('gender', ['woman', 'man', 'non_binary', 'other']);

const at = (name: string) => timestamp(name, { withTimezone: true });

/** Cities. Books live in one, readers live in one. */
export const location = pgTable('location', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  name: text('name').notNull(),
  // Lower-case, spaces collapsed: "Lahore", "lahore " and "LAHORE" are one city.
  slug: text('slug').notNull().unique(),
  createdAt: at('created_at').notNull().defaultNow(),
});

/* ------------------------------------------------------------------ */
/* Better Auth owns the shape of the next six tables.                  */
/* ------------------------------------------------------------------ */

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: at('created_at').notNull().defaultNow(),
  updatedAt: at('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  role: userRole('role').notNull().default('reader'),
  locationId: integer('location_id').references(() => location.id),
  notificationsSeenAt: at('notifications_seen_at').notNull().defaultNow(),
  // Set while an admin keeps them out. They cannot sign in until it is cleared.
  haltedAt: at('halted_at'),
});

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: at('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (table) => [index('session_user_idx').on(table.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: at('access_token_expires_at'),
    refreshTokenExpiresAt: at('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index('account_user_idx').on(table.userId)],
);

export const verification = pgTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: at('expires_at').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)],
);

export const rateLimit = pgTable('rate_limit', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

export const ssoProvider = pgTable('sso_provider', {
  id: text('id').primaryKey(),
  issuer: text('issuer').notNull(),
  oidcConfig: text('oidc_config'),
  samlConfig: text('saml_config'),
  userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
  providerId: text('provider_id').notNull().unique(),
  organizationId: text('organization_id'),
  domain: text('domain').notNull(),
});

/* ------------------------------------------------------------------ */
/* The library.                                                        */
/* ------------------------------------------------------------------ */

/** What people choose to say about themselves. No row means nothing so far. */
export const profile = pgTable('profile', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  photoKey: text('photo_key'),
  // A few words of their own, shown beside their name.
  tag: text('tag'),
  bio: text('bio'),
  reads: text('reads'),
  occupation: text('occupation'),
  phone: text('phone'),
  address: text('address'),
  // These two are only ever shown to the person themselves.
  gender: gender('gender'),
  birthDate: date('birth_date'),
  // When their Google account first filled in the blanks. It does that once, so
  // that something they take out afterwards stays out.
  googleReadAt: at('google_read_at'),
});

export const book = pgTable(
  'book',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    title: text('title').notNull(),
    author: text('author'),
    coverKey: text('cover_key'),
    borrowDays: smallint('borrow_days').notNull().default(30),
    ownerName: text('owner_name').notNull(),
    // Shown only to the reader who has been lent the book, and to librarians.
    ownerContact: text('owner_contact'),
    locationId: integer('location_id')
      .notNull()
      .references(() => location.id),
    status: bookStatus('status').notNull().default('available'),
    addedBy: text('added_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at')
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    // Kept off the shelves for now. Loans and requests it already has carry on.
    hiddenAt: at('hidden_at'),
    // Removed books keep their row so old requests still make sense.
    removedAt: at('removed_at'),
  },
  (table) => [
    index('book_location_idx')
      .on(table.locationId, table.title)
      .where(sql`${table.removedAt} is null`),
    check('book_borrow_days_check', sql`${table.borrowDays} between 1 and 365`),
  ],
);

export const borrowRequest = pgTable(
  'borrow_request',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    bookId: integer('book_id')
      .notNull()
      .references(() => book.id),
    // Null once they have been removed from the club. Only books they brought
    // back are kept then, for the book's own history.
    readerId: text('reader_id').references(() => user.id, {
      onDelete: 'set null',
    }),
    status: requestStatus('status').notNull().default('pending'),
    requestedDays: smallint('requested_days').notNull(),
    readerNote: text('reader_note'),
    createdAt: at('created_at').notNull().defaultNow(),
    respondedAt: at('responded_at'),
    respondedBy: text('responded_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    librarianNote: text('librarian_note'),
    dueAt: at('due_at'),
    returnedAt: at('returned_at'),
  },
  (table) => [
    index('borrow_request_queue_idx').on(
      table.bookId,
      table.status,
      table.createdAt,
      table.id,
    ),
    index('borrow_request_reader_idx').on(table.readerId, table.createdAt),
    index('borrow_request_due_idx')
      .on(table.dueAt)
      .where(sql`${table.status} = 'lent'`),
    // A reader waits in a book's queue once.
    uniqueIndex('borrow_request_one_pending_idx')
      .on(table.bookId, table.readerId)
      .where(sql`${table.status} = 'pending'`),
    // A book is with one reader at a time.
    uniqueIndex('borrow_request_one_loan_idx')
      .on(table.bookId)
      .where(sql`${table.status} = 'lent'`),
    check(
      'borrow_request_days_check',
      sql`${table.requestedDays} between 1 and 365`,
    ),
  ],
);

/** A reader asking to keep a book past its date. The last one is what counts. */
export const loanExtension = pgTable(
  'loan_extension',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    requestId: integer('request_id')
      .notNull()
      .references(() => borrowRequest.id, { onDelete: 'cascade' }),
    status: extensionStatus('status').notNull().default('pending'),
    // The date they would like. A librarian can settle on another.
    until: at('until').notNull(),
    readerNote: text('reader_note'),
    createdAt: at('created_at').notNull().defaultNow(),
    respondedAt: at('responded_at'),
    respondedBy: text('responded_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    librarianNote: text('librarian_note'),
    // The date it had before, once more time is given.
    previousDueAt: at('previous_due_at'),
  },
  (table) => [
    index('loan_extension_request_idx').on(table.requestId, table.id),
    // One question at a time.
    uniqueIndex('loan_extension_one_pending_idx')
      .on(table.requestId)
      .where(sql`${table.status} = 'pending'`),
  ],
);

/**
 * A reader saying they have given a book back to its owner. It stays with
 * them until a librarian confirms it, or says it is not back yet.
 */
export const givenBack = pgTable(
  'given_back',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    requestId: integer('request_id')
      .notNull()
      .references(() => borrowRequest.id, { onDelete: 'cascade' }),
    status: givenBackStatus('status').notNull().default('pending'),
    // The day they say it went back. The librarian can settle on another.
    backOn: date('back_on').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    respondedAt: at('responded_at'),
    respondedBy: text('responded_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    librarianNote: text('librarian_note'),
  },
  (table) => [
    index('given_back_request_idx').on(table.requestId, table.id),
    // One at a time.
    uniqueIndex('given_back_one_pending_idx')
      .on(table.requestId)
      .where(sql`${table.status} = 'pending'`),
  ],
);

/** Readers who want to hear when a book is free again. They are told once. */
export const bookWatch = pgTable(
  'book_watch',
  {
    bookId: integer('book_id')
      .notNull()
      .references(() => book.id, { onDelete: 'cascade' }),
    readerId: text('reader_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: at('created_at').notNull().defaultNow(),
    toldAt: at('told_at'),
  },
  (table) => [
    primaryKey({ columns: [table.bookId, table.readerId] }),
    index('book_watch_reader_idx').on(table.readerId),
  ],
);

/**
 * A reader asking for a book of their own to be lent through the club. Any
 * librarian can put it on the shelf, through the usual book form, or decline
 * it. The reader can take it back until then.
 */
export const bookOffer = pgTable(
  'book_offer',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    readerId: text('reader_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    author: text('author'),
    // As they typed it. A librarian settles on the city when listing it.
    city: text('city').notNull(),
    // How a borrower can reach them, if they said.
    contact: text('contact'),
    borrowDays: smallint('borrow_days').notNull().default(30),
    readerNote: text('reader_note'),
    status: offerStatus('status').notNull().default('pending'),
    createdAt: at('created_at').notNull().defaultNow(),
    respondedAt: at('responded_at'),
    respondedBy: text('responded_by').references(() => user.id, {
      onDelete: 'set null',
    }),
    librarianNote: text('librarian_note'),
    // The book it became. Books are never deleted, only marked removed.
    bookId: integer('book_id').references(() => book.id),
  },
  (table) => [
    index('book_offer_reader_idx').on(table.readerId, table.createdAt),
    index('book_offer_pending_idx')
      .on(table.createdAt)
      .where(sql`${table.status} = 'pending'`),
    check(
      'book_offer_borrow_days_check',
      sql`${table.borrowDays} between 1 and 365`,
    ),
  ],
);

/**
 * Which emails a librarian wants. They are all on until someone turns them off,
 * so no row means the defaults below. Readers have no settings: they always get
 * the emails about their own books.
 */
export const alertSettings = pgTable('alert_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  // The main switch. The rest are kept for when it goes back on.
  enabled: boolean('enabled').notNull().default(true),
  newRequests: boolean('new_requests').notNull().default(true),
  dailyUnanswered: boolean('daily_unanswered').notNull().default(true),
  loans: boolean('loans').notNull().default(true),
  // Only admins are sent this one.
  newBooks: boolean('new_books').notNull().default(true),
  reminderEnabled: boolean('reminder_enabled').notNull().default(true),
  reminderFrequency: reminderFrequency('reminder_frequency')
    .notNull()
    .default('weekday'),
  // 1 is Monday, 7 is Sunday.
  reminderWeekday: smallint('reminder_weekday').notNull().default(1),
  reminderMonthday: smallint('reminder_monthday').notNull().default(1),
  // Weekly reminders count seven days from here.
  reminderSince: date('reminder_since'),
  lastReminderOn: date('last_reminder_on'),
  lastDailyAt: at('last_daily_at'),
});

/** What was sent to whom. dedupeKey stops a scheduled email going out twice. */
export const emailLog = pgTable(
  'email_log',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    kind: text('kind').notNull(),
    toEmail: text('to_email').notNull(),
    subject: text('subject').notNull(),
    dedupeKey: text('dedupe_key').unique(),
    status: emailStatus('status').notNull().default('sending'),
    error: text('error'),
    createdAt: at('created_at').notNull().defaultNow(),
    sentAt: at('sent_at'),
  },
  (table) => [index('email_log_created_idx').on(table.createdAt)],
);

export type UserRow = typeof user.$inferSelect;
export type BookRow = typeof book.$inferSelect;
export type BorrowRequestRow = typeof borrowRequest.$inferSelect;
export type AlertSettingsRow = typeof alertSettings.$inferSelect;
export type BookOfferRow = typeof bookOffer.$inferSelect;
