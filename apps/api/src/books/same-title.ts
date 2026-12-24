import { slips } from '../common/spelling.js';

/*
 * Tells whether a title is one the library already has, however it was typed, so
 * that a book is not added twice. It would rather ask once too often: whoever is
 * adding the book can say that theirs is another one.
 */

/** Longer titles have more room for slips. Up to four letters have none. */
const LETTERS_PER_SLIP = 6;
const SHORTEST_WITH_SLIP = 5;
const MOST_SLIPS = 3;

const NUMBERS = new Map(
  [
    ['one'],
    ['two', 'ii'],
    ['three', 'iii'],
    ['four', 'iv'],
    ['five', 'v'],
    ['six', 'vi'],
    ['seven', 'vii'],
    ['eight', 'viii'],
    ['nine', 'ix'],
    ['ten', 'x'],
  ].flatMap((names, index) =>
    names.map((name) => [name, String(index + 1)] as const),
  ),
);

/** A title without its case, accents, punctuation or the "The" in front. */
function bare(title: string) {
  const words = title
    .normalize('NFKD')
    // Accents, and the vowel marks that Urdu and Arabic can do without.
    .replace(/[\u0300-\u036f\u064b-\u065f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['‘’`]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(?:the|an?) /, '')
    .split(' ');
  return {
    letters: words.join(''),
    /** Part 1 and Part 2 are a letter apart, but they are two books. */
    numbers: words
      .map((word) => NUMBERS.get(word) ?? word.replace(/\P{N}/gu, ''))
      .filter(Boolean)
      .join(' '),
  };
}
type Bare = ReturnType<typeof bare>;

/** The slips between two titles, or null if they are two different ones. */
function apart(a: Bare, b: Bare): number | null {
  if (!a.letters || !b.letters) return null;
  if (a.letters === b.letters) return 0;
  if (a.numbers !== b.numbers) return null;
  const shorter = Math.min(a.letters.length, b.letters.length);
  if (shorter < SHORTEST_WITH_SLIP) return null;
  const allowed = Math.min(
    MOST_SLIPS,
    Math.max(1, Math.floor(shorter / LETTERS_PER_SLIP)),
  );
  if (Math.abs(a.letters.length - b.letters.length) > allowed) return null;
  const count = slips(a.letters, b.letters);
  return count <= allowed ? count : null;
}

const withoutSubtitle = (title: string) => title.split(':', 1)[0]!;

/**
 * Compares titles with the one that was typed. The answer is how many slips are
 * between them, or null for another book. "Sapiens" is also "Sapiens: A Brief
 * History", but two different subtitles are two books.
 */
export function titleMatcher(typed: string) {
  const whole = bare(typed);
  const short = bare(withoutSubtitle(typed));
  return (title: string): number | null => {
    const listed = bare(title);
    const found = [
      apart(listed, whole),
      apart(bare(withoutSubtitle(title)), whole),
      apart(listed, short),
    ].filter((count) => count !== null);
    return found.length > 0 ? Math.min(...found) : null;
  };
}
