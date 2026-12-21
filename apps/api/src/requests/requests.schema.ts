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

export const acceptForm = z.object({
  dueOn: z.iso.date('Choose a return date'),
  note,
});
export type AcceptForm = z.infer<typeof acceptForm>;

export const declineForm = z.object({ note });
export type DeclineForm = z.infer<typeof declineForm>;

export const manageQuery = z.object({
  view: z.enum(['pending', 'loans', 'history']).default('pending'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});
export type ManageQuery = z.infer<typeof manageQuery>;
