import { z } from 'zod';

const note = z
  .string()
  .trim()
  .max(500, 'Keep the note under 500 characters')
  .optional()
  .transform((value) => value || null);

export const requestForm = z.object({
  /** Left out, the book's own borrowing time is used. */
  days: z.coerce
    .number('Enter a number of days')
    .int('Use a whole number of days')
    .min(1, 'Ask for at least 1 day')
    .max(365, 'Ask for at most 365 days')
    .optional(),
  note,
});
export type RequestForm = z.infer<typeof requestForm>;

/** The day to bring a book back by: to lend it, or for more time with it. */
export const dueDateForm = z.object({
  dueOn: z.iso.date('Choose a return date'),
  note,
});
export type DueDateForm = z.infer<typeof dueDateForm>;

export const declineForm = z.object({ note });
export type DeclineForm = z.infer<typeof declineForm>;

const condition = z.enum(
  ['good', 'worn', 'damaged', 'lost'],
  'Say what condition it is in',
);

/** What a librarian says of how a book came back. */
export const reviewForm = z.object({ condition, note });
export type ReviewForm = z.infer<typeof reviewForm>;

/** How a reader put right a book they damaged or lost. */
export const settleForm = z.object({
  as: z.enum(['repaired', 'replaced', 'agreed'], 'Say how it was put right'),
  note,
});
export type SettleForm = z.infer<typeof settleForm>;

/** An owner on what a librarian said of their book. */
export const ownerAnswerForm = z
  .object({ agrees: z.boolean('Say whether that is right'), note })
  .refine(({ agrees, note }) => agrees || note, {
    path: ['note'],
    message: 'Tell the librarians what is wrong',
  });
export type OwnerAnswerForm = z.infer<typeof ownerAnswerForm>;

export const photoForm = z.object({ stage: z.enum(['lent', 'back']) });
export type PhotoForm = z.infer<typeof photoForm>;

/**
 * With no day, or with no form at all, the book came back just now. Its condition
 * can be added later.
 */
export const returnForm = z
  .object({
    returnedOn: z.iso.date('Choose the day it came back').optional(),
    condition: condition.optional(),
    note,
  })
  .prefault({});
export type ReturnForm = z.infer<typeof returnForm>;

/** The day a reader says they gave a book back. */
export const givenBackForm = z.object({
  returnedOn: z.iso.date('Choose the day you gave it back'),
});
export type GivenBackForm = z.infer<typeof givenBackForm>;

export const manageQuery = z.object({
  view: z.enum(['pending', 'loans', 'history']).default('pending'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type ManageQuery = z.infer<typeof manageQuery>;
