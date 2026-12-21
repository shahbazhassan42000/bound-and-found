/*
 * What the API sends and the site receives. Types only, and no imports, so
 * apps/web can use this file directly without a build step.
 */

export type Role = 'admin' | 'librarian' | 'reader';

export type BookStatus = 'available' | 'requested' | 'lent';

export type RequestStatus =
  | 'pending'
  | 'lent'
  | 'declined'
  | 'passed_over'
  | 'cancelled'
  | 'returned';

export type ReminderFrequency = 'weekly' | 'weekend' | 'weekday' | 'monthday';

export type Gender = 'woman' | 'man' | 'non_binary' | 'other';

export interface City {
  id: number;
  name: string;
}

export interface CityWithBooks extends City {
  bookCount: number;
}

export interface Me {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  role: Role;
  city: City | null;
  /** False for people who only ever sign in through Google or SAML. */
  hasPassword: boolean;
}

/** Someone's profile, as librarians see it. They need not fill any of it in. */
export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  cityName: string | null;
  joinedAt: string;
  photoUrl: string | null;
  /** A few words of their own, shown beside their name. */
  tag: string | null;
  bio: string | null;
  /** What they like to read. */
  reads: string | null;
  occupation: string | null;
  phone: string | null;
  address: string | null;
}

/** Your own profile, with the parts that nobody else is shown. */
export interface MyProfile extends Member {
  gender: Gender | null;
  /** YYYY-MM-DD */
  birthDate: string | null;
  age: number | null;
}

export interface SignInOptions {
  google: boolean;
  sso: boolean;
}

/** A book as a reader sees it in the catalogue. */
export interface CatalogueBook {
  id: number;
  title: string;
  author: string | null;
  coverUrl: string | null;
  borrowDays: number;
  ownerName: string;
  city: City;
  status: BookStatus;
  /** This reader's open request or loan for the book, if any. */
  myRequest: { id: number; status: 'pending' | 'lent' } | null;
}

/** A book as a librarian sees it. */
export interface ManagedBook {
  id: number;
  title: string;
  author: string | null;
  coverUrl: string | null;
  borrowDays: number;
  ownerName: string;
  ownerContact: string | null;
  city: City;
  status: BookStatus;
  waiting: number;
  loan: {
    requestId: number;
    readerName: string;
    dueAt: string;
    overdue: boolean;
  } | null;
}

export interface Page<T> {
  items: T[];
  total: number;
}

interface RequestBook {
  id: number;
  title: string;
  author: string | null;
  coverUrl: string | null;
  ownerName: string;
  cityName: string;
}

/** A borrowing request on the reader's own profile. */
export interface MyRequest {
  id: number;
  status: RequestStatus;
  book: RequestBook;
  requestedDays: number;
  readerNote: string | null;
  createdAt: string;
  respondedAt: string | null;
  librarianNote: string | null;
  dueAt: string | null;
  returnedAt: string | null;
  overdue: boolean;
  /** Place in the queue while pending. 1 is next. */
  position: number | null;
  /** How to reach the owner. Only while the book is on loan to this reader. */
  ownerContact: string | null;
}

/** A borrowing request on the librarians' side. */
export interface ManagedRequest {
  id: number;
  status: RequestStatus;
  book: RequestBook & { ownerContact: string | null; borrowDays: number };
  reader: {
    id: string;
    name: string;
    email: string;
    tag: string | null;
    cityName: string | null;
  };
  requestedDays: number;
  readerNote: string | null;
  createdAt: string;
  respondedAt: string | null;
  respondedByName: string | null;
  librarianNote: string | null;
  dueAt: string | null;
  returnedAt: string | null;
  overdue: boolean;
  /** Place in the queue while pending. Only 1 can be accepted. */
  position: number | null;
  queueLength: number | null;
}

export interface RequestCounts {
  pending: number;
  lent: number;
  overdue: number;
}

export interface NotificationFeed {
  unread: number;
  /** Librarians get requests waiting for an answer, longest wait first. */
  managed: ManagedRequest[];
  /** Readers get their open requests and recent answers, newest first. */
  mine: (MyRequest & { unread: boolean })[];
}

/** A librarian's own choices. Everything is on to begin with. */
export interface AlertSettings {
  /** The main switch. Off stops every email below. */
  enabled: boolean;
  newRequests: boolean;
  dailyUnanswered: boolean;
  /** Books they lent: when it happens, when one is due, and when it is late. */
  loans: boolean;
  reminderEnabled: boolean;
  reminderFrequency: ReminderFrequency;
  /** 1 is Monday, 7 is Sunday. */
  reminderWeekday: number;
  reminderMonthday: number;
}

export interface CoverSuggestion {
  id: string;
  source: 'Open Library' | 'Apple Books' | 'Google Books';
  title: string;
  author: string | null;
  thumbnailUrl: string;
  imageUrl: string;
}

export interface Librarian {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'librarian';
  tag: string | null;
  /** Invited until they set a password. */
  status: 'active' | 'invited';
  createdAt: string;
}

export interface LibrarianInvite {
  librarian: Librarian;
  /** One-time link to set a password. Null when they already had an account. */
  inviteUrl: string | null;
  emailed: boolean;
}

export interface SamlProvider {
  id: string;
  /** Email domains it may sign in, separated by commas. */
  domain: string;
  /** Where people are sent to sign in. */
  entryPoint: string | null;
  acsUrl: string;
  metadataUrl: string;
}

/** What an identity provider needs from us, and the ones already set up. */
export interface SamlSetup {
  entityId: string;
  /** A provider's own address is this plus its short name. */
  acsUrlBase: string;
  providers: SamlProvider[];
}
