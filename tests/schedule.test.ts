import { describe, expect, it } from 'vitest';
import { addDays, addMonths, endOfMonth, startOfMonth, startOfWeek, weekday, todayIn } from '../src/lib/dates';
import { isScheduled, scheduledDaysInRange, validateScheduleDays } from '../src/lib/schedule';

describe('dates', () => {
  it('weekday / addDays / month helpers', () => {
    expect(weekday('2025-01-06')).toBe(1);
    expect(addDays('2025-02-28', 1)).toBe('2025-03-01');
    expect(startOfMonth('2025-03-17')).toBe('2025-03-01');
    expect(endOfMonth('2024-02-10')).toBe('2024-02-29');
    expect(addMonths('2025-01-15', -1)).toBe('2024-12-01');
    expect(startOfWeek('2025-01-08')).toBe('2025-01-06');
    expect(startOfWeek('2025-01-12')).toBe('2025-01-06');
  });
  it('todayIn follows the timezone, not UTC', () => {
    const instant = new Date('2025-01-06T20:00:00Z'); // already Jan 7 in Kolkata
    expect(todayIn('UTC', instant)).toBe('2025-01-06');
    expect(todayIn('Asia/Kolkata', instant)).toBe('2025-01-07');
    expect(todayIn('America/Los_Angeles', instant)).toBe('2025-01-06');
  });
});

describe('isScheduled', () => {
  const daily = { frequency: 'DAILY' as const, scheduleDays: [], startDate: '2025-01-10', endDate: '2025-01-12' };
  it('respects start and end dates', () => {
    expect(isScheduled(daily, '2025-01-09')).toBe(false);
    expect(isScheduled(daily, '2025-01-10')).toBe(true);
    expect(isScheduled(daily, '2025-01-12')).toBe(true);
    expect(isScheduled(daily, '2025-01-13')).toBe(false);
  });
  it('weekly uses weekdays', () => {
    const w = { frequency: 'WEEKLY' as const, scheduleDays: [1, 3], startDate: '2025-01-01' };
    expect(scheduledDaysInRange(w, '2025-01-06', '2025-01-12')).toEqual(['2025-01-06', '2025-01-08']);
  });
  it('monthly clamps day 31 to short months', () => {
    const m = { frequency: 'MONTHLY' as const, scheduleDays: [31], startDate: '2024-01-01' };
    expect(isScheduled(m, '2024-02-29')).toBe(true);
    expect(isScheduled(m, '2024-02-28')).toBe(false);
    expect(isScheduled(m, '2025-02-28')).toBe(true);
    expect(isScheduled(m, '2025-04-30')).toBe(true);
    expect(isScheduled(m, '2025-04-29')).toBe(false);
  });
});

describe('validateScheduleDays', () => {
  it('accepts valid input', () => {
    expect(validateScheduleDays('DAILY', [])).toBeNull();
    expect(validateScheduleDays('WEEKLY', [0, 6])).toBeNull();
    expect(validateScheduleDays('MONTHLY', [1, 31])).toBeNull();
  });
  it('rejects empty and out-of-range days', () => {
    expect(validateScheduleDays('WEEKLY', [])).toMatch(/required/);
    expect(validateScheduleDays('WEEKLY', [7])).toMatch(/between 0 and 6/);
    expect(validateScheduleDays('MONTHLY', [0])).toMatch(/between 1 and 31/);
  });
});
