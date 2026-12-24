import {
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, type SessionUser } from '../common/access.js';
import {
  type CatalogueQuery,
  catalogueQuery,
  idParam,
} from './books.schema.js';
import { BooksService } from './books.service.js';

/** The shelves in the reader's own city. */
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

  /** Counts that someone opened its page, for the order of the shelves. */
  @Post(':id/opened')
  @HttpCode(204)
  async opened(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
  ) {
    await this.books.countOpening(reader, id);
  }
}
