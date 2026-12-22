import { Module } from '@nestjs/common';
import { GivenBackService } from './given-back.service.js';
import { LoansService } from './loans.service.js';
import { ManageLoansController } from './manage-loans.controller.js';
import { ManageRequestsController } from './manage-requests.controller.js';
import { MoreTimeService } from './more-time.service.js';
import { RequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';

@Module({
  controllers: [
    RequestsController,
    ManageRequestsController,
    ManageLoansController,
  ],
  providers: [RequestsService, MoreTimeService, GivenBackService, LoansService],
})
export class RequestsModule {}
