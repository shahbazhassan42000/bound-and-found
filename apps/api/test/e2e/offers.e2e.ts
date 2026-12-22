import { beforeAll, describe, expect, it } from 'vitest';
import type {
  BookOffer,
  BookPage,
  ManagedBook,
  ManagedOffer,
  NotificationFeed,
  Page,
  RequestCounts,
} from '../../src/contract.js';
import {
  email,
  joinAsReader,
  linkIn,
  type Problem,
  signInAsLibrarian,
  Visitor,
} from './support.js';

const CITY = 'Mardan';

let nadia: Visitor & { email: string };
let bilal: Visitor & { email: string };
beforeAll(async () => {
  [nadia, bilal] = await Promise.all([
    signInAsLibrarian('Nadia Listing'),
    signInAsLibrarian('Bilal Listing'),
  ]);
});

const offer = (reader: Visitor, fields: Record<string, unknown>) =>
  reader.post<BookOffer & Problem>('/api/offers', { city: CITY, ...fields });

/** The usual book form, filled in from the offer as the page fills it. */
const shelve = (
  librarian: Visitor,
  { id, title, author, borrowDays }: BookOffer,
  ownerName: string,
) => {
  const form = new FormData();
  form.set('title', title);
  form.set('author', author ?? '');
  form.set('ownerName', ownerName);
  form.set('city', CITY);
  form.set('borrowDays', String(borrowDays));
  form.set('offerId', String(id));
  return librarian.post<ManagedBook & Problem>('/api/manage/books', form);
};

const atDesk = async (librarian: Visitor, id: number) =>
  (await librarian.get<ManagedOffer & Problem>(`/api/manage/offers/${id}`))
    .body;

const mine = async (reader: Visitor, id: number) =>
  (await reader.get<BookOffer[]>('/api/offers')).body.find(
    (offered) => offered.id === id,
  );

// Each test has readers and books of its own.
describe.concurrent('a reader offering a book of their own', () => {
  it('reaches the librarians, and goes on the shelf once', async () => {
    const reader = await joinAsReader('Omar Offerer', CITY);
    const offered = await offer(reader, {
      title: 'Raja Gidh',
      author: 'Bano Qudsia',
      city: ' mardan ',
      contact: '0300 1234567',
      borrowDays: '21',
      note: 'Hardback, a little worn',
    });
    expect(offered.status).toBe(201);
    expect(offered.body).toMatchObject({
      status: 'pending',
      title: 'Raja Gidh',
      author: 'Bano Qudsia',
      city: 'Mardan',
      contact: '0300 1234567',
      borrowDays: 21,
      readerNote: 'Hardback, a little worn',
      answeredAt: null,
      librarianNote: null,
      book: null,
    });
    const { id } = offered.body;
    const again = await offer(reader, { title: 'raja gidh' });
    expect(again.status).toBe(409);
    expect(again.body.message).toContain('already offered this book');

    const alert = await email(
      nadia.email,
      'Omar Offerer would like to lend Raja Gidh',
    );
    expect(alert.text).toContain('Book: Raja Gidh by Bano Qudsia');
    expect(alert.text).toContain('City: Mardan');
    expect(alert.text).toContain('Lend it for: 21 days');
    expect(alert.text).toContain('Contact: 0300 1234567');
    expect(alert.text).toContain('Hardback, a little worn');
    expect(linkIn(alert)).toBe('/manage/requests');

    // It waits at the desk and in the bell, with the requests.
    const waiting = await nadia.get<ManagedOffer[]>('/api/manage/offers');
    expect(waiting.body.find((one) => one.id === id)).toMatchObject({
      status: 'pending',
      reader: { name: 'Omar Offerer', email: reader.email },
      answeredByName: null,
    });
    const { body: counts } = await nadia.get<RequestCounts>(
      '/api/manage/requests/counts',
    );
    expect(counts.offers).toBeGreaterThan(0);
    const { body: bell } =
      await nadia.get<NotificationFeed>('/api/notifications');
    expect(bell.offered.some((one) => one.id === id)).toBe(true);
    expect(bell.unread).toBeGreaterThanOrEqual(bell.offered.length);

    await reader.post('/api/notifications/seen');
    const listed = await shelve(nadia, offered.body, 'Omar Offerer');
    expect(listed.status).toBe(201);
    expect(listed.body).toMatchObject({
      title: 'Raja Gidh',
      author: 'Bano Qudsia',
      ownerName: 'Omar Offerer',
      borrowDays: 21,
      city: { name: 'Mardan' },
    });
    const bookId = listed.body.id;
    expect(await atDesk(nadia, id)).toMatchObject({
      status: 'listed',
      book: { id: bookId, removed: false },
      answeredByName: 'Nadia Listing',
    });

    // The reader hears of it, and can see their book.
    const thanks = await email(reader.email, 'Raja Gidh is on the shelf');
    expect(thanks.text).toContain(
      'Nadia Listing has put Raja Gidh by Bano Qudsia on the shelf in Mardan. Readers there can now ask to borrow it, for up to 21 days at a time.',
    );
    expect(linkIn(thanks)).toBe(`/books/${bookId}`);
    expect((await mine(reader, id))?.status).toBe('listed');
    const { body: news } =
      await reader.get<NotificationFeed>('/api/notifications');
    expect(news.offers.find((one) => one.id === id)).toMatchObject({
      status: 'listed',
      unread: true,
    });
    expect(news.unread).toBeGreaterThan(0);
    const page = await reader.get<BookPage>(`/api/books/${bookId}`);
    expect(page.status).toBe(200);
    expect(page.body.yours).toBe(true);
    const neighbour = await joinAsReader('Nida Neighbour', CITY);
    const theirs = await neighbour.get<BookPage>(`/api/books/${bookId}`);
    expect(theirs.body).toMatchObject({
      ownerName: 'Omar Offerer',
      yours: false,
    });

    // Nobody can answer it again, and the reader cannot take it back now.
    const twice = await shelve(bilal, offered.body, 'Omar Offerer');
    expect(twice.status).toBe(409);
    expect(twice.body.message).toBe('That offer has already been answered');
    expect((await reader.delete(`/api/offers/${id}`)).status).toBe(409);
    expect(
      (await bilal.post(`/api/manage/offers/${id}/decline`, {})).status,
    ).toBe(409);
  });

  it('can lend a book in another city, which its owner can still see', async () => {
    const [away, awayNeighbour] = await Promise.all([
      joinAsReader('Asad Away', 'Swat'),
      joinAsReader('Zara Swat', 'Swat'),
    ]);
    const { body } = await offer(away, { title: 'Jannat Ki Talash' });
    expect(body.city).toBe(CITY);
    const listed = await shelve(nadia, body, 'Asad Away');
    expect(listed.body.city.name).toBe(CITY);
    const page = await away.get<BookPage>(`/api/books/${listed.body.id}`);
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ city: { name: CITY }, yours: true });
    // Nobody else in their city sees it: it is not on their shelves.
    expect(
      (await awayNeighbour.get(`/api/books/${listed.body.id}`)).status,
    ).toBe(404);
  });

  it('gives one book to two librarians answering at once', async () => {
    const reader = await joinAsReader('Sana Twice', CITY);
    const { body } = await offer(reader, { title: 'Pir-e-Kamil Raced' });
    const answers = await Promise.all([
      shelve(nadia, body, 'Sana Twice'),
      shelve(bilal, body, 'Sana Twice'),
    ]);
    expect(answers.map(({ status }) => status).sort((a, b) => a - b)).toEqual([
      201, 409,
    ]);
    const { body: shelf } = await nadia.get<Page<ManagedBook>>(
      '/api/manage/books?q=Pir-e-Kamil%20Raced',
    );
    expect(shelf.total).toBe(1);
  });

  it('can be declined with a reason, or taken back', async () => {
    const reader = await joinAsReader('Hina Declined', CITY);
    const { body } = await offer(reader, { title: 'Aangan' });
    const declined = await nadia.post<ManagedOffer>(
      `/api/manage/offers/${body.id}/decline`,
      { note: 'We have two copies already' },
    );
    expect(declined.status).toBe(200);
    expect(declined.body).toMatchObject({
      status: 'declined',
      librarianNote: 'We have two copies already',
      answeredByName: 'Nadia Listing',
      book: null,
    });
    const sorry = await email(
      reader.email,
      'About the book you offered, Aangan',
    );
    expect(sorry.text).toContain('We have two copies already');
    expect((await shelve(bilal, body, 'Hina Declined')).status).toBe(409);
    expect((await mine(reader, body.id))?.librarianNote).toBe(
      'We have two copies already',
    );

    // Until a librarian answers, it is theirs to take back. Only theirs.
    const { body: second } = await offer(reader, { title: 'Alif' });
    const stranger = await joinAsReader('Not The Offerer', CITY);
    expect((await stranger.delete(`/api/offers/${second.id}`)).status).toBe(
      404,
    );
    expect((await reader.delete(`/api/offers/${second.id}`)).status).toBe(204);
    expect(await mine(reader, second.id)).toBeUndefined();
    expect((await nadia.get(`/api/manage/offers/${second.id}`)).status).toBe(
      404,
    );
    expect((await reader.delete(`/api/offers/${second.id}`)).status).toBe(404);
    expect((await shelve(nadia, second, 'Hina Declined')).status).toBe(404);
  });

  it('is checked, and only librarians answer it', async () => {
    const outsider = new Visitor();
    expect((await outsider.get('/api/offers')).status).toBe(401);
    expect(
      (await outsider.post('/api/offers', { title: 'X', city: CITY })).status,
    ).toBe(401);

    const reader = await joinAsReader('Rules Reader', CITY);
    const empty = await reader.post<Problem>('/api/offers', {});
    expect(empty.status).toBe(400);
    expect(Object.keys(empty.body.fields ?? {})).toEqual(
      expect.arrayContaining(['title', 'city']),
    );
    expect(
      (await offer(reader, { title: 'Too Short', borrowDays: 0 })).status,
    ).toBe(400);
    expect(
      (await offer(reader, { title: 'Long Note', note: 'x'.repeat(501) }))
        .status,
    ).toBe(400);

    const { body } = await offer(reader, { title: 'Only For Librarians' });
    expect((await reader.get('/api/manage/offers')).status).toBe(403);
    expect(
      (await reader.post(`/api/manage/offers/${body.id}/decline`, {})).status,
    ).toBe(403);

    // A handful waiting at once is plenty.
    for (let count = 2; count <= 10; count++) {
      expect((await offer(reader, { title: `Pile ${count}` })).status).toBe(
        201,
      );
    }
    const eleventh = await offer(reader, { title: 'One Too Many' });
    expect(eleventh.status).toBe(409);
    expect(eleventh.body.message).toContain('10 offers waiting');
  });
});
