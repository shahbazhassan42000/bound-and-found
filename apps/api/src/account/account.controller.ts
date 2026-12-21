import { Body, Controller, Get, Put } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser, Public, type SessionUser } from '../common/access.js';
import { cityName } from '../locations/locations.service.js';
import { AccountService } from './account.service.js';

const cityForm = z.object({ city: cityName });

@Controller('api')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Get('me')
  me(@CurrentUser() person: SessionUser) {
    return this.account.me(person.id);
  }

  /** Moving city changes which books a reader sees. */
  @Put('me/city')
  move(
    @CurrentUser() person: SessionUser,
    @Body({ schema: cityForm }) form: z.infer<typeof cityForm>,
  ) {
    return this.account.move(person.id, form.city);
  }

  /** Which buttons to show on the sign-in page. */
  @Public()
  @Get('sign-in-options')
  signInOptions() {
    return this.account.signInOptions();
  }
}
