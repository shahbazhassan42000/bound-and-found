import { Module } from '@nestjs/common';
import { ManageRequestsController } from './manage-requests.controller.js';
import { RequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';

@Module({
  controllers: [RequestsController, ManageRequestsController],
  providers: [RequestsService],
})
export class RequestsModule {}
