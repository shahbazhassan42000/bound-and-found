import { z } from 'zod';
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

const page = z.coerce.number().int().min(1).max(1000).default(1);
const q = z
  .string()
  .trim()
  .max(100)
  .optional()
  .transform((value) => value || undefined);
const status = z.enum(['available', 'requested', 'lent']).optional();

export const catalogueQuery = z.object({ q, status, page });
export type CatalogueQuery = z.infer<typeof catalogueQuery>;

export const manageQuery = catalogueQuery.extend({
  city: z.coerce.number().int().positive().optional(),
});
export type ManageQuery = z.infer<typeof manageQuery>;

export const idParam = z.coerce.number().int().positive().max(2_147_483_647);
