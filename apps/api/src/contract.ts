/*
 * What the API sends and the site receives. Types only, and no imports, so
 * apps/web can use this file directly without a build step.
 */

export type Role = 'admin' | 'librarian' | 'reader';

export type BookStatus = 'available' | 'requested' | 'lent';

export type RequestStatus =
  'pending' | 'lent' | 'declined' | 'passed_over' | 'cancelled' | 'returned';

export type MoreTimeStatus = 'pending' | 'granted' | 'declined';

export type GivenBackStatus = 'pending' | 'confirmed' | 'declined';

/** `listed` offers are books on the shelf now. */
export type OfferStatus = 'pending' | 'listed' | 'declined';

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
  photoUrl: string | null;
  /** False for people who only ever sign in through Google or SAML. */
  hasPassword: boolean;
  /** They can sign in with Google. */
  hasGoogle: boolean;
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
  returns: ReturnRecord;
}

/** How someone has done with the books they borrowed. */
export interface ReturnRecord {
  /** Books they have brought back. */
  returned: number;
  /** How many of those came back after the day they were due. */
  late: number;
  /** Books they should have brought back by now. */
  overdue: number;
  /** The late ones, newest first. Older ones are counted but not listed. */
  lateReturns: LateReturn[];
}

export interface LateReturn {
  requestId: number;
  title: string;
  returnedAt: string;
  daysLate: number;
}

/** Your own profile, with the parts that nobody else is shown. */
export interface MyProfile extends Member {
  gender: Gender | null;
  /** YYYY-MM-DD */
  birthDate: string | null;
  age: number | null;
}

/** What a Google account can fill in on someone's profile. */
export type GoogleDetail =
  'photo' | 'phone' | 'address' | 'occupation' | 'bio' | 'gender' | 'birthDate';

/** What was blank on their profile, and came from Google just now. */
export interface FilledIn {
  added: GoogleDetail[];
}

export interface SignInOptions {
  google: boolean;
  /** What to ask Google for, so that it can fill in someone's profile. */
  googleDetails: string[];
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
  /** This reader has asked to be told when it is back. */
  watching: boolean;
}

/** One book's own page, with when it was out before. Never with whom. */
export interface BookPage extends CatalogueBook {
  /** The reader offered it to the club: it is their own book. */
  yours: boolean;
  timesLent: number;
  /** The last few times, newest first. */
  outings: Outing[];
}

export interface Outing {
  lentAt: string;
  /** Null while it is still out. */
  returnedAt: string | null;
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
  /** Kept off the shelves, so readers cannot find it or ask for it. */
  hidden: boolean;
  waiting: number;
  loan: {
    requestId: number;
    reader: PersonName;
    dueAt: string;
    overdue: boolean;
  } | null;
  addedAt: string;
  /** Null if they have left since. */
  addedByName: string | null;
}

interface PersonName {
  id: string;
  name: string;
}

/** A book that was lent, and how that went. */
export interface Loan {
  requestId: number;
  book: {
    id: number;
    title: string;
    author: string | null;
    coverUrl: string | null;
  };
  /** Null once they have been removed from the club. */
  reader: PersonName | null;
  lentAt: string;
  lentByName: string | null;
  dueAt: string;
  /** Null while it is still out. */
  returnedAt: string | null;
  /** How many days past its date it came back, or is by now. */
  daysLate: number;
}

/** Someone who borrows, as the desk's list of readers shows them. */
export interface ReaderSummary extends PersonName {
  email: string;
  role: Role;
  photoUrl: string | null;
  tag: string | null;
  cityName: string | null;
  /** An admin is keeping them out for now. */
  onHold: boolean;
  /** Every book they have been lent, with the ones they have now. */
  borrowed: number;
  /** Requests of theirs that nobody has answered. */
  waiting: number;
  /** The books they have now. The first is due first. */
  loans: {
    requestId: number;
    bookId: number;
    title: string;
    dueAt: string;
    overdue: boolean;
  }[];
}

/**
 * Invited people have not chosen a password yet. Unconfirmed ones joined by
 * themselves, and have not opened the link that shows the address is theirs.
 */
export type AccountStatus = 'active' | 'on_hold' | 'invited' | 'unconfirmed';

/** Anyone with an account, as admins see them. */
export interface UserAccount extends PersonName {
  email: string;
  role: Role;
  photoUrl: string | null;
  tag: string | null;
  cityName: string | null;
  joinedAt: string;
  status: AccountStatus;
  /** Books they have now. Nobody can be removed while they have one. */
  booksOut: number;
}

/** A one-time link for someone to choose a password with. */
export interface PasswordLink {
  user: UserAccount;
  url: string;
  emailed: boolean;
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

/** A reader asking to keep a book past the day it is due. */
export interface MoreTime {
  status: MoreTimeStatus;
  /** The day they asked for. What they were given is the loan's own date. */
  until: string;
  readerNote: string | null;
  askedAt: string;
  answeredAt: string | null;
  librarianNote: string | null;
}

/**
 * A reader saying they have given a book back to its owner. It stays with them
 * until a librarian confirms it, or says it is not back yet.
 */
export interface GivenBack {
  status: GivenBackStatus;
  /** The day they say it went back, written YYYY-MM-DD. */
  on: string;
  saidAt: string;
  answeredAt: string | null;
  librarianNote: string | null;
}

/** A borrowing request on the reader's own profile. */
export interface MyRequest {
  id: number;
  status: RequestStatus;
  /** `listed` books are still on the shelves in the reader's city. */
  book: RequestBook & { listed: boolean };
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
  /** The last time they asked to keep it longer, if they have. */
  moreTime: MoreTime | null;
  /** The last time they said they gave it back, if they have. */
  givenBack: GivenBack | null;
}

/** A book that a reader asked to hear about. */
export interface WatchedBook {
  book: RequestBook;
  /** When they were told it is back. Null while it is still out. */
  toldAt: string | null;
}

/** A borrowing request on the librarians' side. */
export interface ManagedRequest {
  id: number;
  status: RequestStatus;
  book: RequestBook & {
    ownerContact: string | null;
    borrowDays: number;
    hidden: boolean;
  };
  reader: PersonName & {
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
  /** The last time the reader asked to keep it longer, if they have. */
  moreTime: MoreTime | null;
  /** The last time the reader said they gave it back, if they have. */
  givenBack: GivenBack | null;
  /** The day it was due at first, if it has been given more time since. */
  firstDueAt: string | null;
  /** Readers who will be told when it is back, while it is on loan. */
  watchers: number;
}

/** A request that is over. Whoever made it may have been removed since. */
export interface PastRequest extends Omit<ManagedRequest, 'reader'> {
  reader: ManagedRequest['reader'] | null;
}

/**
 * A reader asking for a book of their own to be lent through the club. A
 * librarian puts it on the shelf or declines it.
 */
export interface BookOffer {
  id: number;
  status: OfferStatus;
  title: string;
  author: string | null;
  /** The city the book is in, as the reader wrote it. */
  city: string;
  /** How a borrower can reach them, if they said. */
  contact: string | null;
  borrowDays: number;
  readerNote: string | null;
  offeredAt: string;
  answeredAt: string | null;
  librarianNote: string | null;
  /** The book it became, once it is on the shelf. */
  book: { id: number; coverUrl: string | null; removed: boolean } | null;
}

/** An offer on the librarians' side. */
export interface ManagedOffer extends BookOffer {
  reader: ManagedRequest['reader'];
  /** Who answered it. Null while it waits, or if they have left since. */
  answeredByName: string | null;
}

export interface RequestCounts {
  /**
   * Requests for a book or for more time with one, and books readers say are
   * back, without an answer.
   */
  pending: number;
  lent: number;
  overdue: number;
  /** Books readers have offered to lend, without an answer. */
  offers: number;
}

export interface NotificationFeed {
  unread: number;
  /** At the desk: requests waiting for an answer, longest wait first. */
  managed: ManagedRequest[];
  /** At the desk: books readers would like to lend, longest wait first. */
  offered: ManagedOffer[];
  /** For a reader: their open requests and recent answers, newest first. */
  mine: (MyRequest & { unread: boolean })[];
  /** Books they asked to hear about that are back on the shelf. */
  back: (WatchedBook & { unread: boolean })[];
  /** Books of their own they offered, waiting or recently answered. */
  offers: (BookOffer & { unread: boolean })[];
}

/** A librarian's own choices. Everything is on to begin with. */
export interface AlertSettings {
  /** The main switch. Off stops every email below. */
  enabled: boolean;
  newRequests: boolean;
  dailyUnanswered: boolean;
  /** Books they lent: when it happens, when one is due, and when it is late. */
  loans: boolean;
  /** A librarian added a book. Only admins are sent this one. */
  newBooks: boolean;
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
  status: AccountStatus;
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
