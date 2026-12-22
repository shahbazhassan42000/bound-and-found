import { Global, Inject, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { Database } from '../database/client.js';
import { DATABASE } from '../database/database.module.js';
import { GoogleModule } from '../google/google.module.js';
import { GoogleProfiles } from '../google/google-profiles.service.js';
import { LocationsService } from '../locations/locations.service.js';
import { Mailer } from '../mail/mailer.js';
import { createAuth } from './auth.js';
import { AuthGuard } from './auth.guard.js';
import { AUTH } from './auth.token.js';

export const InjectAuth = () => Inject(AUTH);

@Global()
@Module({
  imports: [GoogleModule],
  providers: [
    {
      provide: AUTH,
      inject: [DATABASE, Mailer, LocationsService, GoogleProfiles],
      useFactory: (
        db: Database,
        mailer: Mailer,
        locations: LocationsService,
        googleProfiles: GoogleProfiles,
      ) => createAuth({ db, mailer, locations, googleProfiles }),
    },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AUTH],
})
export class AuthModule {}
