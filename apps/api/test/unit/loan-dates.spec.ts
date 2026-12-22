import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clubClock, endOfClubDay } from '../../src/common/dates.js';
import {
  dueDate,
  returnDay,
  returnTime,
} from '../../src/requests/loan-dates.js';

// Half past midnight on the 21st in the club, and still the 20th in UTC.
const NOW = new Date('2026-12-20T19:30:00Z');
beforeEach(() => void vi.useFakeTimers({ now: NOW }));
afterEach(() => void vi.useRealTimers());

describe('the day a book is due', () => {
  it('is from today, for a year at most', () => {
    expect(dueDate('2026-12-21')).toEqual(endOfClubDay('2026-12-21'));
    expect(() => dueDate('2026-12-20')).toThrow('from today onwards');
    expect(dueDate('2027-12-21')).toEqual(endOfClubDay('2027-12-21'));
    expect(() => dueDate('2027-12-22')).toThrow('within a year');
  });

  it('only moves forward when a reader is given more time', () => {
    const dueNow = endOfClubDay('2027-01-10');
    expect(() => dueDate('2027-01-10', dueNow)).toThrow('later return date');
    expect(dueDate('2027-01-11', dueNow)).toEqual(endOfClubDay('2027-01-11'));
    // Already late, so any day from today is more time.
    const late = endOfClubDay('2026-12-01');
    expect(() => dueDate('2026-12-05', late)).toThrow('from today onwards');
    expect(dueDate('2026-12-21', late)).toEqual(endOfClubDay('2026-12-21'));
  });
});

describe('the day a book came back', () => {
  const lentAt = new Date('2026-12-01T10:00:00Z');

  it('is now, unless the librarian says otherwise', () => {
    expect(returnTime(undefined, lentAt)).toEqual(NOW);
    expect(returnTime('2026-12-21', lentAt)).toEqual(NOW);
    expect(clubClock(returnTime('2026-12-15', lentAt)).day).toBe('2026-12-15');
  });

  it('is on time all through the day it was due', () => {
    const dueAt = endOfClubDay('2026-12-15');
    expect(returnTime('2026-12-15', lentAt) > dueAt).toBe(false);
    expect(returnTime('2026-12-16', lentAt) > dueAt).toBe(true);
  });

  it('is not in the future, or before the book was lent', () => {
    expect(() => returnTime('2026-12-22', lentAt)).toThrow('already come');
    expect(() => returnTime('2026-11-30', lentAt)).toThrow('was lent');
    expect(returnTime('2026-12-01', lentAt)).toEqual(
      endOfClubDay('2026-12-01'),
    );
  });
});

describe('the day a reader says they gave a book back', () => {
  const lentAt = new Date('2026-12-01T10:00:00Z');

  it('has come, by the club calendar', () => {
    expect(returnDay('2026-12-21', lentAt)).toBe('2026-12-21');
    expect(() => returnDay('2026-12-22', lentAt)).toThrow('already come');
  });

  it('is not before the book was lent', () => {
    expect(returnDay('2026-12-01', lentAt)).toBe('2026-12-01');
    expect(() => returnDay('2026-11-30', lentAt)).toThrow('was lent');
  });
});
