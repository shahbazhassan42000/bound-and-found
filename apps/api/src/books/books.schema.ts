import { z } from 'zod';
import { pageNumber, searchTerm } from '../common/search.js';
import { cityName } from '../locations/locations.service.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null);

/** The book form. It arrives as multipart, so every value starts as text. */
export const bookForm = z.object({
  title: z.string('Enter the title').trim().min(1, 'Enter the title').max(200),
  author: optionalText(120),
  ownerName: z
    .string("Enter the owner's name")
    .trim()
    .min(1, "Enter the owner's name")
    .max(120),
  ownerContact: optionalText(160),
  city: cityName,
  borrowDays: z.coerce
    .number()
    .int('Use a whole number of days')
    .min(1, 'Allow at least 1 day')
    .max(365, 'Allow at most 365 days')
    .default(30),
  /** A suggested cover to copy. An uploaded file wins over this. */
  coverUrl: z
    .union([z.literal(''), z.url().max(1000)])
    .optional()
    .transform((value) => value || undefined),
  removeCover: z.stringbool().default(false),
});
export type BookForm = z.infer<typeof bookForm>;

export const idParam = z.coerce.number().int().positive().max(2_147_483_647);

/** Adding a book can put a reader's offer of it on the shelf. */
export const newBookForm = bookForm.extend({
  offerId: z
    .union([z.literal(''), idParam])
    .optional()
    .transform((value) => value || undefined),
});
export type NewBookForm = z.infer<typeof newBookForm>;

const status = z.enum(['available', 'requested', 'lent']);

export const catalogueQuery = z.object({
  q: searchTerm,
  status: status.optional(),
  page: pageNumber,
});
export type CatalogueQuery = z.infer<typeof catalogueQuery>;

export const manageQuery = catalogueQuery.extend({
  status: z.enum([...status.options, 'hidden']).optional(),
  city: z.coerce.number().int().positive().optional(),
});
export type ManageQuery = z.infer<typeof manageQuery>;

export const shelfForm = z.object({ hidden: z.boolean() });
export type ShelfForm = z.infer<typeof shelfForm>;
