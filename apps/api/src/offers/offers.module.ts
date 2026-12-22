import { Module } from '@nestjs/common';
import { ManageOffersController } from './manage-offers.controller.js';
import { OffersController } from './offers.controller.js';
import { OffersService } from './offers.service.js';

@Module({
  controllers: [OffersController, ManageOffersController],
  providers: [OffersService],
})
export class OffersModule {}
