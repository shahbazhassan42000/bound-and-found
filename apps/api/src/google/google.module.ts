import { Module } from '@nestjs/common';
import { PicturesModule } from '../pictures/pictures.module.js';
import { GoogleController } from './google.controller.js';
import { GoogleProfiles } from './google-profiles.service.js';

@Module({
  imports: [PicturesModule],
  controllers: [GoogleController],
  providers: [GoogleProfiles],
  exports: [GoogleProfiles],
})
export class GoogleModule {}
