import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { AdminOnly, CurrentUser, type SessionUser } from '../common/access.js';
import {
  type AddReaderForm,
  addReaderForm,
  type UsersQuery,
  usersQuery,
} from './users.schema.js';
import { UsersService } from './users.service.js';

/** Everyone with an account, for admins to look after. */
@AdminOnly()
@Controller('api/manage/users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@Query({ schema: usersQuery }) query: UsersQuery) {
    return this.users.list(query);
  }

  @Post()
  add(@Body({ schema: addReaderForm }) form: AddReaderForm) {
    return this.users.addReader(form);
  }

  @Post(':id/password-link')
  @HttpCode(200)
  sendPasswordLink(@Param('id') id: string) {
    return this.users.sendPasswordLink(id);
  }

  @Post(':id/hold')
  @HttpCode(200)
  hold(@CurrentUser() admin: SessionUser, @Param('id') id: string) {
    return this.users.hold(admin, id);
  }

  @Post(':id/release')
  @HttpCode(200)
  release(@Param('id') id: string) {
    return this.users.release(id);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id') id: string) {
    await this.users.remove(id);
  }
}
