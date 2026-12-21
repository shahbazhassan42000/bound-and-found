import { Body, Controller, Get, Put } from '@nestjs/common';
import type { z } from 'zod';
import { CurrentUser, type SessionUser, StaffOnly } from '../common/access.js';
import { AlertsService, alertsForm } from './alerts.service.js';

/** Each librarian's own email settings. */
@StaffOnly()
@Controller('api/manage/alerts')
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  get(@CurrentUser() librarian: SessionUser) {
    return this.alerts.get(librarian.id);
  }

  @Put()
  save(
    @CurrentUser() librarian: SessionUser,
    @Body({ schema: alertsForm }) form: z.infer<typeof alertsForm>,
  ) {
    return this.alerts.save(librarian.id, form);
  }
}
