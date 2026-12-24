import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, gt, isNotNull, ne, sql } from 'drizzle-orm';
import { librariansWanting } from '../alerts/who-wants.js';
import type { SessionUser } from '../common/access.js';
import type { HelpChatReader } from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  faq,
  helpChat,
  helpMessage,
  helpPresence,
  user,
} from '../database/schema.js';
import { Mailer } from '../mail/mailer.js';
import { questionAnswered, questionWaiting } from '../mail/templates.js';
import { AnswersService, type Found } from './answers.service.js';
import type { PresenceForm } from './help.schema.js';
import { pleasantry, wantsAPerson } from './match.js';
import { type Sound, VoiceStorage } from './voice-storage.js';

/** Enough for a lively chat, and few enough that nobody can flood it. */
const MOST_MESSAGES = 40;
const MOST_MESSAGES_IN = sql`interval '10 minutes'`;
/** Someone who has not been heard from for this long has gone. */
const STILL_HERE = sql`interval '45 seconds'`;
/** After a librarian's last word, the bot keeps out of it for this long. */
const LIBRARIAN_HAS_IT_MS = 12 * 60 * 60 * 1000;
/** While a chat goes back and forth, the librarians are not emailed again. */
const TELL_AGAIN_MS = 30 * 60 * 1000;

const SAYS = {
  hello:
    'Hello! Ask me anything about borrowing, returning or lending books. If I do not know, I will ask a librarian.',
  thanks: 'You are welcome. Happy reading!',
  suggestions: 'Did you mean one of these?',
  handover:
    'I do not have an answer to that, so I have asked the librarians. Their answer will appear here, and we will email you if you are away.',
  handoverVoice:
    'I cannot listen to voice notes, so I have passed yours to the librarians. Their answer will appear here, and we will email you if you are away.',
  handoverAsked:
    'I have asked the librarians. Their answer will appear here, and we will email you if you are away.',
};

type Chat = typeof helpChat.$inferSelect;
/** What someone says: words, or a voice note that is already stored. */
type Said = { text: string } | { voiceKey: string; seconds: number };

/**
 * A reader's one conversation. The bot answers what it can. What it cannot goes
 * to the librarians, and the bot stays quiet while one of them has it.
 */
@Injectable()
export class ChatsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly answers: AnswersService,
    private readonly voices: VoiceStorage,
    private readonly mailer: Mailer,
  ) {}

  /* ---------------------------- the reader ---------------------------- */

  async ask(reader: SessionUser, text: string): Promise<void> {
    const found = await this.answers.find(text);
    await this.fromReader(reader, { text }, (tx, chat, aboutId) =>
      this.respond(tx, chat, aboutId, text, found),
    );
  }

  async askAloud(
    reader: SessionUser,
    seconds: number,
    file: Buffer | undefined,
  ): Promise<void> {
    await this.storeVoice(seconds, file, (said) =>
      this.fromReader(reader, said, async (tx, chat, aboutId) => {
        if (chat.status !== 'bot') return this.queue(tx, chat);
        return this.handOver(tx, chat, aboutId, SAYS.handoverVoice);
      }),
    );
  }

  /** One of the bot's suggestions was what they meant, or none of them was. */
  async choose(
    reader: SessionUser,
    messageId: number,
    faqId: number | null,
  ): Promise<void> {
    await this.react(reader, messageId, 'suggestions', async (tx, chat, said) => {
      if (faqId === null) {
        await this.mark(tx, messageId, false);
        return this.handOver(tx, chat, said.aboutId, SAYS.handoverAsked);
      }
      const [chosen] = said.topics?.some(({ id }) => id === faqId)
        ? await tx.select().from(faq).where(eq(faq.id, faqId))
        : [];
      if (!chosen) throw new BadRequestException('Choose one of those');
      await this.mark(tx, messageId, true);
      await this.give(tx, chat, said.aboutId, chosen);
      if (said.about) await this.answers.learn(tx, faqId, said.about);
      return false;
    });
  }

  /** Whether an answer helped. If not, a librarian is asked. */
  async rate(
    reader: SessionUser,
    messageId: number,
    helped: boolean,
  ): Promise<void> {
    await this.react(reader, messageId, 'answer', async (tx, chat, said) => {
      await this.mark(tx, messageId, helped);
      const faqId = said.topics?.[0]?.id;
      if (helped) {
        if (faqId === undefined) return false;
        await tx
          .update(faq)
          .set({ helped: sql`${faq.helped} + 1`, updatedAt: faq.updatedAt })
          .where(eq(faq.id, faqId));
        if (said.about) await this.answers.learn(tx, faqId, said.about);
        return false;
      }
      if (faqId !== undefined && said.about) {
        await this.answers.unlearn(tx, faqId, said.about);
      }
      return this.handOver(tx, chat, said.aboutId, SAYS.handoverAsked);
    });
  }

  /* --------------------------- the librarians -------------------------- */

  async readerOf(chatId: number): Promise<HelpChatReader> {
    const [reader] = await this.db
      .select({ id: user.id, name: user.name, email: user.email })
      .from(helpChat)
      .innerJoin(user, eq(user.id, helpChat.readerId))
      .where(eq(helpChat.id, chatId));
    if (!reader) throw noSuchChat();
    return reader;
  }

  async reply(librarian: SessionUser, chatId: number, text: string) {
    await this.fromLibrarian(librarian, chatId, { text });
  }

  async replyAloud(
    librarian: SessionUser,
    chatId: number,
    seconds: number,
    file: Buffer | undefined,
  ): Promise<void> {
    await this.storeVoice(seconds, file, (said) =>
      this.fromLibrarian(librarian, chatId, said),
    );
  }

  /** Nothing more to say, so the bot takes the next question. */
  async settle(chatId: number): Promise<void> {
    const [chat] = await this.db
      .update(helpChat)
      .set({ status: 'bot', waitingSince: null, staffToldAt: null })
      .where(eq(helpChat.id, chatId))
      .returning({ id: helpChat.id });
    if (!chat) throw noSuchChat();
  }

  /* ------------------------------ both -------------------------------- */

  /** With no chat number, it is the person's own. */
  async present(
    person: SessionUser,
    form: PresenceForm,
    chatId?: number,
  ): Promise<{ now: string }> {
    const [chat] = await this.db
      .select({
        id: helpChat.id,
        readerId: helpChat.readerId,
        readerToldAt: helpChat.readerToldAt,
      })
      .from(helpChat)
      .where(
        chatId === undefined
          ? eq(helpChat.readerId, person.id)
          : eq(helpChat.id, chatId),
      );
    const now = { now: new Date().toISOString() };
    if (!chat) {
      if (chatId !== undefined) throw noSuchChat();
      return now;
    }
    // Nobody has read further than there is to read.
    const readId = sql<number>`least(${form.readId}::int, (
      select coalesce(max(last.id), 0) from ${helpMessage} last
      where last.chat_id = ${chat.id}
    ))`;
    const seenAt = form.here ? sql`now()` : null;
    const typingAt = form.here && form.typing ? sql`now()` : null;
    await this.db
      .insert(helpPresence)
      .values({ chatId: chat.id, userId: person.id, seenAt, typingAt, readId })
      .onConflictDoUpdate({
        target: [helpPresence.chatId, helpPresence.userId],
        set: {
          seenAt,
          typingAt,
          readId: sql`greatest(${helpPresence.readId}, excluded.read_id)`,
        },
      });
    if (form.here && chat.readerToldAt && chat.readerId === person.id) {
      await this.db
        .update(helpChat)
        .set({ readerToldAt: null })
        .where(eq(helpChat.id, chat.id));
    }
    return now;
  }

  /** A voice note, for the reader whose chat it is in and for librarians. */
  async listen(
    person: SessionUser,
    messageId: number,
    range?: string,
  ): Promise<Sound> {
    const [row] = await this.db
      .select({ key: helpMessage.voiceKey, readerId: helpChat.readerId })
      .from(helpMessage)
      .innerJoin(helpChat, eq(helpChat.id, helpMessage.chatId))
      .where(eq(helpMessage.id, messageId));
    const allowed = row?.readerId === person.id || person.role !== 'reader';
    const sound =
      row?.key && allowed ? await this.voices.open(row.key, range) : null;
    if (!sound) throw new NotFoundException('No such voice note');
    return sound;
  }

  /* ----------------------------- the parts ----------------------------- */

  /** Adds a reader's message, and does what comes of it all in one go. */
  private async fromReader(
    reader: SessionUser,
    said: Said,
    then: (tx: Transaction, chat: Chat, aboutId: number) => Promise<boolean>,
  ): Promise<void> {
    const tell = await this.db.transaction(async (tx) => {
      const chat = await this.lockOwn(tx, reader.id);
      const lately = await tx.$count(
        helpMessage,
        and(
          eq(helpMessage.chatId, chat.id),
          eq(helpMessage.sender, 'reader'),
          gt(helpMessage.createdAt, sql`now() - ${MOST_MESSAGES_IN}`),
        ),
      );
      if (lately >= MOST_MESSAGES) {
        throw new HttpException(
          'That is a lot of messages. Wait a few minutes, then go on.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const id = await this.write(tx, chat.id, 'reader', said, reader.id);
      return then(tx, chat, id);
    });
    if (tell) this.tellLibrarians(reader, 'text' in said ? said.text : null);
  }

  /** What the bot does with a message. True if librarians should be emailed. */
  private async respond(
    tx: Transaction,
    chat: Chat,
    aboutId: number,
    text: string,
    found: Found,
  ): Promise<boolean> {
    const polite = pleasantry(text);
    // A "thank you" to a librarian is not one more thing for them to answer.
    if (chat.status === 'answered') {
      return polite === 'thanks' ? false : this.queue(tx, chat);
    }
    if (polite && chat.status === 'waiting') return false;
    if (polite) {
      await this.say(tx, chat.id, { body: SAYS[polite] });
      return false;
    }
    if (chat.status === 'waiting') {
      // They can still be helped with something else in the meantime.
      if (found.kind === 'answer') await this.give(tx, chat, aboutId, found.faq);
      return false;
    }
    if (wantsAPerson(text)) {
      return this.handOver(tx, chat, aboutId, SAYS.handoverAsked);
    }
    switch (found.kind) {
      case 'answer':
        await this.give(tx, chat, aboutId, found.faq);
        return false;
      case 'suggestions':
        await this.say(tx, chat.id, {
          kind: 'suggestions',
          body: SAYS.suggestions,
          topics: found.faqs.map(({ id, question }) => ({ id, question })),
          aboutId,
        });
        return false;
      case 'none':
        return this.handOver(tx, chat, aboutId, SAYS.handover);
    }
  }

  private async give(
    tx: Transaction,
    chat: Chat,
    aboutId: number | null,
    { id, question, answer }: { id: number; question: string; answer: string },
  ): Promise<void> {
    await this.say(tx, chat.id, {
      kind: 'answer',
      body: answer,
      topics: [{ id, question }],
      aboutId,
    });
    await tx
      .update(faq)
      .set({ asked: sql`${faq.asked} + 1`, updatedAt: faq.updatedAt })
      .where(eq(faq.id, id));
  }

  /** Passes a question the bot could not answer to the librarians. */
  private async handOver(
    tx: Transaction,
    chat: Chat,
    aboutId: number | null,
    body: string,
  ): Promise<boolean> {
    await this.say(tx, chat.id, { kind: 'handover', body, aboutId });
    return this.queue(tx, chat);
  }

  /**
   * Leaves a chat waiting for a librarian. True if they should be emailed: not
   * again while it is still waiting, nor in the middle of a conversation that
   * one of them is there for.
   */
  private async queue(tx: Transaction, chat: Chat): Promise<boolean> {
    const talking =
      chat.status === 'answered' &&
      ((chat.staffToldAt !== null &&
        Date.now() - chat.staffToldAt.getTime() < TELL_AGAIN_MS) ||
        (await tx.$count(
          helpPresence,
          and(
            eq(helpPresence.chatId, chat.id),
            ne(helpPresence.userId, chat.readerId),
            gt(helpPresence.seenAt, sql`now() - ${STILL_HERE}`),
          ),
        )) > 0);
    const tell = chat.status !== 'waiting' && !talking;
    await tx
      .update(helpChat)
      .set({
        status: 'waiting',
        waitingSince: chat.waitingSince ?? new Date(),
        ...(tell && { staffToldAt: new Date() }),
      })
      .where(eq(helpChat.id, chat.id));
    return tell;
  }

  private async fromLibrarian(
    librarian: SessionUser,
    chatId: number,
    said: Said,
  ): Promise<void> {
    const away = await this.db.transaction(async (tx) => {
      const [chat] = await tx
        .select()
        .from(helpChat)
        .where(eq(helpChat.id, chatId))
        .for('update');
      if (!chat) throw noSuchChat();
      if (chat.readerId === librarian.id) {
        throw new ConflictException(
          'This is your own question, so another librarian answers it.',
        );
      }
      await this.write(tx, chat.id, 'librarian', said, librarian.id);
      const here = await tx.$count(
        helpPresence,
        and(
          eq(helpPresence.chatId, chat.id),
          eq(helpPresence.userId, chat.readerId),
          gt(helpPresence.seenAt, sql`now() - ${STILL_HERE}`),
        ),
      );
      // One email is enough until they come back and look.
      const tell = here === 0 && chat.readerToldAt === null;
      await tx
        .update(helpChat)
        .set({
          status: 'answered',
          waitingSince: null,
          answeredAt: new Date(),
          ...(tell && { readerToldAt: new Date() }),
        })
        .where(eq(helpChat.id, chat.id));
      if (!tell) return null;
      const [reader] = await tx
        .select({ name: user.name, email: user.email })
        .from(user)
        .where(eq(user.id, chat.readerId));
      return reader ?? null;
    });
    if (!away) return;
    this.mailer.sendLater([
      {
        to: away.email,
        email: questionAnswered({
          reader: away,
          librarianName: librarian.name,
          text: 'text' in said ? said.text : null,
        }),
      },
    ]);
  }

  /** Something the reader did with one of the bot's messages. Once only. */
  private async react(
    reader: SessionUser,
    messageId: number,
    kind: 'answer' | 'suggestions',
    then: (
      tx: Transaction,
      chat: Chat,
      said: {
        topics: { id: number }[] | null;
        aboutId: number | null;
        about: string | null;
      },
    ) => Promise<boolean>,
  ): Promise<void> {
    const about = await this.db.transaction(async (tx) => {
      const chat = await this.lockOwn(tx, reader.id);
      const [said] = await tx
        .select({
          topics: helpMessage.topics,
          aboutId: helpMessage.aboutId,
          helped: helpMessage.helped,
        })
        .from(helpMessage)
        .where(
          and(
            eq(helpMessage.id, messageId),
            eq(helpMessage.chatId, chat.id),
            eq(helpMessage.kind, kind),
          ),
        );
      if (!said) throw new NotFoundException('That message is not there');
      if (said.helped !== null) return null;
      const [asked] = said.aboutId
        ? await tx
            .select({ body: helpMessage.body })
            .from(helpMessage)
            .where(eq(helpMessage.id, said.aboutId))
        : [];
      const question = asked?.body ?? null;
      const tell = await then(tx, chat, { ...said, about: question });
      return tell ? { question } : null;
    });
    if (about) this.tellLibrarians(reader, about.question);
  }

  /** The reader's own chat, held still. It is made the first time. */
  private async lockOwn(tx: Transaction, readerId: string): Promise<Chat> {
    await tx.insert(helpChat).values({ readerId }).onConflictDoNothing();
    const [chat] = await tx
      .select()
      .from(helpChat)
      .where(eq(helpChat.readerId, readerId))
      .for('update');
    const over =
      chat!.status === 'answered' &&
      Date.now() - (chat!.answeredAt?.getTime() ?? 0) > LIBRARIAN_HAS_IT_MS;
    if (!over) return chat!;
    const [free] = await tx
      .update(helpChat)
      .set({ status: 'bot', staffToldAt: null })
      .where(eq(helpChat.id, chat!.id))
      .returning();
    return free!;
  }

  private async write(
    tx: Transaction,
    chatId: number,
    sender: 'reader' | 'librarian',
    said: Said,
    authorId: string,
  ): Promise<number> {
    const [row] = await tx
      .insert(helpMessage)
      .values({
        chatId,
        sender,
        authorId,
        ...('text' in said
          ? { kind: 'text', body: said.text }
          : {
              kind: 'voice',
              voiceKey: said.voiceKey,
              voiceSeconds: said.seconds,
            }),
      })
      .returning({ id: helpMessage.id });
    return row!.id;
  }

  private async say(
    tx: Transaction,
    chatId: number,
    message: Pick<
      typeof helpMessage.$inferInsert,
      'kind' | 'body' | 'topics' | 'aboutId'
    >,
  ): Promise<void> {
    await tx.insert(helpMessage).values({ chatId, sender: 'bot', ...message });
  }

  private async mark(tx: Transaction, messageId: number, helped: boolean) {
    await tx
      .update(helpMessage)
      .set({ helped })
      .where(eq(helpMessage.id, messageId));
  }

  /** Stores a voice note, and clears it away again if it could not be sent. */
  private async storeVoice(
    seconds: number,
    file: Buffer | undefined,
    send: (said: Said) => Promise<void>,
  ): Promise<void> {
    if (!file) throw new BadRequestException('Record something first');
    const voiceKey = await this.voices.save(file);
    try {
      await send({ voiceKey, seconds });
    } catch (error) {
      await this.voices.remove(voiceKey);
      throw error;
    }
  }

  private tellLibrarians(reader: SessionUser, text: string | null): void {
    const letter = this.db
      .select({ id: helpChat.id })
      .from(helpChat)
      .where(eq(helpChat.readerId, reader.id))
      .then(([chat]) => questionWaiting({ reader, text, chatId: chat!.id }));
    this.mailer.sendLater(
      Promise.all([
        letter,
        librariansWanting(this.db, 'questions', ne(user.id, reader.id)),
      ]).then(([email, addresses]) => addresses.map((to) => ({ to, email }))),
    );
  }
}

/** The voice notes in someone's chat, for when their account goes. */
export async function voiceKeysOf(
  tx: Transaction,
  readerId: string,
): Promise<string[]> {
  const rows = await tx
    .select({ key: helpMessage.voiceKey })
    .from(helpMessage)
    .innerJoin(helpChat, eq(helpChat.id, helpMessage.chatId))
    .where(and(eq(helpChat.readerId, readerId), isNotNull(helpMessage.voiceKey)));
  return rows.flatMap(({ key }) => key ?? []);
}

const noSuchChat = () => new NotFoundException('That chat is no longer there');
