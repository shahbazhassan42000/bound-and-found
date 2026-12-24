import { type SQL, sql } from 'drizzle-orm';
import type { LoanPhoto, ManagedReview, Review } from '../contract.js';
import { borrowRequest, loanPhoto, loanReview } from '../database/schema.js';
import { pictureUrl } from '../pictures/picture-storage.js';

/*
 * What is known of a book's condition on one loan: what a librarian said when it
 * came back, how it was put right, what its owner says, and the photos.
 */

/** Needs `loanReview` joined. */
export const reviewColumns = {
  condition: loanReview.condition,
  note: loanReview.note,
  reviewedAt: loanReview.reviewedAt,
  settledAs: loanReview.settledAs,
  settledNote: loanReview.settledNote,
  settledAt: loanReview.settledAt,
  ownerAgrees: loanReview.ownerAgrees,
  ownerNote: loanReview.ownerNote,
  ownerAnsweredAt: loanReview.ownerAnsweredAt,
};
type ReviewRow = {
  [K in keyof typeof reviewColumns]: (typeof loanReview.$inferSelect)[K];
};

export function toReview(row: ReviewRow | null): Review | null {
  if (!row) return null;
  const { condition, note, settledAs, settledNote, settledAt } = row;
  return {
    condition,
    note,
    settled:
      settledAs && settledAt
        ? { as: settledAs, note: settledNote, at: settledAt.toISOString() }
        : null,
  };
}

/** An owner's answer is about what was said then. Saying it anew asks anew. */
export function toOwnerAnswer(row: ReviewRow | null) {
  if (!row || row.ownerAgrees === null || !row.ownerAnsweredAt) return null;
  if (row.ownerAnsweredAt < row.reviewedAt) return null;
  return {
    agrees: row.ownerAgrees,
    note: row.ownerNote,
    at: row.ownerAnsweredAt.toISOString(),
  };
}

export function toManagedReview(row: ReviewRow | null): ManagedReview | null {
  const review = toReview(row);
  return review && { ...review, owner: toOwnerAnswer(row) };
}

/** An owner says a book did not come back as a librarian said it did. */
export const isDisputed = sql`(
  ${loanReview.ownerAgrees} = false
  and ${loanReview.ownerAnsweredAt} >= ${loanReview.reviewedAt}
)`;

interface PhotoRow {
  id: number;
  key: string;
  stage: LoanPhoto['stage'];
  addedAt: string;
  byReader: boolean;
}

export const photoRows = sql`(
  select coalesce(json_agg(json_build_object(
    'id', photo.id,
    'key', photo.photo_key,
    'stage', photo.stage,
    'addedAt', photo.added_at,
    'byReader', coalesce(photo.added_by = ${borrowRequest.readerId}, false)
  ) order by photo.id), '[]'::json)
  from ${loanPhoto} photo where photo.request_id = ${borrowRequest.id}
)` as SQL<PhotoRow[]>;

export const toPhotos = (rows: PhotoRow[]): LoanPhoto[] =>
  rows.map(({ key, addedAt, ...rest }) => ({
    ...rest,
    url: pictureUrl(key)!,
    addedAt: new Date(addedAt).toISOString(),
  }));
