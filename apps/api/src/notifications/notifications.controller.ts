import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CurrentUser, type SessionUser } from '../common/access.js';
import {
  type FeedQuery,
  feedQuery,
  NotificationsService,
} from './notifications.service.js';

@Controller('api/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  feed(
    @CurrentUser() person: SessionUser,
    @Query({ schema: feedQuery }) query: FeedQuery,
  ) {
    return this.notifications.feed(person, query);
  }

  @Post('seen')
  @HttpCode(204)
  async markSeen(@CurrentUser() person: SessionUser) {
    await this.notifications.markSeen(person);
  }
}
