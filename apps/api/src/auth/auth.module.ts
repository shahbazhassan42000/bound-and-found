import { Global, Inject, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { Database } from '../database/client.js';
import { DATABASE } from '../database/database.module.js';
import { LocationsService } from '../locations/locations.service.js';
import { Mailer } from '../mail/mailer.js';
import { createAuth } from './auth.js';
import { AuthGuard } from './auth.guard.js';
import { AUTH } from './auth.token.js';

export const InjectAuth = () => Inject(AUTH);

@Global()
@Module({
  providers: [
    {
      provide: AUTH,
      inject: [DATABASE, Mailer, LocationsService],
      useFactory: (db: Database, mailer: Mailer, locations: LocationsService) =>
        createAuth({ db, mailer, locations }),
    },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AUTH],
})
export class AuthModule {}
