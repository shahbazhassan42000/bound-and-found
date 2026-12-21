import { Module } from '@nestjs/common';
import { PictureStorage } from './picture-storage.js';
import { PicturesController } from './pictures.controller.js';

@Module({
  controllers: [PicturesController],
  providers: [PictureStorage],
  exports: [PictureStorage],
})
export class PicturesModule {}
