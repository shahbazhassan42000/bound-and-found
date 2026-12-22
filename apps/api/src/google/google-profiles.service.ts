import {
  BadGatewayException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { FilledIn, GoogleDetail } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { account, profile } from '../database/schema.js';
import { PictureStorage } from '../pictures/picture-storage.js';
import { downloadPicture } from '../pictures/remote-picture.js';
import {
  detailsFrom,
  type GoogleDetails,
  type GooglePerson,
  largerPhoto,
} from './google-person.js';

/**
 * What Google calls the details that a profile here has a place for. It shows
 * people a list of them to agree to. Signing in only needs their name, email
 * address and photo.
 */
export const DETAIL_SCOPES = [
  'https://www.googleapis.com/auth/user.birthday.read',
  'https://www.googleapis.com/auth/user.gender.read',
  'https://www.googleapis.com/auth/user.phonenumbers.read',
  'https://www.googleapis.com/auth/user.addresses.read',
  'https://www.googleapis.com/auth/user.organization.read',
];

const PERSON =
  'https://people.googleapis.com/v1/people/me?personFields=' +
  'addresses,biographies,birthdays,genders,occupations,organizations,phoneNumbers,photos';
const WHO_SIGNED_IN = 'https://openidconnect.googleapis.com/v1/userinfo';
const PHOTO_HOSTS = [/^lh\d+\.googleusercontent\.com$/];

/** Someone may be waiting to be signed in, so Google does not get long. */
const PATIENCE_MS = 6_000;

/** The columns that Google can fill in, and what each is called on the site. */
const COLUMNS = {
  photoKey: 'photo',
  phone: 'phone',
  address: 'address',
  occupation: 'occupation',
  bio: 'bio',
  gender: 'gender',
  birthDate: 'birthDate',
} satisfies Partial<Record<keyof typeof profile.$inferSelect, GoogleDetail>>;
type Column = keyof typeof COLUMNS;

const isGoogle = (userId: string) =>
  and(eq(account.userId, userId), eq(account.providerId, 'google'));

/** Fills in the blanks on a profile from the person's own Google account. */
@Injectable()
export class GoogleProfiles {
  private readonly logger = new Logger('Google');

  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly pictures: PictureStorage,
  ) {}

  /**
   * Runs whenever someone signs in with Google, and does something the first
   * time. Nobody is kept out because this went wrong.
   */
  async onSignIn({
    userId,
    accessToken,
  }: {
    userId: string;
    accessToken?: string | null;
  }): Promise<void> {
    if (!accessToken) return;
    try {
      const [known] = await this.db
        .select({ readAt: profile.googleReadAt })
        .from(profile)
        .where(eq(profile.userId, userId));
      if (!known?.readAt) await this.fillIn(userId, accessToken);
    } catch (error) {
      this.logger.warn(`Could not read a Google profile: ${String(error)}`);
    }
  }

  /** For someone who has just come back from Google, having asked for this. */
  async fillInNow(userId: string): Promise<FilledIn> {
    const [linked] = await this.db
      .select({
        accessToken: account.accessToken,
        isFresh: sql<boolean>`coalesce(${account.accessTokenExpiresAt} > now(), true)`,
      })
      .from(account)
      .where(isGoogle(userId))
      .orderBy(desc(account.updatedAt))
      .limit(1);
    if (!linked?.accessToken || !linked.isFresh) {
      throw new ConflictException('Connect your Google account first');
    }
    const { added, refused } = await this.fillIn(
      userId,
      linked.accessToken,
    ).catch((error: unknown) => {
      this.logger.warn(`Could not read a Google profile: ${String(error)}`);
      return { added: [], refused: true };
    });
    if (refused && added.length === 0) {
      throw new BadGatewayException(
        'Google did not share your details with us. You can fill them in yourself below.',
      );
    }
    return { added };
  }

  /** They have to be able to get back in, so a password has to exist. */
  async disconnect(userId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const ways = await tx
        .select({ provider: account.providerId })
        .from(account)
        .where(eq(account.userId, userId))
        .for('update');
      if (ways.every(({ provider }) => provider === 'google')) {
        throw new ConflictException(
          'Set a password first, or you would have no way to sign in',
        );
      }
      await tx.delete(account).where(isGoogle(userId));
    });
  }

  private async fillIn(userId: string, accessToken: string) {
    const { details, refused } = await this.read(accessToken);
    const { photoUrl, ...about } = details;
    const [before] = await this.db
      .select()
      .from(profile)
      .where(eq(profile.userId, userId));
    const photoKey =
      photoUrl && !before?.photoKey ? await this.keepPhoto(photoUrl) : null;

    const found: Pick<typeof profile.$inferInsert, Column> = {
      ...about,
      photoKey,
    };
    const columns = Object.keys(COLUMNS) as Column[];
    const [after] = await this.db
      .insert(profile)
      .values({ userId, ...found, googleReadAt: new Date() })
      .onConflictDoUpdate({
        target: profile.userId,
        set: {
          // Whatever they have said themselves stays.
          ...Object.fromEntries(
            columns.map((column) => [
              column,
              sql`coalesce(${profile[column]}, excluded.${sql.identifier(profile[column].name)})`,
            ]),
          ),
          googleReadAt: new Date(),
        },
      })
      .returning();
    // They saved a photo of their own while Google's was on its way.
    if (photoKey && after?.photoKey !== photoKey) {
      await this.pictures.remove(photoKey);
    }
    return {
      refused,
      added: columns
        .filter(
          (column) =>
            found[column] &&
            !before?.[column] &&
            after?.[column] === found[column],
        )
        .map((column) => COLUMNS[column]),
    };
  }

  private async read(
    accessToken: string,
  ): Promise<{ details: GoogleDetails; refused: boolean }> {
    const ask = (url: string) =>
      fetch(url, {
        headers: { authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(PATIENCE_MS),
      });
    const person = await ask(PERSON);
    if (person.ok) {
      const details = detailsFrom((await person.json()) as GooglePerson);
      return { details, refused: false };
    }

    // The People API has to be switched on in Google Cloud. Without it there is
    // still the photo that comes with signing in.
    this.logger.warn(
      `The People API answered ${person.status}: ${(await person.text()).replace(/\s+/g, ' ').slice(0, 300)}`,
    );
    const who = await ask(WHO_SIGNED_IN);
    if (!who.ok) throw new Error(`Google answered ${who.status}`);
    const { picture } = (await who.json()) as { picture?: string };
    return {
      details: {
        ...detailsFrom({}),
        photoUrl: picture ? largerPhoto(picture) : null,
      },
      refused: true,
    };
  }

  private async keepPhoto(url: string): Promise<string | null> {
    try {
      const photo = await downloadPicture(url, PHOTO_HOSTS);
      return await this.pictures.save('photos', photo);
    } catch (error) {
      this.logger.warn(`Could not keep a Google photo: ${String(error)}`);
      return null;
    }
  }
}
