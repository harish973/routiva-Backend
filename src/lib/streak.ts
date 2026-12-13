import { addDays, ISODate, weekday } from './dates';

const MAX_LOOKBACK_DAYS = 800;

/**
 * Schedule-aware current streak.
 *
 * - Only scheduled weekdays count. Skipping an unscheduled day never breaks a streak.
 * - A scheduled day that is still pending *today* does not break the streak yet.
 * - A completion on an unscheduled day is allowed but does not extend the streak.
 */
export function currentStreak(
  completed: ReadonlySet<ISODate>,
  scheduleDays: readonly number[],
  asOf: ISODate,
): number {
  if (scheduleDays.length === 0) return 0;
  let streak = 0;
  let d = asOf;
  for (let i = 0; i < MAX_LOOKBACK_DAYS; i++, d = addDays(d, -1)) {
    if (!scheduleDays.includes(weekday(d))) continue;
    if (completed.has(d)) {
      streak++;
      continue;
    }
    if (d === asOf) continue; // today is still pending
    break;
  }
  return streak;
}

/** Longest run of consecutive scheduled days that were completed. */
export function longestStreak(
  completed: ReadonlySet<ISODate>,
  scheduleDays: readonly number[],
  asOf: ISODate,
): number {
  if (completed.size === 0 || scheduleDays.length === 0) return 0;
  const start = [...completed].sort()[0];
  let best = 0;
  let run = 0;
  for (let d = start; d <= asOf; d = addDays(d, 1)) {
    if (!scheduleDays.includes(weekday(d))) continue;
    if (completed.has(d)) {
      run++;
      if (run > best) best = run;
    } else if (d !== asOf) {
      run = 0;
    }
  }
  return best;
}
