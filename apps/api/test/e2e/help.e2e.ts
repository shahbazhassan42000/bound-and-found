import { createRealtimeClient } from '@neon/realtime/client';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import type {
  Faq,
  HelpChatRow,
  HelpMessage,
  HelpPerson,
  HelpWatcher,
  LiveRows,
  ManagedFaq,
  NotificationFeed,
} from '../../src/contract.js';
import {
  email,
  emails,
  joinAsReader,
  linkIn,
  type Problem,
  signInAsAdmin,
  signInAsLibrarian,
  Visitor,
} from './support.js';

const CITY = 'Skardu';
type Someone = Visitor & { email: string };

let ayesha: Someone;
let bilal: Someone;
beforeAll(async () => {
  [ayesha, bilal] = await Promise.all([
    signInAsLibrarian('Ayesha Helping'),
    signInAsLibrarian('Bilal Helping'),
  ]);
});

const say = (reader: Visitor, text: string) =>
  reader.post<Problem>('/api/help/chat/messages', { text });

/** Oldest first, as the page shows them. */
const chatOf = async (reader: Visitor) =>
  (
    await reader.get<LiveRows<HelpMessage>>('/api/help/chat/messages')
  ).body.rows.toReversed();
const last = async (reader: Visitor) => (await chatOf(reader)).at(-1)!;

const atDesk = async (librarian: Visitor, readerName: string) =>
  (
    await librarian.get<LiveRows<HelpChatRow>>('/api/manage/help/chats')
  ).body.rows.find((row) => row.readerName === readerName);

const known = async (question: string) =>
  (await ayesha.get<ManagedFaq[]>('/api/manage/help/answers')).body.find(
    (one) => one.question === question,
  );

/** The start of a real recording, which is all that is looked at. */
const recording = (seconds = '4') => {
  const form = new FormData();
  const sound = Buffer.concat([
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
    Buffer.alloc(996, 7),
  ]);
  form.set('seconds', seconds);
  form.set('voice', new Blob([sound], { type: 'audio/webm' }), 'voice.webm');
  return form;
};

describe.concurrent('the help bot', () => {
  it('shows common questions to anyone, signed in or not', async () => {
    const response = await fetch(`${inject('site')}/api/help/questions`);
    const questions = (await response.json()) as Faq[];
    expect(questions.map(({ question }) => question)).toContain(
      'How do I return a book?',
    );
    const chat = await fetch(`${inject('site')}/api/help/chat/messages`);
    expect(chat.status).toBe(401);
  });

  it('answers by itself, and learns how readers ask', async () => {
    const reader = await joinAsReader('Hina Asking', CITY);
    expect(await chatOf(reader)).toEqual([]);

    expect((await say(reader, 'how do i give the book back??')).status).toBe(
      204,
    );
    const [asked, answer] = await chatOf(reader);
    expect(asked).toMatchObject({ sender: 'reader', kind: 'text' });
    expect(answer).toMatchObject({
      sender: 'bot',
      kind: 'answer',
      topics: [{ question: 'How do I return a book?' }],
      helped: null,
    });
    const path = `/api/help/chat/messages/${answer!.id}/helped`;
    expect((await reader.post(path, { helped: true })).status).toBe(204);
    // Saying so twice does not count twice.
    await reader.post(path, { helped: true });

    const faq = await known('How do I return a book?');
    expect(faq?.wordings).toContain('how do i give the book back??');
    expect(faq?.helped).toBe(1);
    expect((await last(reader)).helped).toBe(true);
    // Nobody had to be asked.
    expect(await atDesk(ayesha, 'Hina Asking')).toMatchObject({
      status: 'bot',
    });
    const letters = await emails(ayesha.email);
    expect(
      letters.filter(({ subject }) => subject.includes('Hina Asking')),
    ).toEqual([]);
  });

  it('asks which one was meant, and remembers the choice', async () => {
    const reader = await joinAsReader('Imran Vague', CITY);
    const vague = 'my email is wrong';
    await say(reader, vague);
    const choice = await last(reader);
    expect(choice.kind).toBe('suggestions');
    const options = choice.topics!;
    const path = `/api/help/chat/messages/${choice.id}/choose`;
    const other = await reader.post<Problem>(path, { faqId: 999_999 });
    expect(other.status).toBe(400);
    const { id, question } = options[0]!;
    expect((await reader.post(path, { faqId: id })).status).toBe(204);
    expect(await last(reader)).toMatchObject({
      kind: 'answer',
      topics: [{ id, question }],
    });

    const next = await joinAsReader('Next Vague', CITY);
    await say(next, 'My email is wrong!');
    const answer = await last(next);
    expect(answer).toMatchObject({ kind: 'answer', topics: [{ id }] });

    // It was the wrong thing to learn, so it is forgotten, and a person asked.
    await next.post(`/api/help/chat/messages/${answer.id}/helped`, {
      helped: false,
    });
    expect((await last(next)).kind).toBe('handover');
    expect(
      (await known(question))?.wordings.map((one) => one.toLowerCase()),
    ).not.toContain(vague);
  });

  it('does not let a reader undo what a librarian wrote', async () => {
    const reader = await joinAsReader('Grumpy Reader', CITY);
    const written = 'Is there a late fee?';
    const question = 'What happens if I return a book late?';
    await say(reader, written);
    const answer = await last(reader);
    expect(answer).toMatchObject({ kind: 'answer', topics: [{ question }] });
    await reader.post(`/api/help/chat/messages/${answer.id}/helped`, {
      helped: false,
    });
    expect((await last(reader)).kind).toBe('handover');
    expect((await known(question))?.wordings).toContain(written);
  });

  it('is only for librarians to teach', async () => {
    const reader = await joinAsReader('Nosy Teacher', CITY);
    const { status } = await reader.post('/api/manage/help/answers', {
      question: 'Who is in charge?',
      answer: 'Me',
    });
    expect(status).toBe(403);
    expect((await reader.get('/api/manage/help/chats')).status).toBe(403);
  });
});

describe.concurrent('asking a librarian', () => {
  it('emails them, is answered in the chat, and teaches the bot', async () => {
    const reader = await joinAsReader('Omar Stuck', CITY);
    const question = 'Do you run a poetry evening on Fridays?';
    await say(reader, question);
    expect((await last(reader)).kind).toBe('handover');

    const alert = await email(ayesha.email, 'Omar Stuck has a question');
    expect(alert.text).toContain(question);
    const chat = (await atDesk(ayesha, 'Omar Stuck'))!;
    expect(chat).toMatchObject({ status: 'waiting', lastBody: question });
    expect(linkIn(alert)).toBe(`/manage/help/${chat.id}`);

    const feed = await ayesha.get<NotificationFeed>('/api/notifications');
    expect(feed.body.questions).toContainEqual(
      expect.objectContaining({ chatId: chat.id, text: question }),
    );

    // Still waiting, so a second message is not a second email.
    await say(reader, 'It would be lovely to come');
    const answered = await ayesha.post(
      `/api/manage/help/chats/${chat.id}/messages`,
      { text: 'Yes, at seven, in the park.' },
    );
    expect(answered.status).toBe(204);
    expect(await last(reader)).toMatchObject({
      sender: 'librarian',
      authorName: 'Ayesha Helping',
      body: 'Yes, at seven, in the park.',
    });

    // They were not looking, so they are emailed, once.
    const letter = await email(reader.email, 'A librarian answered');
    expect(letter.text).toContain('Yes, at seven');
    expect(linkIn(letter)).toBe('/help');
    const bell = () =>
      reader.get<NotificationFeed>('/api/notifications?as=reader');
    expect((await bell()).body.reply).toMatchObject({
      librarianName: 'Ayesha Helping',
      unread: true,
    });
    await reader.put('/api/help/chat/presence', {
      here: true,
      readId: (await last(reader)).id,
    });
    expect((await bell()).body.reply).toBeNull();

    // A thank you leaves nothing to answer.
    await say(reader, 'Thank you!');
    expect(await atDesk(bilal, 'Omar Stuck')).toMatchObject({
      status: 'answered',
    });
    const alerts = (await emails(ayesha.email)).filter(({ subject }) =>
      subject.includes('Omar Stuck'),
    );
    expect(alerts).toHaveLength(1);

    await ayesha.post(`/api/manage/help/chats/${chat.id}/settle`);
    const taught = await ayesha.post('/api/manage/help/answers', {
      question: 'Is there a poetry evening?',
      answer: 'Yes, on Fridays at seven, in the park.',
      wordings: [question],
    });
    expect(taught.status).toBe(204);
    const next = await joinAsReader('Next Poet', CITY);
    await say(next, 'do you run a poetry evening on fridays');
    expect(await last(next)).toMatchObject({
      kind: 'answer',
      body: 'Yes, on Fridays at seven, in the park.',
    });
  });

  it('shows the others who is looking and typing', async () => {
    const reader = await joinAsReader('Sana Waiting', CITY);
    await say(reader, 'Which park bench is the meeting at?');
    const chat = (await atDesk(ayesha, 'Sana Waiting'))!;
    const presence = `/api/manage/help/chats/${chat.id}/presence`;
    const newest = (await last(reader)).id;
    await ayesha.put(presence, { here: true, typing: true, readId: 1e9 });

    const people = async (someone: Visitor, path: string) =>
      (await someone.get<LiveRows<HelpPerson>>(path)).body.rows;
    const seen = {
      name: 'Ayesha Helping',
      isReader: false,
      // No further than there is to read.
      readId: newest,
      seenAt: expect.any(String),
      typingAt: expect.any(String),
    };
    const desk = `/api/manage/help/chats/${chat.id}/people`;
    expect(await people(bilal, desk)).toEqual([expect.objectContaining(seen)]);
    expect(await people(reader, '/api/help/chat/people')).toEqual([
      expect.objectContaining(seen),
    ]);
    const watchers = async () =>
      (
        await bilal.get<LiveRows<HelpWatcher>>('/api/manage/help/watchers')
      ).body.rows.filter(({ chatId }) => chatId === chat.id);
    expect(await watchers()).toHaveLength(1);

    await ayesha.put(presence, { here: false });
    expect(await watchers()).toEqual([]);
    expect(await people(bilal, desk)).toEqual([
      expect.objectContaining({ seenAt: null, typingAt: null, readId: newest }),
    ]);
  });

  it('takes voice notes, for the two sides of the chat only', async () => {
    const [reader, stranger] = await Promise.all([
      joinAsReader('Vera Voice', CITY),
      joinAsReader('Stranger Voice', CITY),
    ]);
    const fake = new FormData();
    fake.set('seconds', '3');
    fake.set('voice', new Blob(['<script>'], { type: 'audio/webm' }), 'a');
    expect((await reader.post('/api/help/chat/voice', fake)).status).toBe(400);

    const sent = await reader.post('/api/help/chat/voice', recording());
    expect(sent.status).toBe(204);
    const [note, handover] = await chatOf(reader);
    expect(note).toMatchObject({ kind: 'voice', voiceSeconds: 4, body: null });
    expect(handover?.kind).toBe('handover');
    await email(ayesha.email, 'Vera Voice has a question');

    const path = `/api/help/voice/${note!.id}`;
    const whole = await ayesha.send(path);
    expect(whole.headers.get('content-type')).toBe('audio/webm');
    expect((await whole.arrayBuffer()).byteLength).toBe(1000);
    const part = await reader.send(path, { headers: { range: 'bytes=0-99' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 0-99/1000');
    expect((await stranger.send(path)).status).toBe(404);

    const chat = (await atDesk(ayesha, 'Vera Voice'))!;
    await ayesha.post(`/api/manage/help/chats/${chat.id}/voice`, recording());
    expect(await last(reader)).toMatchObject({
      sender: 'librarian',
      kind: 'voice',
    });

    // Everything goes with the account.
    const admin = await signInAsAdmin();
    const { id } = await reader.me();
    expect((await admin.delete(`/api/manage/users/${id}`)).status).toBe(204);
    expect((await ayesha.send(path)).status).toBe(404);
  });

  it('leaves alone a librarian who turned those emails off', async () => {
    const quiet = await signInAsLibrarian('Quiet Helping');
    const { body } = await quiet.get<object>('/api/manage/alerts');
    await quiet.put('/api/manage/alerts', { ...body, questions: false });
    const reader = await joinAsReader('Loud Reader', CITY);
    await say(reader, 'I want to talk to a librarian');
    await email(ayesha.email, 'Loud Reader has a question');
    expect(
      (await emails(quiet.email)).filter(({ subject }) =>
        subject.includes('Loud Reader'),
      ),
    ).toEqual([]);
  });
});

/** Follows some rows live, as a browser does. */
function follow<Row>({ live }: LiveRows<Row>) {
  const client = createRealtimeClient({ url: live!.url });
  const subscription = client.subscribe<Row>(live!.query);
  return {
    until: async (what: (rows: readonly Row[]) => boolean) => {
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline) {
        const { status, data, error } = subscription.getSnapshot();
        if (error) throw error;
        if (status === 'live' && data && what(data)) return data;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error('Nothing came through');
    },
    stop: () => client.close(),
  };
}

// Needs Realtime to be on for the project. See the README.
describe.skipIf(!inject('env').NEON_REALTIME_SECRET)('live', () => {
  it('brings messages, typing and the desk’s list without asking', async () => {
    const reader = await joinAsReader('Live Reader', CITY);
    const open = async <Row>(who: Visitor, path: string) =>
      follow((await who.get<LiveRows<Row>>(path)).body);
    // Before there is a chat at all.
    const messages = await open<HelpMessage>(reader, '/api/help/chat/messages');
    const chats = await open<HelpChatRow>(ayesha, '/api/manage/help/chats');
    const watchers = await open<HelpWatcher>(
      bilal,
      '/api/manage/help/watchers',
    );
    await messages.until((rows) => rows.length === 0);

    await say(reader, 'Is the kettle on at the meetings?');
    const [handover] = await messages.until((rows) => rows.length === 2);
    expect(handover).toMatchObject({ kind: 'handover', sender: 'bot' });
    expect(new Date(handover!.sentAt).getTime()).toBeGreaterThan(0);
    const rows = await chats.until((all) =>
      all.some((row) => row.readerName === 'Live Reader'),
    );
    const { id } = rows.find((row) => row.readerName === 'Live Reader')!;

    const people = await open<HelpPerson>(
      bilal,
      `/api/manage/help/chats/${id}/people`,
    );
    await ayesha.put(`/api/manage/help/chats/${id}/presence`, {
      here: true,
      typing: true,
    });
    await people.until((all) =>
      all.some(({ name, typingAt }) => name === 'Ayesha Helping' && typingAt),
    );
    await watchers.until((all) => all.some(({ chatId }) => chatId === id));

    await ayesha.post(`/api/manage/help/chats/${id}/messages`, {
      text: 'Always.',
    });
    const [reply] = await messages.until((all) => all.length === 3);
    expect(reply).toMatchObject({ authorName: 'Ayesha Helping' });
    for (const one of [messages, chats, watchers, people]) one.stop();
  });
});

describe.skipIf(!inject('hasPages'))('the help pages', () => {
  const pageOf = async (visitor: Visitor, path: string) => {
    const response = await visitor.send(path);
    return { status: response.status, html: await response.text() };
  };

  it('answer common questions for anyone', async () => {
    const { status, html } = await pageOf(new Visitor(), '/help');
    expect(status).toBe(200);
    expect(html).toContain('How do I borrow a book?');
    expect(html).toContain('Sign in to ask the help bot anything');
  });

  it('let a reader ask, and keep the desk to librarians', async () => {
    const reader = await joinAsReader('Page Reader', CITY);
    const { html } = await pageOf(reader, '/help');
    expect(html).toContain('Ask a question');
    expect(html).not.toContain('Sign in to ask the help bot anything');
    await say(reader, 'Do you have a telescope for the garden?');

    const chat = await atDesk(ayesha, 'Page Reader');
    const desk = await pageOf(ayesha, `/manage/help/${chat!.id}`);
    expect(desk.status).toBe(200);
    expect(desk.html).toContain('Page Reader');
    expect((await pageOf(ayesha, '/manage/help')).status).toBe(200);
    expect((await pageOf(ayesha, '/manage/help/answers')).html).toContain(
      'What the bot knows',
    );
    expect(
      (await reader.send(`/api/manage/help/chats/${chat!.id}/reader`)).status,
    ).toBe(403);
  });
});
