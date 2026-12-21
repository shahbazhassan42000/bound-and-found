import { sso } from '@better-auth/sso';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { eq } from 'drizzle-orm';
import { env } from '../config/env.js';
import type { Database } from '../database/client.js';
import * as schema from '../database/schema.js';
import { cityName, type LocationsService } from '../locations/locations.service.js';
import type { Mailer } from '../mail/mailer.js';
import { confirmEmail, passwordReset } from '../mail/templates.js';
import { emailMatchesDomain } from './email-domain.js';

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

interface Dependencies {
  db: Database;
  mailer: Mailer;
  locations: LocationsService;
}

export function createAuth({ db, mailer, locations }: Dependencies) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
        }
      : undefined;

  return betterAuth({
    appName: 'Bound and Found',
    baseURL: env.appUrl,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.trustedOrigins,
    telemetry: { enabled: false },
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema,
      transaction: true,
    }),

    session: { expiresIn: 30 * DAY, updateAge: DAY },

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: HOUR,
      sendResetPassword: async ({ user, token }) => {
        mailer.sendLater([
          { to: user.email, email: passwordReset(user, token) },
        ]);
      },
      // The link only ever goes to that inbox, so using it proves the address.
      onPasswordReset: async ({ user }) => {
        await db
          .update(schema.user)
          .set({ emailVerified: true })
          .where(eq(schema.user.id, user.id));
      },
    },

    // Readers can start straight away. Confirming the address is a nudge, not a
    // gate, so a slow inbox never locks anyone out.
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 3 * DAY,
      sendVerificationEmail: async ({ user, token }) => {
        const query = new URLSearchParams({ token, callbackURL: '/profile' });
        mailer.sendLater([
          {
            to: user.email,
            email: confirmEmail(user, `/api/auth/verify-email?${query}`),
          },
        ]);
      },
    },

    socialProviders: google ? { google } : {},

    user: {
      additionalFields: {
        role: { type: 'string', input: false, defaultValue: 'reader' },
        locationId: { type: 'number', input: false, required: false },
        notificationsSeenAt: { type: 'date', input: false, required: false },
      },
      // An identity provider may only speak for people at its own domain.
      validateUserInfo: async ({ user, source }) => {
        if (!source.sso) return;
        const [provider] = await db
          .select({ domain: schema.ssoProvider.domain })
          .from(schema.ssoProvider)
          .where(eq(schema.ssoProvider.providerId, source.sso.providerId));
        if (
          !provider ||
          !user.email ||
          !emailMatchesDomain(user.email, provider.domain)
        ) {
          return {
            error: 'email_outside_domain',
            errorDescription:
              'That sign-in is only for people at the organisation it belongs to.',
          };
        }
      },
    },

    databaseHooks: {
      user: {
        create: {
          before: async (newUser, context) => {
            const name = newUser.name.trim().replace(/\s+/g, ' ');

            // Google and SAML cannot tell us the city, so the site asks for it
            // on the first visit. The sign-up form must send one.
            if (context?.path !== '/sign-up/email') {
              return {
                data: { ...newUser, name: name || newUser.email, role: 'reader' },
              };
            }

            if (name.length < 2) {
              throw new APIError('BAD_REQUEST', {
                message: 'Enter your full name',
              });
            }
            const body = context.body as { city?: unknown } | undefined;
            const city = cityName.safeParse(body?.city);
            if (!city.success) {
              throw new APIError('BAD_REQUEST', {
                message: city.error.issues[0]?.message ?? 'Choose your city',
              });
            }
            const { id } = await locations.findOrCreate(city.data);
            return {
              data: { ...newUser, name, role: 'reader', locationId: id },
            };
          },
        },
      },
    },

    rateLimit: {
      enabled: process.env.NODE_ENV === 'production',
      // Functions do not share memory, so the counters live in the database.
      storage: 'database',
      customRules: {
        '/request-password-reset': { window: 15 * 60, max: 5 },
        '/send-verification-email': { window: 15 * 60, max: 5 },
      },
    },

    plugins: [
      sso({
        providersLimit: (user) =>
          (user as { role?: string }).role === 'admin' ? 20 : 0,
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
