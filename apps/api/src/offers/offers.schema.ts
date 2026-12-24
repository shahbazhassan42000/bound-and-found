import { z } from 'zod';
import { cityName } from '../locations/locations.service.js';

const optionalText = (max: number, tooLong: string) =>
  z
    .string()
    .trim()
    .max(max, tooLong)
    .optional()
    .transform((value) => value || null);

/** A reader offering a book of their own for the club to lend. */
export const offerForm = z.object({
  title: z
    .string('Enter the title')
    .trim()
    .min(1, 'Enter the title')
    .max(200, 'That title is too long'),
  author: optionalText(120, 'That name is too long'),
  /** Where the book is, so readers nearby can borrow it. */
  city: cityName,
  /** How a borrower can reach them. Only the borrower and librarians see it. */
  contact: optionalText(160, 'Keep this under 160 characters'),
  borrowDays: z.coerce
    .number('Enter a number of days')
    .int('Use a whole number of days')
    .min(1, 'Allow at least 1 day')
    .max(365, 'Allow at most 365 days')
    .default(30),
  /** Only lend it to readers the club trusts. */
  trustedOnly: z.stringbool().default(false),
  note: optionalText(500, 'Keep the note under 500 characters'),
});
export type OfferForm = z.infer<typeof offerForm>;
