import { Module } from '@nestjs/common';
import { AccountModule } from './account/account.module.js';
import { AlertsModule } from './alerts/alerts.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BooksModule } from './books/books.module.js';
import { CoversModule } from './covers/covers.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { HelpModule } from './help/help.module.js';
import { LibrariansModule } from './librarians/librarians.module.js';
import { LocationsModule } from './locations/locations.module.js';
import { MailModule } from './mail/mail.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OffersModule } from './offers/offers.module.js';
import { PicturesModule } from './pictures/pictures.module.js';
import { ProfilesModule } from './profiles/profiles.module.js';
import { ReadersModule } from './readers/readers.module.js';
import { RequestsModule } from './requests/requests.module.js';
import { SsoModule } from './sso/sso.module.js';
import { UsersModule } from './users/users.module.js';
import { WatchesModule } from './watches/watches.module.js';

@Module({
  imports: [
    DatabaseModule,
    MailModule,
    LocationsModule,
    AuthModule,
    AccountModule,
    ProfilesModule,
    PicturesModule,
    CoversModule,
    BooksModule,
    RequestsModule,
    WatchesModule,
    OffersModule,
    HelpModule,
    NotificationsModule,
    AlertsModule,
    ReadersModule,
    UsersModule,
    LibrariansModule,
    SsoModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
