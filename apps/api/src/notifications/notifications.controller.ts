import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser, type SessionUser } from '../common/access.js';
import { NotificationsService } from './notifications.service.js';

@Controller('api/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  feed(@CurrentUser() person: SessionUser) {
    return this.notifications.feed(person);
  }

  @Post('seen')
  @HttpCode(204)
  async markSeen(@CurrentUser() person: SessionUser) {
    await this.notifications.markSeen(person);
  }
}
