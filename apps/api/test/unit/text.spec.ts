import { describe, expect, it } from 'vitest';
import { emailMatchesDomain } from '../../src/auth/email-domain.js';
import { titleMatch } from '../../src/covers/cover-search.js';
import { isCoverHost } from '../../src/covers/remote-cover.js';
import { citySlug, tidyCityName } from '../../src/locations/city-name.js';
import {
  dailyUnanswered,
  givenBackNotYet,
  givenBackSaid,
  newRequest,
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
