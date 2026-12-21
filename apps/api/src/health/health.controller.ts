import { Controller, Get } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Public } from '../common/access.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { Mailer } from '../mail/mailer.js';

@Controller('api/health')
export class HealthController {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly mailer: Mailer,
  ) {}

  /** Answers only when the database does. */
  @Public()
  @Get()
  async check() {
    await this.db.execute(sql`select 1`);
    return { status: 'ok', email: this.mailer.configured ? 'on' : 'off' };
  }
}
