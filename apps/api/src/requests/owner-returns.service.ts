import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { ownerId } from '../books/owners.js';
import type { SessionUser } from '../common/access.js';
import type { OwnerReturn } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  book,
  borrowRequest,
  loanReview,
  location,
} from '../database/schema.js';
import { ownerDisagrees } from '../mail/templates.js';
import { pictureUrl } from '../pictures/picture-storage.js';
import type { OwnerAnswerForm } from './requests.schema.js';
import { RequestsService } from './requests.service.js';
import {
  photoRows,
  reviewColumns,
  toOwnerAnswer,
  toPhotos,
  toReview,
} from './review-rows.js';

const LISTED = 10;

/**
 * Books that came back to their owner, who can say whether they agree with what
 * the librarian wrote. They are not told who had it, as on the book's page.
 */
@Injectable()
export class OwnerReturnsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly requests: RequestsService,
  ) {}

  async mine(owner: SessionUser): Promise<OwnerReturn[]> {
    const rows = await this.rows(owner)
      .orderBy(desc(borrowRequest.returnedAt), desc(borrowRequest.id))
      .limit(LISTED);
    return rows.map(toOwnerReturn);
  }

  /** If they disagree, librarians hear of it and look again. */
  async answer(
    owner: SessionUser,
    requestId: number,
    { agrees, note }: OwnerAnswerForm,
  ): Promise<OwnerReturn> {
    const before = await this.one(owner, requestId);
    const saved = await this.db
      .update(loanReview)
      .set({ ownerAgrees: agrees, ownerNote: note, ownerAnsweredAt: new Date() })
      .where(
        and(
          eq(loanReview.requestId, requestId),
          // Not if a librarian changed it while they were writing.
          sql`date_trunc('milliseconds', ${loanReview.reviewedAt}) = ${before.reviewedAt.toISOString()}::timestamptz`,
        ),
      )
      .returning({ requestId: loanReview.requestId });
    if (saved.length === 0) {
      throw new ConflictException(
        'A librarian has just changed this. Read it again first.',
      );
    }
    if (!agrees) {
      this.requests.alertLibrarians(
        'newRequests',
        ownerDisagrees({
          book: before.book,
          owner,
          condition: before.review.condition,
          note,
        }),
      );
    }
    return toOwnerReturn((await this.one(owner, requestId)).row);
  }

  private async one(owner: SessionUser, requestId: number) {
    const [row] = await this.rows(owner, requestId);
    if (!row) {
      throw new NotFoundException('That is not a book of yours that came back');
    }
    return {
      row,
      book: row.book,
      review: row.review,
      reviewedAt: row.review.reviewedAt,
    };
  }

  private rows(owner: SessionUser, requestId?: number) {
    return this.db
      .select({
        requestId: borrowRequest.id,
        lentAt: borrowRequest.respondedAt,
        returnedAt: borrowRequest.returnedAt,
        book: {
          id: book.id,
          title: book.title,
          author: book.author,
          coverKey: book.coverKey,
          cityName: location.name,
        },
        review: reviewColumns,
        photos: photoRows,
      })
      .from(borrowRequest)
      .innerJoin(book, eq(book.id, borrowRequest.bookId))
      .innerJoin(location, eq(location.id, book.locationId))
      .innerJoin(loanReview, eq(loanReview.requestId, borrowRequest.id))
      .where(
        and(
          eq(borrowRequest.status, 'returned'),
          sql`${ownerId} = ${owner.id}`,
          requestId ? eq(borrowRequest.id, requestId) : undefined,
        ),
      )
      .$dynamic();
  }
}

type Row = Awaited<ReturnType<OwnerReturnsService['rows']>>[number];

const toOwnerReturn = ({
  book: { coverKey, ...book },
  review,
  photos,
  lentAt,
  returnedAt,
  requestId,
}: Row): OwnerReturn => ({
  requestId,
  book: { ...book, coverUrl: pictureUrl(coverKey) },
  lentAt: lentAt!.toISOString(),
  returnedAt: returnedAt!.toISOString(),
  review: toReview(review)!,
  answer: toOwnerAnswer(review),
  photos: toPhotos(photos),
});
