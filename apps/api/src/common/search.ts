import { z } from 'zod';

/** % and _ are wildcards in LIKE. Someone searching for them means them. */
export const contains = (term: string) =>
  `%${term.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;

/** What someone typed in a search box. */
export const searchTerm = z
  .string()
  .trim()
  .max(100)
  .optional()
  .transform((value) => value || undefined);

export const pageNumber = z.coerce.number().int().min(1).max(1000).default(1);
