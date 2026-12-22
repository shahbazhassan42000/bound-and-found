import { describe, expect, it } from 'vitest';
import {
  detailsFrom,
  type GooglePerson,
  largerPhoto,
} from '../../src/google/google-person.js';

const NOTHING = {
  photoUrl: null,
  phone: null,
  address: null,
  occupation: null,
  bio: null,
  gender: null,
  birthDate: null,
};

const main = { metadata: { primary: true } };

/** Reads a person who has only shared a little. */
const read = (person: GooglePerson) => detailsFrom(person);

describe('what a profile takes from Google', () => {
  it('is nothing when they share nothing', () => {
    expect(read({})).toEqual(NOTHING);
  });

  it('is everything that they share', () => {
    expect(
      read({
        photos: [{ url: 'https://lh3.googleusercontent.com/a/face=s100' }],
        birthdays: [{ date: { year: 1990, month: 4, day: 9 } }],
        genders: [{ value: 'female' }],
        phoneNumbers: [
          { value: '0300 1234567', canonicalForm: '+923001234567' },
        ],
        addresses: [{ formattedValue: '12 Canal Road\nLahore\n' }],
        organizations: [{ title: 'Teacher', name: 'City School' }],
        biographies: [{ value: 'Reads on trains' }],
      }),
    ).toEqual({
      photoUrl: 'https://lh3.googleusercontent.com/a/face=s400-c',
      phone: '+923001234567',
      address: '12 Canal Road, Lahore',
      occupation: 'Teacher, City School',
      bio: 'Reads on trains',
      gender: 'woman',
      birthDate: '1990-04-09',
    });
  });

  it('comes from the entry they marked as the main one', () => {
    expect(
      read({
        phoneNumbers: [{ value: '111 1111' }, { value: '222 2222', ...main }],
      }).phone,
    ).toBe('222 2222');
    // Unless there is nothing in it.
    expect(read({ phoneNumbers: [{ value: '111 1111' }, main] }).phone).toBe(
      '111 1111',
    );
  });

  it('is not the picture that Google makes for everyone', () => {
    const made = {
      url: 'https://lh3.googleusercontent.com/a/A=s100',
      default: true,
    };
    expect(read({ photos: [{ ...made, ...main }] }).photoUrl).toBeNull();
  });

  it.each([
    ['female', 'woman'],
    ['male', 'man'],
    ['nonbinary', 'non_binary'],
    ['Non-binary', 'non_binary'],
    ['agender', 'other'],
    ['unspecified', null],
  ])('reads the gender %s as %s', (value, gender) => {
    expect(read({ genders: [{ value }] }).gender).toBe(gender);
  });

  it('is a birthday only when it has its year, and could be true', () => {
    const born = (date: { year?: number; month?: number; day?: number }) =>
      read({ birthdays: [{ date }] }).birthDate;
    expect(born({ month: 4, day: 9 })).toBeNull();
    expect(born({ year: 1850, month: 4, day: 9 })).toBeNull();
    expect(born({ year: 2001, month: 2, day: 30 })).toBeNull();
    expect(born({ year: 2001, month: 12, day: 3 })).toBe('2001-12-03');
    // One that says only the day, and another that is whole.
    expect(
      read({
        birthdays: [
          { date: { month: 4, day: 9 }, ...main },
          { date: { year: 1990, month: 4, day: 9 } },
        ],
      }).birthDate,
    ).toBe('1990-04-09');
  });

  it('leaves out what the profile form would turn down', () => {
    expect(
      read({
        phoneNumbers: [{ value: 'ask my mother' }],
        addresses: [{ formattedValue: 'a'.repeat(5000) }],
        biographies: [{ value: '<b>Hello</b>', contentType: 'TEXT_HTML' }],
      }),
    ).toEqual(NOTHING);
  });

  it('is what they do now', () => {
    const organizations = [
      { title: 'Clerk', name: 'Old Bank', current: false },
      { name: 'City School', current: true },
    ];
    expect(read({ organizations }).occupation).toBe('City School');
    expect(
      read({ organizations, occupations: [{ value: 'Head teacher' }] })
        .occupation,
    ).toBe('Head teacher');
    expect(read({ organizations: organizations.slice(0, 1) }).occupation).toBe(
      null,
    );
  });
});

describe('the photo', () => {
  it.each([
    ['https://x.example/a/face=s96-c', 'https://x.example/a/face=s400-c'],
    ['https://x.example/a/face=s100', 'https://x.example/a/face=s400-c'],
    ['https://x.example/photo.jpg', 'https://x.example/photo.jpg'],
  ])('is asked for large enough: %s', (from, to) => {
    expect(largerPhoto(from)).toBe(to);
  });
});
