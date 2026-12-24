import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { SessionUser } from '../common/access.js';
import type { LoanPhoto } from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { book, borrowRequest, loanPhoto } from '../database/schema.js';
import { PictureStorage } from '../pictures/picture-storage.js';
import { noSuchRequest } from './book-queue.js';
import type { PhotoForm } from './requests.schema.js';
import { photoRows, toPhotos } from './review-rows.js';

const MOST_PHOTOS = 6;

/**
 * Photos of a book when it is lent and when it comes back, so that nobody has to
 * argue about which torn page was there before. The reader can add them while
 * they have the book, and librarians at any time. Each says when it was added.
 */
@Injectable()
export class LoanPhotosService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly pictures: PictureStorage,
  ) {}

  /** With `atDesk`, it can be anyone's loan, and one that is over. */
  async add(
    person: SessionUser,
    requestId: number,
    { stage }: PhotoForm,
    upload: Buffer | undefined,
    atDesk: boolean,
  ): Promise<LoanPhoto[]> {
    if (!upload) throw new BadRequestException('Choose a photo');
    // Say so before storing a photo for nothing.
    await this.db.transaction((tx) =>
      this.lockLoan(tx, person, requestId, atDesk),
    );
    const photoKey = await this.pictures.save('loan-photos', upload);
    try {
      await this.db.transaction(async (tx) => {
        await this.lockLoan(tx, person, requestId, atDesk);
        const already = await tx.$count(
          loanPhoto,
          and(eq(loanPhoto.requestId, requestId), eq(loanPhoto.stage, stage)),
        );
        if (already >= MOST_PHOTOS) {
          throw new ConflictException(
            `There are ${MOST_PHOTOS} photos already. Take one away to add another.`,
          );
        }
        await tx
          .insert(loanPhoto)
          .values({ requestId, stage, photoKey, addedBy: person.id });
      });
    } catch (error) {
      await this.pictures.remove(photoKey);
      throw error;
    }
    return this.of(requestId);
  }

  /** A reader can only take back a photo of their own. */
  async remove(
    person: SessionUser,
    requestId: number,
    photoId: number,
    atDesk: boolean,
  ): Promise<LoanPhoto[]> {
    const removed = await this.db.transaction(async (tx) => {
      await this.lockLoan(tx, person, requestId, atDesk);
      const [row] = await tx
        .delete(loanPhoto)
        .where(
          and(
            eq(loanPhoto.id, photoId),
            eq(loanPhoto.requestId, requestId),
            atDesk ? undefined : eq(loanPhoto.addedBy, person.id),
          ),
        )
        .returning({ key: loanPhoto.photoKey });
      return row;
    });
    if (!removed) throw new NotFoundException('That photo is not there');
    await this.pictures.remove(removed.key);
    return this.of(requestId);
  }

  private async of(requestId: number): Promise<LoanPhoto[]> {
    const [row] = await this.db
      .select({ id: borrowRequest.id, photos: photoRows })
      .from(borrowRequest)
      // Joined to nothing, a column would lose the name of its table.
      .innerJoin(book, eq(book.id, borrowRequest.bookId))
      .where(eq(borrowRequest.id, requestId));
    return toPhotos(row?.photos ?? []);
  }

  /** Holds the loan still, so two at once cannot go over the most there can be. */
  private async lockLoan(
    tx: Transaction,
    person: SessionUser,
    id: number,
    atDesk: boolean,
  ) {
    const [loan] = await tx
      .select({
        readerId: borrowRequest.readerId,
        status: borrowRequest.status,
      })
      .from(borrowRequest)
      .where(eq(borrowRequest.id, id))
      .for('update');
    if (!loan || (!atDesk && loan.readerId !== person.id)) {
      throw noSuchRequest();
    }
    const open = loan.status === 'lent';
    if (!open && !(atDesk && loan.status === 'returned')) {
      throw new ConflictException('This book is not out on loan');
    }
  }
}
