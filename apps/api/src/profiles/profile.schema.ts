import { z } from 'zod';
import { clubClock } from '../common/dates.js';

const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();
/** A browser sends each line break as two characters, but counts one. */
const manyLines = (value: string) => value.replaceAll('\r\n', '\n').trim();

/** Left empty, there is nothing to say. */
const optional = (max: number, tidy = oneLine) =>
  z
    .string()
    .transform(tidy)
    .pipe(z.string().max(max, `Keep this to ${max} characters`))
    .optional()
    .transform((value) => value || null);

const blankIsMissing = (value: unknown) => (value === '' ? undefined : value);
const orNull = <T>(value: T | undefined) => value ?? null;

/** The profile form. It arrives as multipart, so every value starts as text. */
export const profileForm = z.object({
  name: z
    .string('Enter your full name')
    .transform(oneLine)
    .pipe(
      z
        .string()
        .min(2, 'Enter your full name')
        .max(100, 'That name is too long'),
    ),
  tag: optional(30),
  bio: optional(500, manyLines),
  reads: optional(200),
  occupation: optional(80),
  phone: optional(30).refine(
    (value) => value === null || isPhoneNumber(value),
    'Enter a phone number like 0300 1234567',
  ),
  address: optional(200),
  gender: z
    .preprocess(
      blankIsMissing,
      z.enum(['woman', 'man', 'non_binary', 'other']).optional(),
    )
    .transform(orNull),
  birthDate: z
    .preprocess(blankIsMissing, z.iso.date('Enter a full date').optional())
    .refine((day) => !day || day >= '1900-01-01', 'Check the year')
    .refine(
      (day) => !day || day <= clubClock(new Date()).day,
      'That day has not come yet',
    )
    .transform(orNull),
  removePhoto: z.stringbool().default(false),
});
export type ProfileForm = z.infer<typeof profileForm>;

function isPhoneNumber(value: string): boolean {
  const digits = value.replace(/\D/g, '').length;
  return /^\+?[\d\s().-]+$/.test(value) && digits >= 7 && digits <= 15;
}
