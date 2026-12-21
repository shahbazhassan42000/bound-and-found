import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { StaffOnly } from '../common/access.js';
import { CoverSearch } from './cover-search.js';

const suggestionQuery = z.object({
  title: z.string().trim().min(2).max(200),
  author: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((value) => value || undefined),
});

@StaffOnly()
@Controller('api/manage/cover-suggestions')
export class CoversController {
  constructor(private readonly search: CoverSearch) {}

  /** Covers found online for the title a librarian is typing. */
  @Get()
  suggest(
    @Query({ schema: suggestionQuery }) query: z.infer<typeof suggestionQuery>,
  ) {
    return this.search.find(query.title, query.author);
  }
}
