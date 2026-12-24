import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
} from '@nestjs/common';
import { idParam } from '../books/books.schema.js';
import { CurrentUser, type SessionUser, StaffOnly } from '../common/access.js';
import { PictureUpload } from '../pictures/picture-upload.js';
import { GivenBackService } from './given-back.service.js';
import { LoanPhotosService } from './loan-photos.service.js';
import { MoreTimeService } from './more-time.service.js';
import {
  type DeclineForm,
  declineForm,
  type DueDateForm,
  dueDateForm,
  type ManageQuery,
  manageQuery,
  type PhotoForm,
  photoForm,
  type ReturnForm,
  returnForm,
  type ReviewForm,
  reviewForm,
  type SettleForm,
  settleForm,
} from './requests.schema.js';
import { RequestsService } from './requests.service.js';

@StaffOnly()
@Controller('api/manage/requests')
export class ManageRequestsController {
  constructor(
    private readonly requests: RequestsService,
    private readonly moreTime: MoreTimeService,
    private readonly givenBack: GivenBackService,
    private readonly photos: LoanPhotosService,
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

  /** Says how a book came back, or corrects what was said. */
  @Put(':id/review')
  review(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: reviewForm }) form: ReviewForm,
  ) {
    return this.requests.review(librarian, id, form);
  }

  /** The reader repaired or replaced it, or agreed something with its owner. */
  @Put(':id/settled')
  settle(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: settleForm }) form: SettleForm,
  ) {
    return this.requests.settle(librarian, id, form);
  }

  @Delete(':id/settled')
  unsettle(@Param('id', { schema: idParam }) id: number) {
    return this.requests.unsettle(id);
  }

  /** A photo of the book as it was lent, or as it came back. */
  @Post(':id/photos')
  @PictureUpload('photo')
  addPhoto(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: photoForm }) form: PhotoForm,
    @UploadedFile() photo?: Express.Multer.File,
  ) {
    return this.photos.add(librarian, id, form, photo?.buffer, true);
  }

  @Delete(':id/photos/:photoId')
  removePhoto(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Param('photoId', { schema: idParam }) photoId: number,
  ) {
    return this.photos.remove(librarian, id, photoId, true);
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
