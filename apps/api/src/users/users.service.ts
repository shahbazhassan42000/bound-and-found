import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  ne,
  not,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { createPasswordLink } from '../auth/password-links.js';
import { ownerId } from '../books/owners.js';
import type { SessionUser } from '../common/access.js';
import { accountStatus, hasJoined } from '../common/accounts.js';
import { contains } from '../common/search.js';
import { env } from '../config/env.js';
import type { Page, PasswordLink, UserAccount } from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  book,
  bookWatch,
  borrowRequest,
  emailLog,
  givenBack,
  loanExtension,
  loanPhoto,
  loanReview,
  location,
  profile,
  session,
  user,
  verification,
} from '../database/schema.js';
import { voiceKeysOf } from '../help/chats.service.js';
import { LocationsService } from '../locations/locations.service.js';
import { Mailer } from '../mail/mailer.js';
import {
  librarianInvite,
  passwordLink,
  readerInvite,
} from '../mail/templates.js';
import { PictureStorage, pictureUrl } from '../pictures/picture-storage.js';
import { lockBook, refreshStatus } from '../requests/book-queue.js';
import type { AddReaderForm, UsersQuery } from './users.schema.js';

const PAGE_SIZE = 30;

const SHOWN = {
  readers: eq(user.role, 'reader'),
  librarians: ne(user.role, 'reader'),
  on_hold: isNotNull(user.haltedAt),
  not_joined: and(
    isNull(user.haltedAt),
    or(not(hasJoined), eq(user.emailVerified, false)),
  ),
};

@Injectable()
export class UsersService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly locations: LocationsService,
    private readonly mailer: Mailer,
    private readonly pictures: PictureStorage,
  ) {}

  async list({ q, show, page }: UsersQuery): Promise<Page<UserAccount>> {
    const where = and(
      show && SHOWN[show],
      q
        ? or(ilike(user.name, contains(q)), ilike(user.email, contains(q)))
        : undefined,
    );
    const [rows, total] = await Promise.all([
      this.rows(where)
        .orderBy(asc(sql`lower(${user.name})`), asc(user.id))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE),
      this.db.$count(user, where),
    ]);
    return { items: rows.map(toUserAccount), total };
  }

  /** The admin knows them, so they only have to choose a password. */
  async addReader(form: AddReaderForm): Promise<PasswordLink> {
    const { id: locationId } = await this.locations.findOrCreate(form.city);
    const [added] = await this.db
      .insert(user)
      .values({
        id: randomUUID(),
        name: form.name,
        email: form.email,
        role: 'reader',
        locationId,
      })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id });
    if (!added) {
      throw new ConflictException({
        statusCode: 409,
        message: 'Someone with that email already has an account',
        fields: { email: 'Someone with that email already has an account' },
      });
    }
    return this.sendPasswordLink(added.id);
  }

  /** A new password, for someone who has lost theirs or never chose one. */
  async sendPasswordLink(id: string): Promise<PasswordLink> {
    const person = await this.one(id);
    if (person.status === 'on_hold') {
      throw new ConflictException(
        'They are on hold, so a new password would not let them in. Let them back in first.',
      );
    }
    const { token, path } = await createPasswordLink(this.db, id);
    const letter =
      person.status !== 'invited'
        ? passwordLink
        : person.role === 'librarian'
          ? librarianInvite
          : readerInvite;
    // Waits for the mail server, so the page can say whether it went out.
    const outcome = await this.mailer.send(person.email, letter(person, token));
    return {
      user: person,
      url: `${env.appUrl}${path}`,
      emailed: outcome === 'sent',
    };
  }

  /**
   * Signs someone out and keeps them out. What they were waiting for goes to
   * the next reader. Books they have stay theirs to bring back.
   */
  async hold(admin: SessionUser, id: string): Promise<UserAccount> {
    await this.db.transaction(async (tx) => {
      const { books } = await this.lockWithBooks(tx, id);
      await tx
        .update(borrowRequest)
        .set({
          status: 'declined',
          respondedAt: new Date(),
          respondedBy: admin.id,
          librarianNote: 'Your account was put on hold.',
        })
        .where(
          and(
            eq(borrowRequest.readerId, id),
            eq(borrowRequest.status, 'pending'),
          ),
        );
      await tx
        .delete(loanExtension)
        .where(
          and(
            eq(loanExtension.status, 'pending'),
            inArray(loanExtension.requestId, this.requestsOf(tx, id)),
          ),
        );
      await tx.delete(bookWatch).where(eq(bookWatch.readerId, id));
      await tx.delete(session).where(eq(session.userId, id));
      await tx
        .update(user)
        .set({ haltedAt: new Date() })
        .where(and(eq(user.id, id), isNull(user.haltedAt)));
      for (const bookId of books) await refreshStatus(tx, bookId);
    });
    return this.one(id);
  }

  async release(id: string): Promise<UserAccount> {
    await this.one(id);
    await this.db.update(user).set({ haltedAt: null }).where(eq(user.id, id));
    return this.one(id);
  }

  /**
   * Deletes someone for good, with everything they told us. A book's history
   * still says when it was lent and returned, but no longer to whom.
   */
  async remove(id: string): Promise<void> {
    const pictures = await this.db.transaction(async (tx) => {
      const { person, books, hasBook } = await this.lockWithBooks(tx, id);
      if (hasBook) {
        throw new ConflictException(
          'They still have a book. Mark it returned before you remove them.',
        );
      }
      await tx
        .delete(borrowRequest)
        .where(
          and(
            eq(borrowRequest.readerId, id),
            ne(borrowRequest.status, 'returned'),
          ),
        );
      // Notes were between two people, and one of them is leaving.
      await tx
        .delete(loanExtension)
        .where(inArray(loanExtension.requestId, this.requestsOf(tx, id)));
      await tx
        .delete(givenBack)
        .where(inArray(givenBack.requestId, this.requestsOf(tx, id)));
      await tx
        .update(loanReview)
        .set({ note: null, settledNote: null, ownerNote: null })
        .where(inArray(loanReview.requestId, this.requestsOf(tx, id)));
      // What they said as the owner of a book that someone else borrowed.
      await tx
        .update(loanReview)
        .set({ ownerNote: null })
        .where(
          inArray(
            loanReview.requestId,
            tx
              .select({ id: borrowRequest.id })
              .from(borrowRequest)
              .innerJoin(book, eq(book.id, borrowRequest.bookId))
              .where(sql`${ownerId} = ${id}`),
          ),
        );
      await tx
        .update(borrowRequest)
        .set({ readerNote: null, librarianNote: null })
        .where(eq(borrowRequest.readerId, id));
      const photos = await tx
        .delete(loanPhoto)
        .where(inArray(loanPhoto.requestId, this.requestsOf(tx, id)))
        .returning({ key: loanPhoto.photoKey });
      await tx.delete(verification).where(eq(verification.value, id));
      await tx.delete(emailLog).where(eq(emailLog.toEmail, person.email));
      const [about] = await tx
        .select({ photoKey: profile.photoKey })
        .from(profile)
        .where(eq(profile.userId, id));
      const voices = await voiceKeysOf(tx, id);
      await tx.delete(user).where(eq(user.id, id));
      for (const bookId of books) await refreshStatus(tx, bookId);
      return [about?.photoKey, ...photos.map(({ key }) => key), ...voices];
    });
    for (const key of pictures) if (key) await this.pictures.remove(key);
  }

  /**
   * Holds still every book they have or are waiting for, then the person. In
   * that order, as asking for a book does the same.
   */
  private async lockWithBooks(tx: Transaction, id: string) {
    const open = () =>
      tx
        .selectDistinct({
          bookId: borrowRequest.bookId,
          status: borrowRequest.status,
        })
        .from(borrowRequest)
        .where(
          and(
            eq(borrowRequest.readerId, id),
            inArray(borrowRequest.status, ['pending', 'lent']),
          ),
        )
        .orderBy(asc(borrowRequest.bookId));
    const books = (await open()).map(({ bookId }) => bookId);
    for (const bookId of books) await lockBook(tx, bookId);

    const [person] = await tx
      .select({ email: user.email, role: user.role })
      .from(user)
      .where(eq(user.id, id))
      .for('update');
    if (!person) throw noSuchPerson();
    if (person.role === 'admin') throw notAnAdmin();

    const now = await open();
    if (now.some(({ bookId }) => !books.includes(bookId))) {
      throw new ConflictException(
        'They asked for another book just now. Try again.',
      );
    }
    return { person, books, hasBook: now.some((row) => row.status === 'lent') };
  }

  private requestsOf = (tx: Transaction, id: string) =>
    tx
      .select({ id: borrowRequest.id })
      .from(borrowRequest)
      .where(eq(borrowRequest.readerId, id));

  /** Anyone but an admin. Admins look after their own accounts. */
  private async one(id: string): Promise<UserAccount> {
    const [row] = await this.rows(eq(user.id, id));
    if (!row) throw noSuchPerson();
    if (row.role === 'admin') throw notAnAdmin();
    return toUserAccount(row);
  }

  private rows(where: SQL | undefined) {
    return this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        photoKey: profile.photoKey,
        tag: profile.tag,
        cityName: location.name,
        joinedAt: user.createdAt,
        haltedAt: user.haltedAt,
        emailVerified: user.emailVerified,
        joined: hasJoined,
        booksOut: sql<number>`(
          select count(*)::int from ${borrowRequest} loan
          where loan.reader_id = ${user.id} and loan.status = 'lent'
        )`,
      })
      .from(user)
      .leftJoin(profile, eq(profile.userId, user.id))
      .leftJoin(location, eq(location.id, user.locationId))
      .where(where)
      .$dynamic();
  }
}

const noSuchPerson = () =>
  new NotFoundException('That person is no longer in the club');
const notAnAdmin = () =>
  new ConflictException('An admin’s account cannot be changed here');

type Row = Awaited<ReturnType<UsersService['rows']>>[number];

const toUserAccount = ({
  photoKey,
  joinedAt,
  haltedAt,
  emailVerified,
  joined,
  ...rest
}: Row): UserAccount => ({
  ...rest,
  photoUrl: pictureUrl(photoKey),
  joinedAt: joinedAt.toISOString(),
  status: accountStatus({ haltedAt, joined, emailVerified }),
});
