import { Module } from '@nestjs/common';
import { PicturesModule } from '../pictures/pictures.module.js';
import { BooksController } from './books.controller.js';
import { BooksService } from './books.service.js';
import { ManageBooksController } from './manage-books.controller.js';

@Module({
  imports: [PicturesModule],
  controllers: [BooksController, ManageBooksController],
  providers: [BooksService],
})
export class BooksModule {}
