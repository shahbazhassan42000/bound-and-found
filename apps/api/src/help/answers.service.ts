import { Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { SessionUser } from '../common/access.js';
import type { Faq, ManagedFaq } from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { faq, faqWording, user } from '../database/schema.js';
import {
  type FaqForm,
  LONGEST_WORDING,
  MOST_WORDINGS,
} from './help.schema.js';
import { findAnswer, plain } from './match.js';

export type Found =
  | { kind: 'answer'; faq: Faq }
  | { kind: 'suggestions'; faqs: Faq[] }
  | { kind: 'none' };

const mostAsked = [desc(faq.asked), asc(faq.id)];

/** What the bot knows, how it finds it, and how it learns more. */
@Injectable()
export class AnswersService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  list(): Promise<Faq[]> {
    return this.db
      .select({ id: faq.id, question: faq.question, answer: faq.answer })
      .from(faq)
      .orderBy(...mostAsked);
  }

  async managed(): Promise<ManagedFaq[]> {
    const [rows, wordings] = await Promise.all([
      this.db
        .select({
          id: faq.id,
          question: faq.question,
          answer: faq.answer,
          asked: faq.asked,
          helped: faq.helped,
          updatedAt: faq.updatedAt,
          updatedByName: user.name,
        })
        .from(faq)
        .leftJoin(user, eq(user.id, faq.updatedBy))
        .orderBy(...mostAsked),
      this.wordings(),
    ]);
    return rows.map((row) => ({
      ...row,
      updatedAt: row.updatedAt.toISOString(),
      wordings: wordings.get(row.id) ?? [],
    }));
  }

  async find(question: string): Promise<Found> {
    const [faqs, wordings] = await Promise.all([this.list(), this.wordings()]);
    const match = findAnswer(
      question,
      faqs.map((one) => ({
        id: one.id,
        phrasings: [one.question, ...(wordings.get(one.id) ?? [])],
      })),
    );
    const byId = new Map(faqs.map((one) => [one.id, one]));
    switch (match.kind) {
      case 'answer':
        return { kind: 'answer', faq: byId.get(match.id)! };
      case 'suggestions':
        return {
          kind: 'suggestions',
          faqs: match.ids.map((id) => byId.get(id)!),
        };
      case 'none':
        return match;
    }
  }

  /** The next reader who asks it this way gets the answer straight away. */
  async learn(tx: Transaction, faqId: number, wording: string): Promise<void> {
    if (wording.length > LONGEST_WORDING) return;
    const [known] = await tx
      .select({ id: faq.id, question: faq.question })
      .from(faq)
      .where(eq(faq.id, faqId))
      .for('update');
    if (!known) return;
    const wordings = await tx
      .select({ wording: faqWording.wording })
      .from(faqWording)
      .where(eq(faqWording.faqId, faqId));
    const isNew = [known.question, ...wordings.map((one) => one.wording)].every(
      (one) => plain(one) !== plain(wording),
    );
    if (!isNew || wordings.length >= MOST_WORDINGS) return;
    await tx
      .insert(faqWording)
      .values({ faqId, wording, learned: true })
      .onConflictDoNothing();
  }

  /**
   * It was the wrong answer after all. Only what the bot picked up from readers
   * is forgotten: one reader cannot undo what a librarian wrote.
   */
  async unlearn(tx: Transaction, faqId: number, wording: string) {
    const learned = await tx
      .select({ id: faqWording.id, wording: faqWording.wording })
      .from(faqWording)
      .where(and(eq(faqWording.faqId, faqId), eq(faqWording.learned, true)));
    const wrong = learned.filter((one) => plain(one.wording) === plain(wording));
    if (wrong.length === 0) return;
    await tx.delete(faqWording).where(
      inArray(
        faqWording.id,
        wrong.map(({ id }) => id),
      ),
    );
  }

  async add(librarian: SessionUser, form: FaqForm): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(faq)
        .values({
          question: form.question,
          answer: form.answer,
          updatedBy: librarian.id,
        })
        .returning({ id: faq.id });
      await this.setWordings(tx, row!.id, form.wordings);
    });
  }

  async change(
    librarian: SessionUser,
    id: number,
    form: FaqForm,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(faq)
        .set({
          question: form.question,
          answer: form.answer,
          updatedBy: librarian.id,
        })
        .where(eq(faq.id, id))
        .returning({ id: faq.id });
      if (!row) throw noSuchAnswer();
      await this.setWordings(tx, id, form.wordings);
    });
  }

  async remove(id: number): Promise<void> {
    const [row] = await this.db
      .delete(faq)
      .where(eq(faq.id, id))
      .returning({ id: faq.id });
    if (!row) throw noSuchAnswer();
  }

  /** Once a librarian has saved them, they are all the librarian's. */
  private async setWordings(tx: Transaction, faqId: number, all: string[]) {
    await tx.delete(faqWording).where(eq(faqWording.faqId, faqId));
    if (all.length === 0) return;
    await tx
      .insert(faqWording)
      .values(all.map((wording) => ({ faqId, wording })))
      .onConflictDoNothing();
  }

  private async wordings(): Promise<Map<number, string[]>> {
    const rows = await this.db
      .select({ faqId: faqWording.faqId, wording: faqWording.wording })
      .from(faqWording)
      .orderBy(asc(faqWording.id));
    const byFaq = new Map<number, string[]>();
    for (const { faqId, wording } of rows) {
      byFaq.set(faqId, [...(byFaq.get(faqId) ?? []), wording]);
    }
    return byFaq;
  }
}

const noSuchAnswer = () =>
  new NotFoundException('That answer is no longer there');
