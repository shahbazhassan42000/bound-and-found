import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { idParam } from '../books/books.schema.js';
import {
  CurrentUser,
  ReadersOnly,
  type SessionUser,
} from '../common/access.js';
import { type RequestForm, requestForm } from './requests.schema.js';
import { RequestsService } from './requests.service.js';

@ReadersOnly()
@Controller('api')
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get('requests')
  mine(@CurrentUser() reader: SessionUser) {
    return this.requests.mine(reader.id);
  }

  @Post('books/:id/requests')
  create(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) bookId: number,
    @Body({ schema: requestForm }) form: RequestForm,
  ) {
    return this.requests.create(reader, bookId, form);
  }

  @Post('requests/:id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
  ) {
    return this.requests.cancel(reader.id, id);
  }
}
