import { dayOfMonth, daysInMonthOf, eachDay, ISODate, weekday } from './dates';

export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export interface ScheduleSpec {
  frequency: Frequency;
  /** WEEKLY: 0 (Sun) - 6 (Sat). MONTHLY: 1-31. Ignored for DAILY. */
  scheduleDays: readonly number[];
  startDate: ISODate;
  endDate?: ISODate | null;
}

/**
 * Is the habit due on `d`?
 * MONTHLY days beyond a short month's length fall on that month's last day
 * (a "31st" habit is due on Feb 28/29).
 */
export function isScheduled(spec: ScheduleSpec, d: ISODate): boolean {
  if (d < spec.startDate) return false;
  if (spec.endDate && d > spec.endDate) return false;
  switch (spec.frequency) {
    case 'DAILY':
      return true;
    case 'WEEKLY':
      return spec.scheduleDays.includes(weekday(d));
    case 'MONTHLY': {
      const dom = dayOfMonth(d);
      const last = daysInMonthOf(d);
      return spec.scheduleDays.some((s) => Math.min(s, last) === dom);
    }
  }
}

export function scheduledDaysInRange(spec: ScheduleSpec, from: ISODate, to: ISODate): ISODate[] {
  return eachDay(from, to).filter((d) => isScheduled(spec, d));
}

/** Shape check used by the API: DAILY needs no days, WEEKLY 0-6, MONTHLY 1-31, at least one day. */
export function validateScheduleDays(frequency: Frequency, days: readonly number[]): string | null {
  if (frequency === 'DAILY') return null;
  if (days.length === 0) return 'scheduleDays is required for WEEKLY and MONTHLY habits';
  const [min, max] = frequency === 'WEEKLY' ? [0, 6] : [1, 31];
  if (days.some((n) => !Number.isInteger(n) || n < min || n > max)) {
    return `scheduleDays must be integers between ${min} and ${max} for ${frequency} habits`;
  }
  return null;
}
