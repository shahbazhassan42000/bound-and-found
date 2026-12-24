import { Injectable, Logger } from '@nestjs/common';
import { createRealtime, rawSql } from '@neon/realtime/server';
import { env } from '../config/env.js';
import type {
  HelpChatRow,
  HelpMessage,
  HelpPerson,
  HelpWatcher,
  LiveRows,
} from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';

/** How much of a chat, and of the list of them, is shown. */
const MESSAGES = 200;
const CHATS = 200;

/** One SELECT. Neon Realtime cannot follow one that asks for the time. */
interface LiveSql<Row> {
  text: string;
  values: (string | number)[];
  readonly row?: Row;
}

/*
 * Each query checks for itself that the person may see the rows. That check
 * is followed live as well: a librarian who stops being one, or a reader put on
 * hold, stops getting them at once.
 */
const isStaff = (parameter: string) => `exists (
  select 1 from "user" staff
  where staff.id = ${parameter}
    and staff.role in ('admin', 'librarian')
    and staff.halted_at is null
)`;
const isMine = (parameter: string) => `(
  chat.reader_id = ${parameter}
  and exists (
    select 1 from "user" me
    where me.id = ${parameter} and me.halted_at is null
  )
)`;

/** Whose chat to show: the reader's own, or any one at the desk. */
export type Seat =
  { readerId: string } | { librarianId: string; chatId: number };

const seated = (seat: Seat): [where: string, values: (string | number)[]] =>
  'readerId' in seat
    ? [isMine('$1'), [seat.readerId]]
    : [
        `chat.id = $2::int and ${isStaff('$1')}`,
        [seat.librarianId, seat.chatId],
      ];

/** The newest messages, newest first. */
export function messagesIn(seat: Seat): LiveSql<HelpMessage> {
  const [where, values] = seated(seat);
  return {
    text: `
      select message.id, message.sender, message.author_id as "authorId",
        author.name as "authorName", message.kind, message.body,
        message.voice_seconds as "voiceSeconds", message.topics,
        message.helped, message.created_at as "sentAt"
      from help_message message
      inner join help_chat chat on chat.id = message.chat_id
      left join "user" author on author.id = message.author_id
      where ${where}
      order by message.id desc
      limit ${MESSAGES}`,
    values,
  };
}

/** Everyone who has opened a chat, and how the chat stands. */
export function peopleIn(seat: Seat): LiveSql<HelpPerson> {
  const [where, values] = seated(seat);
  return {
    text: `
      select person.id, person.name,
        coalesce(person.id = chat.reader_id, false) as "isReader",
        presence.seen_at as "seenAt", presence.typing_at as "typingAt",
        presence.read_id as "readId", chat.status
      from help_chat chat
      left join help_presence presence on presence.chat_id = chat.id
      left join "user" person on person.id = presence.user_id
      where ${where}
      order by person.name, person.id`,
    values,
  };
}

/** Every chat, for the desk. Whoever has waited longest is first. */
export const allChats = (librarianId: string): LiveSql<HelpChatRow> => ({
  text: `
    select chat.id, chat.status, chat.waiting_since as "waitingSince",
      reader.id as "readerId", reader.name as "readerName",
      last.sender as "lastSender", last.kind as "lastKind",
      last.body as "lastBody", last.created_at as "lastAt"
    from help_chat chat
    inner join "user" reader on reader.id = chat.reader_id
    left join help_message last on last.id = (
      select max(message.id) from help_message message
      where message.chat_id = chat.id and message.sender <> 'bot'
    )
    where ${isStaff('$1')}
    order by chat.waiting_since asc nulls last, last.id desc nulls last, chat.id
    limit ${CHATS}`,
  values: [librarianId],
});

/** Which librarians have which chats open. */
export const allWatchers = (librarianId: string): LiveSql<HelpWatcher> => ({
  text: `
    select presence.chat_id as "chatId", person.id, person.name,
      presence.seen_at as "seenAt", presence.typing_at as "typingAt"
    from help_presence presence
    inner join help_chat chat on chat.id = presence.chat_id
    inner join "user" person on person.id = presence.user_id
    where presence.seen_at is not null
      and person.id <> chat.reader_id
      and ${isStaff('$1')}
    order by presence.chat_id, person.name, person.id`,
  values: [librarianId],
});

/**
 * Hands out rows with a pass to follow them. The browser then hears of changes
 * from the database itself, through Neon Realtime, and never asks us again
 * but to renew the pass. It cannot read or change what the pass is for.
 */
@Injectable()
export class Live {
  private readonly logger = new Logger('Live');
  private readonly url = env.NEON_REALTIME_URL;
  private readonly realtime =
    env.NEON_REALTIME_URL && env.NEON_REALTIME_SECRET
      ? createRealtime({
          secret: env.NEON_REALTIME_SECRET,
          db: new URL(env.DATABASE_URL).pathname.slice(1),
        })
      : null;

  constructor(@InjectDatabase() private readonly db: Database) {}

  async rows<Row>({ text, values }: LiveSql<Row>): Promise<LiveRows<Row>> {
    const [{ rows }, live] = await Promise.all([
      this.db.$client.query<Row & object>(text, values),
      this.pass({ text, values }),
    ]);
    return { rows, live, now: new Date().toISOString() };
  }

  /** Null when it cannot be had. The page asks every few seconds instead. */
  private async pass<Row>({ text, values }: LiveSql<Row>) {
    if (!this.realtime || !this.url) return null;
    try {
      const query = await this.realtime.seal({ query: rawSql(text, values) });
      return { url: this.url, query };
    } catch (error) {
      this.logger.error(`No live pass: ${String(error)}`);
      return null;
    }
  }
}
