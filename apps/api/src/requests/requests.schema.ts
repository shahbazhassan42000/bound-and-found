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

/** Left out, or with no form at all, the book came back just now. */
export const returnForm = z
  .object({ returnedOn: z.iso.date('Choose the day it came back').optional() })
  .default({});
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
