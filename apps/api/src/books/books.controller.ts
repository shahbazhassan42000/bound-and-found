import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  CurrentUser,
  ReadersOnly,
  type SessionUser,
} from '../common/access.js';
import {
  type CatalogueQuery,
  catalogueQuery,
  idParam,
} from './books.schema.js';
import { BooksService } from './books.service.js';

/** The shelves in the reader's own city. */
@ReadersOnly()
@Controller('api/books')
export class BooksController {
  constructor(private readonly books: BooksService) {}

  @Get()
  list(
    @CurrentUser() reader: SessionUser,
    @Query({ schema: catalogueQuery }) query: CatalogueQuery,
  ) {
    return this.books.catalogue(reader, query);
  }

  @Get(':id')
  one(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
  ) {
    return this.books.forReader(reader, id);
  }
}
