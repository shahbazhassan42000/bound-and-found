import {
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createDatabase, type Database } from './client.js';

export const DATABASE = Symbol('DATABASE');
export const InjectDatabase = () => Inject(DATABASE);

@Global()
@Module({
  providers: [{ provide: DATABASE, useFactory: () => createDatabase() }],
  exports: [DATABASE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async onApplicationShutdown() {
    await this.db.$client.end();
  }
}
