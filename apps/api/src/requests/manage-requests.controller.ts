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
import { GivenBackService } from './given-back.service.js';
import { MoreTimeService } from './more-time.service.js';
import {
  type DeclineForm,
  declineForm,
  type DueDateForm,
  dueDateForm,
  type ManageQuery,
  manageQuery,
  type ReturnForm,
  returnForm,
} from './requests.schema.js';
import { RequestsService } from './requests.service.js';

@StaffOnly()
@Controller('api/manage/requests')
export class ManageRequestsController {
  constructor(
    private readonly requests: RequestsService,
    private readonly moreTime: MoreTimeService,
    private readonly givenBack: GivenBackService,
  ) {}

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
    @Body({ schema: dueDateForm }) form: DueDateForm,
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
  markReturned(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: returnForm }) form: ReturnForm,
  ) {
    return this.requests.markReturned(librarian, id, form);
  }

  @Post(':id/more-time/accept')
  @HttpCode(200)
  giveMoreTime(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: dueDateForm }) form: DueDateForm,
  ) {
    return this.moreTime.give(librarian, id, form);
  }

  @Post(':id/more-time/decline')
  @HttpCode(200)
  declineMoreTime(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: declineForm }) form: DeclineForm,
  ) {
    return this.moreTime.decline(librarian, id, form);
  }

  /** The reader said they gave it back, and it is. */
  @Post(':id/given-back/accept')
  @HttpCode(200)
  confirmGivenBack(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: returnForm }) form: ReturnForm,
  ) {
    return this.requests.markReturned(librarian, id, form, {
      answering: true,
    });
  }

  @Post(':id/given-back/decline')
  @HttpCode(200)
  declineGivenBack(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: declineForm }) form: DeclineForm,
  ) {
    return this.givenBack.decline(librarian, id, form);
  }
}
