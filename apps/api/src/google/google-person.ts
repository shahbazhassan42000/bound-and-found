import type { z } from 'zod';
import type { Gender } from '../contract.js';
import { profileForm } from '../profiles/profile.schema.js';

/*
 * Reading a person from Google's People API. Everything in it is optional: it
 * holds what they have put in their Google account, and have let us see.
 * https://developers.google.com/people/api/rest/v1/people
 */

interface Entry {
  metadata?: { primary?: boolean };
}

export interface GooglePerson {
  photos?: (Entry & { url?: string; default?: boolean })[];
  birthdays?: (Entry & {
    date?: { year?: number; month?: number; day?: number };
  })[];
  genders?: (Entry & { value?: string })[];
  phoneNumbers?: (Entry & { value?: string; canonicalForm?: string })[];
  addresses?: (Entry & { formattedValue?: string })[];
  occupations?: (Entry & { value?: string })[];
  organizations?: (Entry & {
    name?: string;
    title?: string;
    current?: boolean;
  })[];
  biographies?: (Entry & { value?: string; contentType?: string })[];
}

/** What a profile here can take from it. Null where there is nothing to take. */
export interface GoogleDetails {
  photoUrl: string | null;
  phone: string | null;
  address: string | null;
  occupation: string | null;
  bio: string | null;
  gender: Gender | null;
  birthDate: string | null;
}

export function detailsFrom(person: GooglePerson): GoogleDetails {
  const photo = best(person.photos, ({ url, default: plain }) => {
    // Everyone has one. Until they choose their own, it is only their initial.
    return Boolean(url) && !plain;
  });
  const phone = best(person.phoneNumbers, has('value'));
  const address = best(person.addresses, has('formattedValue'));
  const bio = best(
    person.biographies,
    ({ value, contentType }) => Boolean(value) && contentType !== 'TEXT_HTML',
  );
  return {
    photoUrl: photo?.url ? largerPhoto(photo.url) : null,
    phone: ifValid('phone', phone?.canonicalForm ?? phone?.value),
    address: ifValid(
      'address',
      address?.formattedValue?.trim().replace(/\s*\n\s*/g, ', '),
    ),
    occupation: ifValid('occupation', workOf(person)),
    bio: ifValid('bio', bio?.value),
    gender: genderOf(person),
    birthDate: birthDateOf(person),
  };
}

/** The entry they marked as the main one, or else the first that will do. */
function best<T extends Entry>(
  entries: T[] | undefined,
  willDo: (entry: T) => boolean,
): T | undefined {
  const usable = entries?.filter(willDo) ?? [];
  return usable.find(({ metadata }) => metadata?.primary) ?? usable[0];
}

const has =
  <K extends string>(key: K) =>
  (entry: Partial<Record<K, unknown>>) =>
    Boolean(entry[key]);

/** Google's details go by the same rules as ones typed into the profile. */
function ifValid<K extends keyof typeof profileForm.shape>(
  field: K,
  value: string | undefined,
): z.infer<(typeof profileForm.shape)[K]> | null {
  const checked = profileForm.shape[field].safeParse(value);
  return checked.success
    ? (checked.data as z.infer<(typeof profileForm.shape)[K]>)
    : null;
}

function workOf({ occupations, organizations }: GooglePerson) {
  const work = best(
    organizations,
    ({ name, title, current }) => current !== false && Boolean(name ?? title),
  );
  return (
    best(occupations, has('value'))?.value ??
    ([work?.title, work?.name].filter(Boolean).join(', ') || undefined)
  );
}

function genderOf({ genders }: GooglePerson): Gender | null {
  const value = best(genders, has('value'))?.value?.toLowerCase();
  switch (value) {
    case undefined:
    case 'unspecified':
      return null;
    case 'female':
      return 'woman';
    case 'male':
      return 'man';
    default:
      // Anything else is in their own words.
      return /^non[- ]?binary$/.test(value) ? 'non_binary' : 'other';
  }
}

/** Google lists a birthday without its year when that is all they share. */
function birthDateOf({ birthdays }: GooglePerson): string | null {
  const birthday = best(birthdays, ({ date }) =>
    Boolean(date?.year && date.month && date.day),
  )?.date;
  if (!birthday) return null;
  const { year, month, day } = birthday;
  const pad = (value = 0, length = 2) => String(value).padStart(length, '0');
  return ifValid('birthDate', `${pad(year, 4)}-${pad(month)}-${pad(day)}`);
}

/** Google's links end in a size, such as "=s100", which is small for a card. */
export const largerPhoto = (url: string): string =>
  url.replace(/=s\d+(-[a-z0-9-]+)?$/i, '=s400-c');
