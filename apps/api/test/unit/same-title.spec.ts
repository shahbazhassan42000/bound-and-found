import { describe, expect, it } from 'vitest';
import { titleMatcher } from '../../src/books/same-title.js';

const slipsBetween = (typed: string, listed: string) =>
  titleMatcher(typed)(listed);

describe('a title that is already listed', () => {
  it.each([
    ['before the coffe gets cold', 'Before the Coffee Gets Cold', 1],
    ['Befor the cofee gets cold', 'Before the Coffee Gets Cold', 2],
    ['BEFORE THE COFFEE GETS COLD!', 'Before the Coffee Gets Cold', 0],
    ['alchmist', 'The Alchemist', 1],
    ['Sapeins', 'Sapiens: A Brief History of Humankind', 1],
    ['Sapiens: A Brief History', 'Sapiens', 0],
    ['Atomic Habbits', 'Atomic Habits', 1],
    ['Pride & Prejudice', 'Pride and Prejudice', 0],
    ['Les Miserables', 'Les Misérables', 0],
    ['patch work quilt', 'The Patchwork-Quilt', 0],
    ['خدا کی بستي', 'خدا کی بستی', 1],
    ['1984', '1984', 0],
  ])('%s is %s', (typed, listed, slips) => {
    expect(slipsBetween(typed, listed)).toBe(slips);
    expect(slipsBetween(listed, typed)).toBe(slips);
  });

  it.each([
    ['Little Men', 'Little Women'],
    ['1985', '1984'],
    ['The Complete Stories, Volume 1', 'The Complete Stories, Volume 2'],
    ['The Complete Stories: Part One', 'The Complete Stories: Part Two'],
    ['Henry V', 'Henry IV'],
    ['June', 'Dune'],
    ['Patchwork', 'The Patchwork-Quilt'],
    ['Zebra Crossing: The Sequel', 'Zebra Crossing: A History'],
    ['?!', '...'],
    ['?!', 'Dune'],
  ])('%s is not %s', (typed, listed) => {
    expect(slipsBetween(typed, listed)).toBeNull();
    expect(slipsBetween(listed, typed)).toBeNull();
  });
});
