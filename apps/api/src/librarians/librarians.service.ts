import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, inArray, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { dropWaysIn } from '../auth/claim-address.js';
import { createPasswordLink } from '../auth/password-links.js';
import type { SessionUser } from '../common/access.js';
import { accountStatus, hasJoined } from '../common/accounts.js';
import { env } from '../config/env.js';
import type { Librarian, LibrarianInvite } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { profile, user } from '../database/schema.js';
import { Mailer } from '../mail/mailer.js';
import { librarianInvite, librarianPromoted } from '../mail/templates.js';

export const inviteForm = z.object({
  name: z
    .string('Enter their name')
    .trim()
    .min(2, 'Enter their name')
    .max(100, 'That name is too long')
    .transform((name) => name.replace(/\s+/g, ' ')),
  email: z
    .string('Enter their email')
    .trim()
    .toLowerCase()
    .pipe(z.email('Enter an email address like name@example.com')),
});
export type InviteForm = z.infer<typeof inviteForm>;

@Injectable()
export class LibrariansService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly mailer: Mailer,
  ) {}

  async list(): Promise<Librarian[]> {
    const rows = await this.rows().orderBy(asc(user.role), asc(user.createdAt));
    return rows.map(toLibrarian);
  }

  /**
   * Adds a librarian. A new person gets a link to set their password. Someone
   * who already reads here keeps their account and gains the desk.
   */
  async invite(form: InviteForm): Promise<LibrarianInvite> {
    const [existing] = await this.db
      .select({
        id: user.id,
        role: user.role,
        haltedAt: user.haltedAt,
        emailVerified: user.emailVerified,
      })
      .from(user)
      .where(eq(user.email, form.email));

    if (existing && existing.role !== 'reader') {
      throw new ConflictException('That person is already a librarian');
    }
    if (existing?.haltedAt) throw isOnHold();
    if (existing) {
      await this.db.transaction(async (tx) => {
        await tx
          .update(user)
          .set({ role: 'librarian' })
          .where(eq(user.id, existing.id));
        // A stranger may have joined with this address, and must not come to
        // the desk with a password of theirs. Only our link leads there now.
        if (!existing.emailVerified) await dropWaysIn(tx, existing.id);
      });
      const librarian = await this.one(existing.id);
      // They have never been in, so they need a password to start with.
      if (librarian.status !== 'active') return this.sendInvite(existing.id);
      const outcome = await this.mailer.send(
        librarian.email,
        librarianPromoted(librarian),
      );
      return { librarian, inviteUrl: null, emailed: outcome === 'sent' };
    }

    const [added] = await this.db
      .insert(user)
      .values({
        id: randomUUID(),
        name: form.name,
        email: form.email,
        role: 'librarian',
      })
      .onConflictDoNothing({ target: user.email })
      .returning({ id: user.id });
    if (!added) {
      throw new ConflictException('Someone just added that email. Try again.');
    }
    return this.sendInvite(added.id);
  }

  async resend(id: string): Promise<LibrarianInvite> {
    const librarian = await this.one(id);
    if (librarian.status === 'on_hold') throw isOnHold();
    if (librarian.status === 'active') {
      throw new ConflictException('They have already set up their account');
    }
    return this.sendInvite(id);
  }

  /**
   * Takes the desk away. Someone who never joined is deleted. Anyone else goes
   * back to being a reader, so the loans they arranged keep their history.
   */
  async remove(admin: SessionUser, id: string): Promise<void> {
    const librarian = await this.one(id);
    if (id === admin.id) {
      throw new ConflictException('You cannot remove yourself');
    }
    if (librarian.role === 'admin') {
      throw new ConflictException('An admin cannot be removed here');
    }
    if (librarian.status === 'invited') {
      await this.db.delete(user).where(eq(user.id, id));
    } else {
      await this.db.update(user).set({ role: 'reader' }).where(eq(user.id, id));
    }
  }

  private async sendInvite(id: string): Promise<LibrarianInvite> {
    const librarian = await this.one(id);
    const { token, path } = await createPasswordLink(this.db, id);
    // Waits for the mail server, so the page can say whether it went out.
    const outcome = await this.mailer.send(
      librarian.email,
      librarianInvite(librarian, token),
    );
    return {
      librarian,
      inviteUrl: `${env.appUrl}${path}`,
      emailed: outcome === 'sent',
    };
  }

  private async one(id: string): Promise<Librarian> {
    const [row] = await this.rows(eq(user.id, id));
    if (!row) throw new NotFoundException('That librarian does not exist');
    return toLibrarian(row);
  }

  private rows(where?: SQL) {
    return this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tag: profile.tag,
        createdAt: user.createdAt,
        haltedAt: user.haltedAt,
        emailVerified: user.emailVerified,
        joined: hasJoined,
      })
      .from(user)
      .leftJoin(profile, eq(profile.userId, user.id))
      .where(and(inArray(user.role, ['admin', 'librarian']), where))
      .$dynamic();
  }
}

const isOnHold = () =>
  new ConflictException(
    'That person is on hold. Let them back in first, under Users.',
  );

type Row = Awaited<ReturnType<LibrariansService['rows']>>[number];

const toLibrarian = ({
  haltedAt,
  emailVerified,
  joined,
  createdAt,
  role,
  ...rest
}: Row): Librarian => ({
  ...rest,
  role: role === 'admin' ? 'admin' : 'librarian',
  status: accountStatus({ haltedAt, joined, emailVerified }),
  createdAt: createdAt.toISOString(),
});
