import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  UploadedFile,
} from '@nestjs/common';
import { idParam } from '../books/books.schema.js';
import { CurrentUser, type SessionUser } from '../common/access.js';
import { PictureUpload } from '../pictures/picture-upload.js';
import { GivenBackService } from './given-back.service.js';
import { LoanPhotosService } from './loan-photos.service.js';
import { MoreTimeService } from './more-time.service.js';
import {
  type DueDateForm,
  dueDateForm,
  type GivenBackForm,
  givenBackForm,
  type PhotoForm,
  photoForm,
  type RequestForm,
  requestForm,
} from './requests.schema.js';
import { RequestsService } from './requests.service.js';

/** Borrowing. Librarians and admins can do it as well. */
@Controller('api')
export class RequestsController {
  constructor(
    private readonly requests: RequestsService,
    private readonly moreTime: MoreTimeService,
    private readonly givenBack: GivenBackService,
    private readonly photos: LoanPhotosService,
  ) {}

  @Get('requests')
  mine(@CurrentUser() reader: SessionUser) {
    return this.requests.mine(reader.id);
  }

  @Post('books/:id/requests')
  create(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) bookId: number,
    @Body({ schema: requestForm }) form: RequestForm,
  ) {
    return this.requests.create(reader, bookId, form);
  }

  @Post('requests/:id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
  ) {
    return this.requests.cancel(reader.id, id);
  }

  @Post('requests/:id/more-time')
  askForMoreTime(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: dueDateForm }) form: DueDateForm,
  ) {
    return this.moreTime.ask(reader, id, form);
  }

  @Post('requests/:id/more-time/cancel')
  @HttpCode(200)
  cancelMoreTime(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
  ) {
    return this.moreTime.cancel(reader.id, id);
  }

  /** "I've given it back." A librarian checks before it goes on the shelf. */
  @Post('requests/:id/given-back')
  sayGivenBack(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: givenBackForm }) form: GivenBackForm,
  ) {
    return this.givenBack.say(reader, id, form);
  }

  @Post('requests/:id/given-back/cancel')
  @HttpCode(200)
  cancelGivenBack(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
  ) {
    return this.givenBack.cancel(reader.id, id);
  }

  /** A photo of the book as it was lent, or as it came back. */
  @Post('requests/:id/photos')
  @PictureUpload('photo')
  addPhoto(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: photoForm }) form: PhotoForm,
    @UploadedFile() photo?: Express.Multer.File,
  ) {
    return this.photos.add(reader, id, form, photo?.buffer, false);
  }

  @Delete('requests/:id/photos/:photoId')
  removePhoto(
    @CurrentUser() reader: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Param('photoId', { schema: idParam }) photoId: number,
  ) {
    return this.photos.remove(reader, id, photoId, false);
  }
}
