import { Injectable, Logger } from '@nestjs/common';
import { waitUntil } from '@vercel/functions';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { createTransport, type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { emailLog } from '../database/schema.js';
import type { Email } from './templates.js';

type Outcome = 'sent' | 'failed' | 'skipped' | 'duplicate';

/** How many of one kind of email a stranger can have us send to an address. */
const MOST_AN_HOUR = 5;

export interface Outgoing {
  to: string;
  email: Email;
}

@Injectable()
export class Mailer {
  private readonly logger = new Logger('Mail');
  private readonly transport: Transporter | null;
  private readonly from: string;

  constructor(@InjectDatabase() private readonly db: Database) {
    const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS } = env;
    this.from = env.MAIL_FROM ?? `Bound and Found <${SMTP_USER ?? 'no-reply@localhost'}>`;

    // A mail server that needs a login is not usable until both halves are set.
    const usable = SMTP_HOST && Boolean(SMTP_USER) === Boolean(SMTP_PASS);
    this.transport = usable
      ? createTransport({
          host: SMTP_HOST,
          port: SMTP_PORT,
          secure: SMTP_SECURE ? SMTP_SECURE === 'true' : SMTP_PORT === 465,
          auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
          connectionTimeout: 10_000,
          greetingTimeout: 10_000,
          socketTimeout: 20_000,
        })
      : null;
  }

  get configured(): boolean {
    return this.transport !== null;
  }

  /**
   * Sends one email and records it. Never throws: a mail server being down must
   * not undo the request that caused the email.
   *
   * With a dedupeKey the email goes out once, however often this is called. A
   * failed attempt frees the key, so the next scheduled run tries again.
   */
  async send(
    to: string,
    email: Email,
    options: { dedupeKey?: string } = {},
  ): Promise<Outcome> {
    let logId: number | undefined;
    try {
      const [row] = await this.db
        .insert(emailLog)
        .values({
          kind: email.kind,
          toEmail: to,
          subject: email.subject,
          dedupeKey: options.dedupeKey,
        })
        .onConflictDoUpdate({
          target: emailLog.dedupeKey,
          set: { status: 'sending', error: null, createdAt: sql`now()` },
          // "sending" for this long means the process died half way.
          setWhere: sql`${emailLog.status} in ('failed', 'skipped')
            or (${emailLog.status} = 'sending' and ${emailLog.createdAt} < now() - interval '15 minutes')`,
        })
        .returning({ id: emailLog.id });
      if (!row) return 'duplicate';
      logId = row.id;

      if (!this.transport) {
        await this.record(logId, 'skipped', 'SMTP is not configured');
        this.logger.warn(
          `SMTP is not configured, so "${email.subject}" was not sent. Set SMTP_PASS in .env.`,
        );
        // On your own machine, show what would have gone out. Never on Vercel:
        // these emails can hold one-time links, and logs are kept.
        if (!env.VERCEL) this.logger.log(`\n${email.text}`);
        return 'skipped';
      }

      await this.transport.sendMail({
        from: this.from,
        to,
        subject: email.subject,
        html: email.html,
        text: email.text,
      });
      await this.record(logId, 'sent');
      return 'sent';
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`Could not send "${email.kind}": ${reason}`);
      if (logId !== undefined) {
        await this.record(logId, 'failed', reason).catch(() => undefined);
      }
      return 'failed';
    }
  }

  /**
   * Sends after the response has gone out, so nobody waits on the mail server.
   * waitUntil keeps the Vercel function alive until the work is done.
   */
  sendLater(emails: Outgoing[] | Promise<Outgoing[]>): void {
    waitUntil(
      (async () => {
        try {
          for (const { to, email } of await emails) await this.send(to, email);
        } catch (error) {
          this.logger.error(`Could not prepare emails: ${String(error)}`);
        }
      })(),
    );
  }

  /**
   * For the emails that anyone can set off by typing in someone's address. The
   * person gets a few an hour at most, so the site cannot be used to fill up an
   * inbox, or to use up what the mail server lets us send.
   */
  sendSparingly(
    to: string,
    kind: Email['kind'],
    write: () => Email | Promise<Email>,
  ): void {
    const lately = this.db.$count(
      emailLog,
      and(
        eq(emailLog.toEmail, to),
        eq(emailLog.kind, kind),
        inArray(emailLog.status, ['sending', 'sent']),
        gt(emailLog.createdAt, sql`now() - interval '1 hour'`),
      ),
    );
    this.sendLater(
      lately.then(async (count) =>
        count < MOST_AN_HOUR ? [{ to, email: await write() }] : [],
      ),
    );
  }

  private async record(
    id: number,
    status: 'sent' | 'failed' | 'skipped',
    error?: string,
  ) {
    await this.db
      .update(emailLog)
      .set({
        status,
        error: error?.slice(0, 500) ?? null,
        sentAt: status === 'sent' ? new Date() : null,
      })
      .where(eq(emailLog.id, id));
  }
}
