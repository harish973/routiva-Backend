import { addDays, ISODate } from './dates';
import { isScheduled, ScheduleSpec } from './schedule';

const MAX_LOOKBACK_DAYS = 1500;

/**
 * Schedule-aware current streak, counted in scheduled occurrences.
 *
 * - Unscheduled days never break a streak.
 * - An occurrence that is still pending on `asOf` does not break it yet.
 * - Completions on unscheduled days are ignored.
 * - Occurrences outside [startDate, endDate] do not exist.
 */
export function currentStreak(
  completed: ReadonlySet<ISODate>,
  spec: ScheduleSpec,
  asOf: ISODate,
): number {
  let streak = 0;
  let d = spec.endDate && spec.endDate < asOf ? spec.endDate : asOf;
  for (let i = 0; i < MAX_LOOKBACK_DAYS && d >= spec.startDate; i++, d = addDays(d, -1)) {
    if (!isScheduled(spec, d)) continue;
    if (completed.has(d)) {
      streak++;
      continue;
    }
    if (d === asOf) continue; // today is still pending
    break;
  }
  return streak;
}

/** Longest run of consecutive scheduled occurrences that were completed. */
export function longestStreak(
  completed: ReadonlySet<ISODate>,
  spec: ScheduleSpec,
  asOf: ISODate,
): number {
  const end = spec.endDate && spec.endDate < asOf ? spec.endDate : asOf;
  let best = 0;
  let run = 0;
  for (let d = spec.startDate; d <= end; d = addDays(d, 1)) {
    if (!isScheduled(spec, d)) continue;
    if (completed.has(d)) {
      run++;
      if (run > best) best = run;
    } else if (d !== asOf) {
      run = 0;
    }
  }
  return best;
}
