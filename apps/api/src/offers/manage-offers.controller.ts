import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { idParam } from '../books/books.schema.js';
import { CurrentUser, type SessionUser, StaffOnly } from '../common/access.js';
import { type DeclineForm, declineForm } from '../requests/requests.schema.js';
import { OffersService } from './offers.service.js';

/**
 * Offers at the desk. Putting one on the shelf is adding the book, with its
 * offerId: POST /api/manage/books.
 */
@StaffOnly()
@Controller('api/manage/offers')
export class ManageOffersController {
  constructor(private readonly offers: OffersService) {}

  @Get()
  waiting() {
    return this.offers.waiting();
  }

  @Get(':id')
  one(@Param('id', { schema: idParam }) id: number) {
    return this.offers.managedById(id);
  }

  @Post(':id/decline')
  @HttpCode(200)
  decline(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: declineForm }) form: DeclineForm,
  ) {
    return this.offers.decline(librarian, id, form);
  }
}
