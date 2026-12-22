import { Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNotNull, type SQL, sql } from 'drizzle-orm';
import { env } from '../config/env.js';
import type { Me, SignInOptions } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  account,
  location,
  profile,
  ssoProvider,
  user,
} from '../database/schema.js';
import { DETAIL_SCOPES } from '../google/google-profiles.service.js';
import { LocationsService } from '../locations/locations.service.js';
import { pictureUrl } from '../pictures/picture-storage.js';

/** Whether they can sign in with an account like this. */
const has = (kind: SQL | undefined) => sql<boolean>`exists (
  select 1 from ${account} where ${and(eq(account.userId, user.id), kind)}
)`;

@Injectable()
export class AccountService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly locations: LocationsService,
  ) {}

  async me(id: string): Promise<Me> {
    const [person] = await this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        city: { id: location.id, name: location.name },
        photoKey: profile.photoKey,
        hasPassword: has(
          and(
            eq(account.providerId, 'credential'),
            isNotNull(account.password),
          ),
        ),
        hasGoogle: has(eq(account.providerId, 'google')),
      })
      .from(user)
      .leftJoin(location, eq(location.id, user.locationId))
      .leftJoin(profile, eq(profile.userId, user.id))
      .where(eq(user.id, id));
    if (!person) throw new NotFoundException('That account no longer exists');
    const { photoKey, ...rest } = person;
    return { ...rest, photoUrl: pictureUrl(photoKey) };
  }

  async move(id: string, city: string): Promise<Me> {
    const { id: locationId } = await this.locations.findOrCreate(city);
    await this.db.update(user).set({ locationId }).where(eq(user.id, id));
    return this.me(id);
  }

  async signInOptions(): Promise<SignInOptions> {
    const [provider] = await this.db
      .select({ id: ssoProvider.id })
      .from(ssoProvider)
      .limit(1);
    return {
      google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      googleDetails: DETAIL_SCOPES,
      sso: provider !== undefined,
    };
  }
}
