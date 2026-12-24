import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { idParam } from '../books/books.schema.js';
import { CurrentUser, type SessionUser } from '../common/access.js';
import { OwnerReturnsService } from './owner-returns.service.js';
import { type OwnerAnswerForm, ownerAnswerForm } from './requests.schema.js';

/** Books of someone's own that were lent, and came back. */
@Controller('api/owned-returns')
export class OwnerReturnsController {
  constructor(private readonly returns: OwnerReturnsService) {}

  @Get()
  mine(@CurrentUser() owner: SessionUser) {
    return this.returns.mine(owner);
  }

  @Post(':id')
  @HttpCode(200)
  answer(
    @CurrentUser() owner: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: ownerAnswerForm }) form: OwnerAnswerForm,
  ) {
    return this.returns.answer(owner, id, form);
  }
}
