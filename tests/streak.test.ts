import { describe, expect, it } from 'vitest';
import { addDays, weekday } from '../src/lib/dates';
import { currentStreak, longestStreak } from '../src/lib/streak';

const ALL = [0, 1, 2, 3, 4, 5, 6];
const set = (...d: string[]) => new Set(d);

// 2025-01-06 is a Monday
const MON = '2025-01-06';

describe('dates', () => {
  it('computes weekday and addDays', () => {
    expect(weekday(MON)).toBe(1);
    expect(addDays(MON, -1)).toBe('2025-01-05');
    expect(addDays('2025-02-28', 1)).toBe('2025-03-01');
  });
});

describe('currentStreak (daily)', () => {
  it('is 0 with no completions', () => {
    expect(currentStreak(set(), ALL, MON)).toBe(0);
  });
  it('counts consecutive days including today', () => {
    expect(currentStreak(set('2025-01-04', '2025-01-05', MON), ALL, MON)).toBe(3);
  });
  it('keeps the streak alive while today is still pending', () => {
    expect(currentStreak(set('2025-01-04', '2025-01-05'), ALL, MON)).toBe(2);
  });
  it('breaks after a missed past day', () => {
    expect(currentStreak(set('2025-01-03', MON, '2025-01-05'), ALL, MON)).toBe(2);
    expect(currentStreak(set('2025-01-03', '2025-01-05'), ALL, MON)).toBe(1);
    expect(currentStreak(set('2025-01-03'), ALL, MON)).toBe(0);
  });
});

describe('currentStreak (schedule-aware)', () => {
  const MWF = [1, 3, 5];
  it('does not break on unscheduled days', () => {
    // Mon 6, Fri 3, Wed 1 completed; Tue/Thu/Sat/Sun skipped
    expect(currentStreak(set('2025-01-01', '2025-01-03', MON), MWF, MON)).toBe(3);
  });
  it('breaks when a scheduled day is missed', () => {
    // Wed 1 missed
    expect(currentStreak(set('2025-01-03', MON), MWF, MON)).toBe(2);
    expect(currentStreak(set('2024-12-30', '2025-01-03', MON), MWF, MON)).toBe(2);
  });
  it('is not broken when asOf is an unscheduled day', () => {
    // Tue 7 is unscheduled; Mon 6 done
    expect(currentStreak(set('2025-01-03', MON), MWF, '2025-01-07')).toBe(2);
  });
  it('ignores completions on unscheduled days', () => {
    expect(currentStreak(set('2025-01-07'), MWF, '2025-01-07')).toBe(0);
  });
  it('is 0 for an empty schedule', () => {
    expect(currentStreak(set(MON), [], MON)).toBe(0);
  });
});

describe('longestStreak', () => {
  it('finds the best run across history', () => {
    const done = set('2025-01-01', '2025-01-02', '2025-01-03', '2025-01-05', '2025-01-06');
    expect(longestStreak(done, ALL, MON)).toBe(3);
  });
  it('respects the schedule', () => {
    const done = set('2024-12-30', '2025-01-01', '2025-01-03', MON);
    expect(longestStreak(done, [1, 3, 5], MON)).toBe(4);
  });
  it('is 0 when empty', () => {
    expect(longestStreak(set(), ALL, MON)).toBe(0);
  });
});
