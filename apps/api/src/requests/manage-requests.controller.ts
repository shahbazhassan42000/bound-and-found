import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { idParam } from '../books/books.schema.js';
import { CurrentUser, type SessionUser, StaffOnly } from '../common/access.js';
import {
  type AcceptForm,
  acceptForm,
  type DeclineForm,
  declineForm,
  type ManageQuery,
  manageQuery,
} from './requests.schema.js';
import { RequestsService } from './requests.service.js';

@StaffOnly()
@Controller('api/manage/requests')
export class ManageRequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Get()
  list(@Query({ schema: manageQuery }) query: ManageQuery) {
    return this.requests.managed(query);
  }

  @Get('counts')
  counts() {
    return this.requests.counts();
  }

  @Post(':id/accept')
  @HttpCode(200)
  accept(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: acceptForm }) form: AcceptForm,
  ) {
    return this.requests.accept(librarian, id, form);
  }

  @Post(':id/decline')
  @HttpCode(200)
  decline(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: declineForm }) form: DeclineForm,
  ) {
    return this.requests.decline(librarian, id, form);
  }

  @Post(':id/return')
  @HttpCode(200)
  markReturned(@Param('id', { schema: idParam }) id: number) {
    return this.requests.markReturned(id);
  }
}
