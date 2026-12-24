import { Module } from '@nestjs/common';
import { PicturesModule } from '../pictures/pictures.module.js';
import { GivenBackService } from './given-back.service.js';
import { LoanPhotosService } from './loan-photos.service.js';
import { LoansService } from './loans.service.js';
import { ManageLoansController } from './manage-loans.controller.js';
import { ManageRequestsController } from './manage-requests.controller.js';
import { MoreTimeService } from './more-time.service.js';
import { OwnerReturnsController } from './owner-returns.controller.js';
import { OwnerReturnsService } from './owner-returns.service.js';
import { RequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';

@Module({
  imports: [PicturesModule],
  controllers: [
    RequestsController,
    ManageRequestsController,
    ManageLoansController,
    OwnerReturnsController,
  ],
  providers: [
    RequestsService,
    MoreTimeService,
    GivenBackService,
    LoansService,
    LoanPhotosService,
    OwnerReturnsService,
  ],
})
export class RequestsModule {}
