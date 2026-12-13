import { describe, expect, it } from 'vitest';
import { currentStreak, longestStreak } from '../src/lib/streak';
import type { ScheduleSpec } from '../src/lib/schedule';

const set = (...d: string[]) => new Set(d);
const daily = (startDate = '2024-01-01', endDate: string | null = null): ScheduleSpec => ({
  frequency: 'DAILY', scheduleDays: [], startDate, endDate,
});
const weekly = (days: number[], startDate = '2024-12-01'): ScheduleSpec => ({
  frequency: 'WEEKLY', scheduleDays: days, startDate,
});
const monthly = (days: number[], startDate = '2025-01-01'): ScheduleSpec => ({
  frequency: 'MONTHLY', scheduleDays: days, startDate,
});

const MON = '2025-01-06'; // a Monday
const MWF = weekly([1, 3, 5]);

describe('currentStreak (daily)', () => {
  it('is 0 with no completions', () => expect(currentStreak(set(), daily(), MON)).toBe(0));
  it('counts consecutive days including today', () =>
    expect(currentStreak(set('2025-01-04', '2025-01-05', MON), daily(), MON)).toBe(3));
  it('keeps the streak alive while today is pending', () =>
    expect(currentStreak(set('2025-01-04', '2025-01-05'), daily(), MON)).toBe(2));
  it('breaks after a missed past day', () => {
    expect(currentStreak(set('2025-01-03', MON, '2025-01-05'), daily(), MON)).toBe(2);
    expect(currentStreak(set('2025-01-03', '2025-01-05'), daily(), MON)).toBe(1);
    expect(currentStreak(set('2025-01-03'), daily(), MON)).toBe(0);
  });
  it('does not look before the start date', () =>
    expect(currentStreak(set('2025-01-05', MON), daily('2025-01-05'), MON)).toBe(2));
  it('stops at the end date', () => {
    expect(currentStreak(set('2025-01-03', '2025-01-04'), daily('2024-01-01', '2025-01-04'), MON)).toBe(2);
    expect(currentStreak(set('2025-01-03'), daily('2024-01-01', '2025-01-04'), MON)).toBe(0);
  });
});

describe('currentStreak (weekly schedule)', () => {
  it('does not break on unscheduled days', () =>
    expect(currentStreak(set('2025-01-01', '2025-01-03', MON), MWF, MON)).toBe(3));
  it('breaks when a scheduled day is missed', () => {
    expect(currentStreak(set('2025-01-03', MON), MWF, MON)).toBe(2);
    expect(currentStreak(set('2024-12-30', '2025-01-03', MON), MWF, MON)).toBe(2);
  });
  it('is not broken when asOf is an unscheduled day', () =>
    expect(currentStreak(set('2025-01-03', MON), MWF, '2025-01-07')).toBe(2));
  it('ignores completions on unscheduled days', () =>
    expect(currentStreak(set('2025-01-07'), MWF, '2025-01-07')).toBe(0));
  it('is 0 for an empty weekly schedule', () =>
    expect(currentStreak(set(MON), weekly([]), MON)).toBe(0));
});

describe('currentStreak (monthly schedule)', () => {
  it('counts occurrences across months, clamping the 31st to month end', () =>
    expect(currentStreak(set('2025-01-31', '2025-02-28'), monthly([31]), '2025-02-28')).toBe(2));
  it('breaks when a month is missed', () =>
    expect(currentStreak(set('2025-02-28'), monthly([31]), '2025-02-28')).toBe(1));
  it('is alive between occurrences', () =>
    expect(currentStreak(set('2025-01-15'), monthly([15]), '2025-02-10')).toBe(1));
});

describe('longestStreak', () => {
  it('finds the best run across history (daily)', () => {
    const done = set('2025-01-01', '2025-01-02', '2025-01-03', '2025-01-05', MON);
    expect(longestStreak(done, daily('2025-01-01'), MON)).toBe(3);
  });
  it('respects the schedule', () => {
    const done = set('2024-12-30', '2025-01-01', '2025-01-03', MON);
    expect(longestStreak(done, weekly([1, 3, 5], '2024-12-30'), MON)).toBe(4);
  });
  it('is 0 when empty', () => expect(longestStreak(set(), daily(), MON)).toBe(0));
});
