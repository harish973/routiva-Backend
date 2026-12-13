import { addDays, eachDay, ISODate } from './dates';
import { isScheduled, ScheduleSpec } from './schedule';

export interface HabitLite {
  id: string;
  categoryId: string | null;
  spec: ScheduleSpec;
  completed: ReadonlySet<ISODate>;
}

export interface DayPoint {
  date: ISODate;
  scheduled: number;
  completed: number;
  percent: number;
}

const pct = (done: number, total: number) => (total === 0 ? 0 : Math.round((done / total) * 100));

/** Only completions that fall on a scheduled occurrence count. */
export function daySummary(habits: readonly HabitLite[], date: ISODate): DayPoint {
  let scheduled = 0;
  let completed = 0;
  for (const h of habits) {
    if (!isScheduled(h.spec, date)) continue;
    scheduled++;
    if (h.completed.has(date)) completed++;
  }
  return { date, scheduled, completed, percent: pct(completed, scheduled) };
}

export function rangeSeries(habits: readonly HabitLite[], from: ISODate, to: ISODate): DayPoint[] {
  return eachDay(from, to).map((d) => daySummary(habits, d));
}

/** Overall completion rate (0-100) across a series: sum(completed) / sum(scheduled). */
export function seriesRate(points: readonly DayPoint[]): number {
  const scheduled = points.reduce((s, p) => s + p.scheduled, 0);
  const completed = points.reduce((s, p) => s + p.completed, 0);
  return pct(completed, scheduled);
}

export function habitRate(h: HabitLite, from: ISODate, to: ISODate): number {
  return seriesRate(rangeSeries([h], from, to));
}

export function categoryPerformance(
  habits: readonly HabitLite[],
  from: ISODate,
  to: ISODate,
): Array<{ categoryId: string | null; habits: number; rate: number }> {
  const groups = new Map<string | null, HabitLite[]>();
  for (const h of habits) {
    const list = groups.get(h.categoryId) ?? [];
    list.push(h);
    groups.set(h.categoryId, list);
  }
  return [...groups.entries()].map(([categoryId, list]) => ({
    categoryId,
    habits: list.length,
    rate: seriesRate(rangeSeries(list, from, to)),
  }));
}

/** Consecutive-week buckets (7 days each) ending at `asOf`, oldest first. */
export function weeklyBuckets(
  habits: readonly HabitLite[],
  asOf: ISODate,
  weeks: number,
): Array<{ from: ISODate; to: ISODate; rate: number; completed: number; scheduled: number }> {
  const out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const to = addDays(asOf, -7 * w);
    const from = addDays(to, -6);
    const pts = rangeSeries(habits, from, to);
    out.push({
      from,
      to,
      rate: seriesRate(pts),
      completed: pts.reduce((s, p) => s + p.completed, 0),
      scheduled: pts.reduce((s, p) => s + p.scheduled, 0),
    });
  }
  return out;
}
