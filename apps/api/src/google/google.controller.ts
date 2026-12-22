import { Controller, Delete, HttpCode, Post } from '@nestjs/common';
import { CurrentUser, type SessionUser } from '../common/access.js';
import { GoogleProfiles } from './google-profiles.service.js';

/** Someone's own Google account. Better Auth does the connecting. */
@Controller('api/me/google')
export class GoogleController {
  constructor(private readonly google: GoogleProfiles) {}

  @Post('details')
  @HttpCode(200)
  fillIn(@CurrentUser() person: SessionUser) {
    return this.google.fillInNow(person.id);
  }

  @Delete()
  @HttpCode(204)
  async disconnect(@CurrentUser() person: SessionUser) {
    await this.google.disconnect(person.id);
  }
}
