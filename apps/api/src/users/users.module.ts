import { Module } from '@nestjs/common';
import { PicturesModule } from '../pictures/pictures.module.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [PicturesModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
