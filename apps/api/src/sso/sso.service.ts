import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import type { Request } from 'express';
import { APIError } from 'better-auth/api';
import { fromNodeHeaders } from 'better-auth/node';
import { z } from 'zod';
import type { Auth } from '../auth/auth.js';
import { InjectAuth } from '../auth/auth.module.js';
import { env } from '../config/env.js';
import type { SamlSetup } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { ssoProvider } from '../database/schema.js';
import { signInAddress } from './idp-metadata.js';

const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

export const providerForm = z.object({
  id: z
    .string('Enter a short name')
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/,
      'Use letters, numbers and dashes, like city-university',
    )
    // Better Auth keeps these for its own ways of signing in.
    .refine((id) => !['credential', 'google'].includes(id), {
      message: 'Choose another short name',
    }),
  domain: z
    .string('Enter an email domain')
    .transform((value) =>
      value
        .toLowerCase()
        .split(/[\s,]+/)
        .map((domain) => domain.replace(/^@/, ''))
        .filter(Boolean),
    )
    .refine(
      (domains) =>
        domains.length > 0 && domains.every((domain) => DOMAIN.test(domain)),
      'Enter an email domain like example.edu',
    )
    .transform((domains) => domains.join(',')),
  metadata: z
    .string("Paste the identity provider's metadata")
    .trim()
    .min(1, "Paste the identity provider's metadata")
    .max(100_000, 'That file is too large to be SAML metadata'),
});
export type ProviderForm = z.infer<typeof providerForm>;

const acsUrl = (id: string) =>
  `${env.appUrl}/api/auth/sso/saml2/sp/acs/${encodeURIComponent(id)}`;

@Injectable()
export class SsoService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    @InjectAuth() private readonly auth: Auth,
  ) {}

  async setup(): Promise<SamlSetup> {
    const rows = await this.db
      .select({
        id: ssoProvider.providerId,
        domain: ssoProvider.domain,
        samlConfig: ssoProvider.samlConfig,
      })
      .from(ssoProvider)
      .orderBy(asc(ssoProvider.providerId));
    return {
      entityId: env.appUrl,
      acsUrlBase: acsUrl(''),
      providers: rows.map(({ id, domain, samlConfig }) => ({
        id,
        domain,
        entryPoint: entryPointOf(samlConfig),
        acsUrl: acsUrl(id),
        metadataUrl: `${env.appUrl}/api/auth/sso/saml2/sp/metadata?providerId=${encodeURIComponent(id)}`,
      })),
    };
  }

  async add(request: Request, form: ProviderForm): Promise<SamlSetup> {
    const entryPoint = signInAddress(form.metadata);
    if (!entryPoint) {
      throw new BadRequestException({
        statusCode: 400,
        message:
          'That is not metadata we can use. Paste the whole XML file your identity provider gave you.',
        fields: { metadata: 'Paste the whole XML file' },
      });
    }

    const [taken] = await this.db
      .select({ id: ssoProvider.id })
      .from(ssoProvider)
      .where(eq(ssoProvider.providerId, form.id));
    if (taken) throw new ConflictException('That short name is already in use');

    try {
      await this.auth.api.registerSSOProvider({
        headers: fromNodeHeaders(request.headers),
        body: {
          providerId: form.id,
          // Our own name in this conversation. Theirs is in the metadata.
          issuer: env.appUrl,
          domain: form.domain,
          samlConfig: {
            entryPoint,
            idpMetadata: { metadata: form.metadata },
            wantAssertionsSigned: true,
          },
        },
      });
    } catch (error) {
      if (error instanceof APIError) {
        throw new BadRequestException(
          error.body?.message ?? 'That identity provider could not be added',
        );
      }
      throw error;
    }
    return this.setup();
  }

  async remove(id: string): Promise<void> {
    const removed = await this.db
      .delete(ssoProvider)
      .where(eq(ssoProvider.providerId, id))
      .returning({ id: ssoProvider.id });
    if (removed.length === 0) {
      throw new NotFoundException('That provider does not exist');
    }
  }
}

function entryPointOf(samlConfig: string | null): string | null {
  if (!samlConfig) return null;
  const { entryPoint } = JSON.parse(samlConfig) as { entryPoint?: string };
  return entryPoint ?? null;
}
