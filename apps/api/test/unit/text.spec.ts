import { describe, expect, it } from 'vitest';
import { emailMatchesDomain } from '../../src/auth/email-domain.js';
import { titleMatch } from '../../src/covers/cover-search.js';
import { isCoverHost } from '../../src/covers/remote-cover.js';
import { citySlug, tidyCityName } from '../../src/locations/city-name.js';
import { newRequest } from '../../src/mail/templates.js';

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
