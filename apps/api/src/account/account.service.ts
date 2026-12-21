import { Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, isNotNull } from 'drizzle-orm';
import { env } from '../config/env.js';
import type { Me, SignInOptions } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { account, location, ssoProvider, user } from '../database/schema.js';
import { LocationsService } from '../locations/locations.service.js';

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
        passwordAccount: account.id,
      })
      .from(user)
      .leftJoin(location, eq(location.id, user.locationId))
      .leftJoin(
        account,
        and(
          eq(account.userId, user.id),
          eq(account.providerId, 'credential'),
          isNotNull(account.password),
        ),
      )
      .where(eq(user.id, id));
    if (!person) throw new NotFoundException('That account no longer exists');
    const { passwordAccount, ...rest } = person;
    return { ...rest, hasPassword: passwordAccount !== null };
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
      sso: provider !== undefined,
    };
  }
}
