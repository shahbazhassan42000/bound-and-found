import { sso } from '@better-auth/sso';
import { betterAuth, getCurrentAdapter } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import {
  APIError,
  createAuthMiddleware,
  getOAuthState,
} from 'better-auth/api';
import { eq } from 'drizzle-orm';
import { env } from '../config/env.js';
import type { Database } from '../database/client.js';
import * as schema from '../database/schema.js';
import {
  DETAIL_SCOPES,
  type GoogleProfiles,
} from '../google/google-profiles.service.js';
import { cityName, type LocationsService } from '../locations/locations.service.js';
import type { Mailer } from '../mail/mailer.js';
import {
  alreadyJoined,
  confirmEmail,
  finishJoining,
  passwordReset,
} from '../mail/templates.js';
import { claimAddress, dropOtherPassword } from './claim-address.js';
import { emailMatchesDomain } from './email-domain.js';
import { createPasswordLink } from './password-links.js';

const HOUR = 60 * 60;
const DAY = 24 * HOUR;
const CONFIRM_DAYS = 3;

interface Dependencies {
  db: Database;
  mailer: Mailer;
  locations: LocationsService;
  googleProfiles: GoogleProfiles;
}

/*
 * Signing up happens in a transaction, which holds one database connection. A
 * hook that runs inside it must not ask for another: when a few people join at
 * the same moment, each would hold one and wait for one, until all time out.
 * Hooks named "after" run once it is over.
 */
export function createAuth({
  db,
  mailer,
  locations,
  googleProfiles,
}: Dependencies) {
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          scope: env.GOOGLE_ASK_FOR_DETAILS ? DETAIL_SCOPES : [],
          // Runs once Google has said who they are, and before their account
          // here is looked up.
          mapProfileToUser: async (person: {
            email: string;
            email_verified: boolean;
          }) => {
            if (person.email_verified) await claimAddress(db, person.email);
            return {};
          },
        }
      : undefined;

  const readGoogleProfile = async (account: {
    providerId: string;
    userId: string;
    accessToken?: string | null;
  }) => {
    if (account.providerId !== 'google') return;
    // Someone who is connecting their account comes back to a page that does
    // this, and tells them what was filled in.
    if ((await getOAuthState())?.link) return;
    await googleProfiles.onSignIn(account);
  };

  return betterAuth({
    appName: 'Bound and Found',
    baseURL: env.appUrl,
    basePath: '/api/auth',
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.trustedOrigins,
    telemetry: { enabled: false },
    // A new link comes from signing in, which takes the password. This would
    // send one to anybody's address.
    disabledPaths: ['/send-verification-email'],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema,
      transaction: true,
    }),

    session: { expiresIn: 30 * DAY, updateAge: DAY },

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      // Nobody gets in with an address they have not shown to be theirs.
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: HOUR,
      sendResetPassword: async ({ user, token }) => {
        mailer.sendSparingly(user.email, 'password-reset', () =>
          passwordReset(user, token),
        );
      },
      // The form says the same to everyone, so it cannot be used to find out who
      // has an account. The owner of the address hears what is the case.
      onExistingUserSignUp: async ({ user }) => {
        if (user.emailVerified) {
          mailer.sendSparingly(user.email, 'already-joined', () =>
            alreadyJoined(user),
          );
          return;
        }
        // Whoever joined with this address first may not be its owner. A new
        // password, set from that inbox, leaves no doubt.
        mailer.sendSparingly(user.email, 'finish-joining', async () => {
          const { token } = await createPasswordLink(db, user.id);
          return finishJoining(user, token);
        });
      },
      // The link only ever goes to that inbox, so using it proves the address.
      onPasswordReset: async ({ user }) => {
        await db
          .update(schema.user)
          .set({ emailVerified: true })
          .where(eq(schema.user.id, user.id));
      },
    },

    emailVerification: {
      sendOnSignUp: true,
      // A new link for someone who tries to sign in without having used theirs.
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: CONFIRM_DAYS * DAY,
      sendVerificationEmail: async ({ user, url }) => {
        // The link goes on to the page that the site asked for.
        const { pathname, search } = new URL(url);
        mailer.sendSparingly(user.email, 'confirm-email', () =>
          confirmEmail(user, `${pathname}${search}`),
        );
      },
    },

    socialProviders: google ? { google } : {},

    account: {
      accountLinking: {
        // Someone who is signed in can connect any Google account of theirs.
        allowDifferentEmails: true,
      },
    },

    user: {
      additionalFields: {
        role: { type: 'string', input: false, defaultValue: 'reader' },
        locationId: { type: 'number', input: false, required: false },
        notificationsSeenAt: { type: 'date', input: false, required: false },
        haltedAt: { type: 'date', input: false, required: false },
      },
      // An identity provider may only speak for people at its own domain.
      validateUserInfo: async ({ user, source }, { context }) => {
        if (!source.sso) return;
        const adapter = await getCurrentAdapter(context.adapter);
        const provider = await adapter.findOne<{ domain: string }>({
          model: 'ssoProvider',
          where: [{ field: 'providerId', value: source.sso.providerId }],
        });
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

    hooks: {
      // What signing up needs from the database, before its transaction starts.
      before: createAuthMiddleware(async ({ path, body, context }) => {
        if (path !== '/sign-up/email') return;
        const city = cityName.safeParse(body?.city);
        if (!city.success) {
          throw new APIError('BAD_REQUEST', {
            message: city.error.issues[0]?.message ?? 'Choose your city',
          });
        }
        const { email, password } = body;
        if (typeof email === 'string' && typeof password === 'string') {
          await dropOtherPassword(db, email, (hash) =>
            context.password.verify({ hash, password }),
          );
        }
        const { id: cityId } = await locations.findOrCreate(city.data);
        return { context: { body: { ...body, cityId } } };
      }),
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
                data: {
                  ...newUser,
                  name: name || newUser.email,
                  role: 'reader',
                  // An identity provider speaks for the addresses at its own
                  // domain. validateUserInfo has checked that this is one.
                  ...(context?.path.startsWith('/sso/') && {
                    emailVerified: true,
                  }),
                },
              };
            }

            if (name.length < 2) {
              throw new APIError('BAD_REQUEST', {
                message: 'Enter your full name',
              });
            }
            const { cityId } = context.body as { cityId: number };
            return {
              data: { ...newUser, name, role: 'reader', locationId: cityId },
            };
          },
        },
      },
      account: {
        create: { after: readGoogleProfile },
        update: { after: readGoogleProfile },
      },
      session: {
        create: {
          // Every way of signing in ends here, so this is where people who may
          // not come in are stopped. The sign-in page explains each code.
          before: async ({ userId }, context) => {
            if (!context) return false;
            const adapter = await getCurrentAdapter(context.context.adapter);
            const person = await adapter.findOne<{
              emailVerified: boolean;
              haltedAt: Date | null;
            }>({ model: 'user', where: [{ field: 'id', value: userId }] });
            if (person?.haltedAt) {
              // This one is a link in an email, so a page has to come of it.
              if (context.path === '/verify-email') {
                throw context.redirect('/sign-in?error=account_halted');
              }
              throw new APIError('FORBIDDEN', {
                code: 'account_halted',
                message: 'Your account is on hold. Ask a librarian about it.',
              });
            }
            if (!person?.emailVerified) {
              throw new APIError('FORBIDDEN', {
                code: 'email_not_verified',
                message: 'Confirm your email address first',
              });
            }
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
