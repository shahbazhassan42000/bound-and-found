import { Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, inArray, type SQL, sql } from 'drizzle-orm';
import { ageOn, clubClock } from '../common/dates.js';
import type { Member, MyProfile, ReturnRecord } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  book,
  bookOffer,
  borrowRequest,
  loanReview,
  location,
  profile,
  user,
} from '../database/schema.js';
import { PictureStorage, pictureUrl } from '../pictures/picture-storage.js';
import { daysLate } from '../requests/loan-dates.js';
import { reviewColumns, toReview } from '../requests/review-rows.js';
import { toTrust, trustPoints } from '../trust/trust.js';
import type { ProfileForm } from './profile.schema.js';

const LATE_RETURNS_LISTED = 5;
const REMARKS_LISTED = 5;

/** Needs `loanReview` joined. A lost book has not been brought back. */
const isBack = sql`(
  ${borrowRequest.status} = 'returned'
  and ${loanReview.condition} is distinct from 'lost'
)`;
const isLateReturn = sql`(
  ${isBack}
  and ${borrowRequest.returnedAt} > ${borrowRequest.dueAt}
)`;

@Injectable()
export class ProfilesService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly pictures: PictureStorage,
  ) {}

  /** What librarians may see. Gender and date of birth are left out. */
  async member(id: string): Promise<Member> {
    const { member } = await this.find(id);
    return member;
  }

  async mine(id: string): Promise<MyProfile> {
    const { member, gender, birthDate } = await this.find(id);
    const age = birthDate ? ageOn(birthDate, clubClock(new Date()).day) : null;
    return { ...member, gender, birthDate, age };
  }

  async save(
    id: string,
    { name, removePhoto, ...about }: ProfileForm,
    upload?: Buffer,
  ): Promise<MyProfile> {
    const [before] = await this.db
      .select({ photoKey: profile.photoKey })
      .from(profile)
      .where(eq(profile.userId, id));
    const oldKey = before?.photoKey ?? null;
    const newKey = upload ? await this.pictures.save('photos', upload) : null;
    const photoKey = newKey ?? (removePhoto ? null : oldKey);
    try {
      await this.db.transaction(async (tx) => {
        await tx.update(user).set({ name }).where(eq(user.id, id));
        await tx
          .insert(profile)
          .values({ userId: id, ...about, photoKey })
          .onConflictDoUpdate({
            target: profile.userId,
            set: { ...about, photoKey },
          });
      });
    } catch (error) {
      if (newKey) await this.pictures.remove(newKey);
      throw error;
    }
    if (oldKey && oldKey !== photoKey) await this.pictures.remove(oldKey);
    return this.mine(id);
  }

  private async find(id: string) {
    const [row] = await this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        cityName: location.name,
        joinedAt: user.createdAt,
        photoKey: profile.photoKey,
        tag: profile.tag,
        bio: profile.bio,
        reads: profile.reads,
        occupation: profile.occupation,
        phone: profile.phone,
        address: profile.address,
        gender: profile.gender,
        birthDate: profile.birthDate,
        points: trustPoints(user.id),
        booksLent: sql<number>`(
          select count(*)::int from ${bookOffer} offered
          inner join ${book} theirs on theirs.id = offered.book_id
          where offered.reader_id = ${user.id}
            and offered.status = 'listed'
            and theirs.removed_at is null
        )`,
      })
      .from(user)
      .leftJoin(profile, eq(profile.userId, user.id))
      .leftJoin(location, eq(location.id, user.locationId))
      .where(eq(user.id, id));
    if (!row) throw new NotFoundException('That person is not in the club');
    const { photoKey, joinedAt, gender, birthDate, points, ...rest } = row;
    const member: Member = {
      ...rest,
      joinedAt: joinedAt.toISOString(),
      photoUrl: pictureUrl(photoKey),
      returns: await this.returns(id),
      trust: toTrust(points),
    };
    return { member, gender, birthDate };
  }

  /** Late means after the date it had in the end, with any extra time. */
  private async returns(readerId: string): Promise<ReturnRecord> {
    const theirs = eq(borrowRequest.readerId, readerId);
    const count = (condition: SQL) =>
      sql<number>`count(*) filter (where ${condition})::int`;
    const [[counts], late, remarks] = await Promise.all([
      this.db
        .select({
          returned: count(isBack),
          late: count(isLateReturn),
          overdue: count(
            sql`${borrowRequest.status} = 'lent' and ${borrowRequest.dueAt} < now()`,
          ),
          good: count(sql`${loanReview.condition} = 'good'`),
          lost: count(sql`${loanReview.condition} = 'lost'`),
        })
        .from(borrowRequest)
        .leftJoin(loanReview, eq(loanReview.requestId, borrowRequest.id))
        .where(theirs),
      this.db
        .select({
          requestId: borrowRequest.id,
          title: book.title,
          dueAt: borrowRequest.dueAt,
          returnedAt: borrowRequest.returnedAt,
        })
        .from(borrowRequest)
        .innerJoin(book, eq(book.id, borrowRequest.bookId))
        .leftJoin(loanReview, eq(loanReview.requestId, borrowRequest.id))
        .where(and(theirs, isLateReturn))
        .orderBy(desc(borrowRequest.returnedAt), desc(borrowRequest.id))
        .limit(LATE_RETURNS_LISTED),
      this.db
        .select({
          requestId: borrowRequest.id,
          title: book.title,
          review: reviewColumns,
          returnedAt: borrowRequest.returnedAt,
        })
        .from(borrowRequest)
        .innerJoin(book, eq(book.id, borrowRequest.bookId))
        .innerJoin(loanReview, eq(loanReview.requestId, borrowRequest.id))
        .where(
          and(
            theirs,
            inArray(loanReview.condition, ['worn', 'damaged', 'lost']),
          ),
        )
        .orderBy(desc(borrowRequest.returnedAt), desc(borrowRequest.id))
        .limit(REMARKS_LISTED),
    ]);
    return {
      ...(counts ?? { returned: 0, late: 0, overdue: 0, good: 0, lost: 0 }),
      lateReturns: late.map(({ dueAt, returnedAt, ...rest }) => ({
        ...rest,
        returnedAt: returnedAt!.toISOString(),
        daysLate: daysLate(dueAt!, returnedAt),
      })),
      remarks: remarks.map(({ returnedAt, review, ...rest }) => ({
        ...rest,
        ...toReview(review)!,
        returnedAt: returnedAt!.toISOString(),
      })),
    };
  }
}
