import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { AdminOnly, CurrentUser, type SessionUser } from '../common/access.js';
import {
  type InviteForm,
  inviteForm,
  LibrariansService,
} from './librarians.service.js';

@AdminOnly()
@Controller('api/manage/librarians')
export class LibrariansController {
  constructor(private readonly librarians: LibrariansService) {}

  @Get()
  list() {
    return this.librarians.list();
  }

  @Post()
  invite(@Body({ schema: inviteForm }) form: InviteForm) {
    return this.librarians.invite(form);
  }

  @Post(':id/resend')
  @HttpCode(200)
  resend(@Param('id') id: string) {
    return this.librarians.resend(id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() admin: SessionUser, @Param('id') id: string) {
    await this.librarians.remove(admin, id);
  }
}
