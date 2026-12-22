import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { idParam } from '../books/books.schema.js';
import { CurrentUser, type SessionUser } from '../common/access.js';
import { type OfferForm, offerForm } from './offers.schema.js';
import { OffersService } from './offers.service.js';

/** A reader's own books, offered for the club to lend. Anyone can offer one. */
@Controller('api/offers')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Get()
  mine(@CurrentUser() reader: SessionUser) {
    return this.offers.mine(reader.id);
  }

  @Post()
  offer(
    @CurrentUser() reader: SessionUser,
    @Body({ schema: offerForm }) form: OfferForm,
  ) {
    return this.offers.offer(reader, form);
  }

  /** Taking an offer back, before a librarian answers it. */
  @Delete(':id')
  @HttpCode(204)
  withdraw(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
  ) {
    return this.offers.withdraw(reader.id, id);
  }
}
