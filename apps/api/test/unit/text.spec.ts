import { describe, expect, it } from 'vitest';
import { emailMatchesDomain } from '../../src/auth/email-domain.js';
import { googleCover, titleMatch } from '../../src/covers/cover-search.js';
import { isCoverHost } from '../../src/covers/remote-cover.js';
import { citySlug, tidyCityName } from '../../src/locations/city-name.js';
import {
  bookOffered,
  dailyUnanswered,
  givenBackNotYet,
  givenBackSaid,
  newRequest,
  offerDeclined,
  offerListed,
  scheduledReminder,
} from '../../src/mail/templates.js';

describe('city names', () => {
  it('treats different spellings as one city', () => {
    const slugs = ['Lahore', ' lahore ', 'LAHORE'].map(citySlug);
    expect(new Set(slugs)).toEqual(new Set(['lahore']));
    expect(citySlug('Dera  Ghazi-Khan')).toBe(citySlug('dera ghazi khan'));
  });

  it('tidies what was typed without spoiling a deliberate spelling', () => {
    expect(tidyCityName('  rahim   yar khan ')).toBe('Rahim Yar Khan');
    expect(tidyCityName('KARACHI')).toBe('Karachi');
    expect(tidyCityName('Rio de Janeiro')).toBe('Rio de Janeiro');
    expect(tidyCityName('لاہور')).toBe('لاہور');
  });
});

describe('email domains', () => {
  it('matches the domain and its subdomains, not lookalikes', () => {
    expect(emailMatchesDomain('Amna@Example.edu', 'example.edu')).toBe(true);
    expect(emailMatchesDomain('a@cs.example.edu', 'example.edu')).toBe(true);
    expect(emailMatchesDomain('a@notexample.edu', 'example.edu')).toBe(false);
    expect(emailMatchesDomain('a@example.edu.evil.com', 'example.edu')).toBe(
      false,
    );
    expect(emailMatchesDomain('a@two.org', 'one.org, two.org')).toBe(true);
  });
});

describe('covers from other sites', () => {
  const allowed = (address: string) => isCoverHost(new URL(address));

  it('only fetches from the places suggestions come from', () => {
    expect(allowed('https://covers.openlibrary.org/b/id/1-L.jpg')).toBe(true);
    expect(allowed('https://ia800.us.archive.org/1.jpg')).toBe(true);
    expect(allowed('https://is1-ssl.mzstatic.com/a.jpg')).toBe(true);
  });

  it('refuses everything else', () => {
    expect(allowed('http://covers.openlibrary.org/b/id/1-L.jpg')).toBe(false);
    expect(allowed('https://169.254.169.254/latest/meta-data')).toBe(false);
    expect(allowed('https://localhost/secret')).toBe(false);
    expect(allowed('https://archive.org.evil.com/1.jpg')).toBe(false);
    expect(allowed('https://archive.org:8443/1.jpg')).toBe(false);
  });

  it('ranks the closest title first', () => {
    const exact = titleMatch('Peer-e-Kamil', 'Peer e Kamil');
    const loose = titleMatch('Peer-e-Kamil', 'Kamil the detective');
    expect(exact).toBe(1);
    expect(exact).toBeGreaterThan(loose);
  });

  it('asks Google Books for a large cover without the page curl', () => {
    const cover = googleCover(
      'http://books.google.com/books/content?id=MOPMDwAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api',
      800,
    );
    expect(cover).toBe(
      'https://books.google.com/books/content?id=MOPMDwAAQBAJ&printsec=frontcover&img=1&zoom=1&source=gbs_api&fife=w800',
    );
    expect(isCoverHost(new URL(cover))).toBe(true);
  });
});

describe('emails', () => {
  it('never lets what a reader typed become markup or a header', () => {
    const email = newRequest({
      book: {
        title: 'Dune\r\nBcc: everyone@example.com',
        author: '<b>Frank</b>',
        ownerName: 'Sara',
        ownerContact: null,
        cityName: 'Lahore',
      },
      reader: { name: 'Ali "A" <Khan>', email: 'ali@example.com' },
      requestedDays: 30,
      readerNote: '<script>alert(1)</script>',
      position: 1,
    });
    expect(email.subject).not.toMatch(/[\r\n]/);
    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<b>Frank</b>');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.text).toContain('Asked for: 30 days');
  });
});

describe('emails about a book the reader says is back', () => {
  const book = {
    title: 'Raja Gidh',
    author: 'Bano Qudsia',
    ownerName: 'Sara Owner',
    ownerContact: '0300 1234567',
    cityName: 'Lahore',
  };
  const reader = { name: 'Amna Reader', email: 'amna@example.com' };
  const dueAt = new Date('2026-12-15T18:59:59Z');

  it('asks a librarian to check, with the day the reader gave', () => {
    const email = givenBackSaid({ book, reader, dueAt, on: '2026-12-14' });
    expect(email.subject).toBe('Amna Reader says Raja Gidh is back');
    expect(email.text).toContain('Given back on: Monday, 14 December 2026');
    expect(email.text).toContain('Was due: Tuesday, 15 December 2026');
    expect(email.text).toContain('Contact: 0300 1234567');
    expect(email.text).toContain('/manage/requests');
  });

  it('tells the reader when it is not back, in the librarian’s words', () => {
    const email = givenBackNotYet({
      book,
      reader,
      dueAt,
      on: '2026-12-14',
      librarianNote: 'Sara has not seen it',
      librarianName: 'Nadia',
    });
    expect(email.subject).toBe('Raja Gidh is not back yet');
    expect(email.text).toContain('still on loan to you');
    expect(email.text).toContain('It was due on Tuesday, 15 December 2026');
    expect(email.text).toContain('Nadia wrote: "Sara has not seen it"');
  });

  it('lists it among the things to answer', () => {
    const email = dailyUnanswered({ name: 'Nadia' }, [
      { title: 'Raja Gidh', readerName: 'Amna', kind: 'book', waitingDays: 2 },
      {
        title: 'Shikwa',
        readerName: 'Bilal',
        kind: 'more-time',
        waitingDays: 1,
      },
      {
        title: 'Basti',
        readerName: 'Sana',
        kind: 'given-back',
        waitingDays: 0,
      },
    ]);
    expect(email.text).toContain('- Raja Gidh, for Amna, waiting 2 days');
    expect(email.text).toContain(
      '- More time with Shikwa, for Bilal, waiting 1 day',
    );
    expect(email.text).toContain(
      '- Confirm Basti is back from Sana, told us today',
    );
  });
});

describe('emails about a book a reader offers to lend', () => {
  const reader = { name: 'Hina Lender', email: 'hina@example.com' };
  const offer = {
    title: 'Aangan',
    author: 'Khadija Mastur',
    city: 'Multan',
    contact: null,
    borrowDays: 21,
    readerNote: 'Spine is a little loose\r\nBcc: everyone@example.com',
  };

  it('asks the librarians to answer, with what the reader told us', () => {
    const email = bookOffered({ offer, reader });
    expect(email.subject).toBe('Hina Lender would like to lend Aangan');
    expect(email.text).toContain('Book: Aangan by Khadija Mastur');
    expect(email.text).toContain('City: Multan');
    expect(email.text).toContain('Lend it for: 21 days');
    expect(email.text).toContain('Reader: Hina Lender, hina@example.com');
    expect(email.text).not.toContain('Contact:');
    expect(email.text).toContain('Spine is a little loose');
    expect(email.text).toContain('/manage/requests#offers');
    expect(email.subject).not.toMatch(/[\r\n]/);
  });

  it('thanks the reader once the book is on the shelf', () => {
    const email = offerListed({
      book: {
        id: 42,
        title: 'Aangan',
        author: null,
        cityName: 'Multan',
        borrowDays: 21,
      },
      reader,
      librarianName: 'Nadia Listing',
    });
    expect(email.subject).toBe('Aangan is on the shelf');
    expect(email.text).toContain('Thank you, Hina');
    expect(email.text).toContain(
      'Nadia Listing has put Aangan on the shelf in Multan',
    );
    expect(email.text).toContain('for up to 21 days at a time');
    expect(email.text).toContain('/books/42');
  });

  it('tells the reader when it cannot go on the shelf, in the librarian’s words', () => {
    const email = offerDeclined({
      offer,
      reader,
      librarianNote: 'We have two copies already',
      librarianName: 'Bilal',
    });
    expect(email.subject).toBe('About the book you offered, Aangan');
    expect(email.text).toContain('We cannot put Aangan on the shelf');
    expect(email.text).toContain(
      'Thank you for offering Aangan by Khadija Mastur, Hina.',
    );
    expect(email.text).toContain('Bilal wrote: "We have two copies already"');
    expect(email.text).toContain('/requests');
  });

  it('lists an offer among the things to answer', () => {
    const waiting = [
      {
        title: 'Aangan',
        readerName: 'Hina',
        kind: 'offer' as const,
        waitingDays: 3,
      },
      {
        title: 'Udaas Naslain',
        readerName: 'Sana',
        kind: 'offer' as const,
        waitingDays: 0,
      },
    ];
    const reminder = scheduledReminder({ name: 'Nadia' }, waiting);
    expect(reminder.subject).toBe('Your reminder: 2 requests to answer');
    expect(reminder.text).toContain(
      '- Aangan, offered by Hina, waiting 3 days',
    );
    expect(reminder.text).toContain(
      '- Udaas Naslain, offered by Sana, offered today',
    );
    expect(
      dailyUnanswered({ name: 'Nadia' }, waiting.slice(0, 1)).text,
    ).toContain('- Aangan, offered by Hina, waiting 3 days');
  });
});
