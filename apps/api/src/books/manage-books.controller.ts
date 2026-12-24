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
import { CurrentUser, type SessionUser, StaffOnly } from '../common/access.js';
import { PictureUpload } from '../pictures/picture-upload.js';
import {
  type BookForm,
  bookForm,
  type CopyForm,
  copyForm,
  idParam,
  type ManageQuery,
  manageQuery,
  type NewBookForm,
  newBookForm,
  type ShelfForm,
  shelfForm,
  type TitleQuery,
  titleQuery,
} from './books.schema.js';
import { BooksService } from './books.service.js';

@StaffOnly()
@Controller('api/manage/books')
export class ManageBooksController {
  constructor(private readonly books: BooksService) {}

  @Get()
  list(@Query({ schema: manageQuery }) query: ManageQuery) {
    return this.books.managed(query);
  }

  /** Books the library already has by some title, before one is added twice. */
  @Get('listed')
  listed(@Query({ schema: titleQuery }) { title }: TitleQuery) {
    return this.books.listedAs(title);
  }

  @Get(':id')
  one(@Param('id', { schema: idParam }) id: number) {
    return this.books.managedBook(id);
  }

  /** The other copies of a book. */
  @Get(':id/copies')
  copies(@Param('id', { schema: idParam }) id: number) {
    return this.books.otherCopies(id);
  }

  @Post(':id/copies')
  addCopy(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: copyForm }) form: CopyForm,
  ) {
    return this.books.addCopy(librarian, id, form);
  }

  @Post()
  @PictureUpload('cover')
  add(
    @CurrentUser() librarian: SessionUser,
    @Body({ schema: newBookForm }) form: NewBookForm,
    @UploadedFile() cover?: Express.Multer.File,
  ) {
    return this.books.add(librarian, form, cover?.buffer);
  }

  @Put(':id')
  @PictureUpload('cover')
  edit(
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: bookForm }) form: BookForm,
    @UploadedFile() cover?: Express.Multer.File,
  ) {
    return this.books.edit(id, form, cover?.buffer);
  }

  /** Takes a book off the shelves for a while, or puts it back on them. */
  @Put(':id/hidden')
  setHidden(
    @Param('id', { schema: idParam }) id: number,
    @Body({ schema: shelfForm }) { hidden }: ShelfForm,
  ) {
    return this.books.setHidden(id, hidden);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() librarian: SessionUser,
    @Param('id', { schema: idParam }) id: number,
  ) {
    await this.books.remove(librarian, id);
  }
}
