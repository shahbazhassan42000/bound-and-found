import { Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import { idParam } from '../books/books.schema.js';
import { CurrentUser, type SessionUser } from '../common/access.js';
import { WatchesService } from './watches.service.js';

@Controller('api')
export class WatchesController {
  constructor(private readonly watches: WatchesService) {}

  @Get('watches')
  mine(@CurrentUser() reader: SessionUser) {
    return this.watches.mine(reader);
  }

  @Put('books/:id/watch')
  @HttpCode(204)
  async start(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) bookId: number,
  ) {
    await this.watches.start(reader, bookId);
  }

  @Delete('books/:id/watch')
  @HttpCode(204)
  async stop(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) bookId: number,
  ) {
    await this.watches.stop(reader.id, bookId);
  }
}
