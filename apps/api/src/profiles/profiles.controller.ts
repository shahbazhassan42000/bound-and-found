import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  UploadedFile,
} from '@nestjs/common';
import { CurrentUser, type SessionUser, StaffOnly } from '../common/access.js';
import { PictureUpload } from '../pictures/picture-upload.js';
import { type ProfileForm, profileForm } from './profile.schema.js';
import { ProfilesService } from './profiles.service.js';

@Controller('api')
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get('me/profile')
  mine(@CurrentUser() person: SessionUser) {
    return this.profiles.mine(person.id);
  }

  @Put('me/profile')
  @PictureUpload('photo')
  save(
    @CurrentUser() person: SessionUser,
    @Body({ schema: profileForm }) form: ProfileForm,
    @UploadedFile() photo?: Express.Multer.File,
  ) {
    return this.profiles.save(person.id, form, photo?.buffer);
  }

  /** Who is asking for a book, or who else works here. */
  @StaffOnly()
  @Get('manage/members/:id')
  member(@Param('id') id: string) {
    return this.profiles.member(id);
  }
}
