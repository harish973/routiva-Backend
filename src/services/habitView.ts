import type { Habit } from '@prisma/client';
import { prisma } from '../db';
import { HabitLite } from '../lib/analytics';
import { ISODate, toISO } from '../lib/dates';
import { ScheduleSpec, isScheduled } from '../lib/schedule';
import { currentStreak, longestStreak } from '../lib/streak';

/** Archived habits stop being due on the day they were archived; their history stays intact. */
export function specOf(h: Habit): ScheduleSpec {
  let endDate = h.endDate ? toISO(h.endDate) : null;
  if (h.archivedAt) {
    const archived = toISO(h.archivedAt);
    if (!endDate || archived < endDate) endDate = archived;
  }
  return { frequency: h.frequency, scheduleDays: h.scheduleDays, startDate: toISO(h.startDate), endDate };
}

export async function completionDates(habitIds: string[]): Promise<Map<string, Set<ISODate>>> {
  const map = new Map<string, Set<ISODate>>();
  if (habitIds.length === 0) return map;
  const rows = await prisma.habitCompletion.findMany({
    where: { habitId: { in: habitIds } },
    select: { habitId: true, completedOn: true },
  });
  for (const r of rows) {
    if (!map.has(r.habitId)) map.set(r.habitId, new Set());
    map.get(r.habitId)!.add(toISO(r.completedOn));
  }
  return map;
}

export const toLite = (h: Habit, dates: Map<string, Set<ISODate>>): HabitLite => ({
  id: h.id,
  categoryId: h.categoryId,
  spec: specOf(h),
  completed: dates.get(h.id) ?? new Set(),
});

export function habitView(h: Habit, completed: ReadonlySet<ISODate>, today: ISODate) {
  const spec = specOf(h);
  return {
    id: h.id,
    title: h.title,
    description: h.description,
    categoryId: h.categoryId,
    frequency: h.frequency,
    scheduleDays: h.scheduleDays,
    startDate: toISO(h.startDate),
    endDate: h.endDate ? toISO(h.endDate) : null,
    reminderEnabled: h.reminderEnabled,
    reminderTime: h.reminderTime,
    archivedAt: h.archivedAt,
    createdAt: h.createdAt,
    currentStreak: currentStreak(completed, spec, today),
    longestStreak: longestStreak(completed, spec, today),
    scheduledToday: isScheduled(spec, today),
    completedToday: completed.has(today),
    totalCompletions: completed.size,
  };
}

/** The user's habits plus their completion history, for dashboards, calendar and analytics. */
export async function loadHabits(userId: string, opts: { includeArchived?: boolean } = {}) {
  const habits = await prisma.habit.findMany({
    where: { userId, ...(opts.includeArchived ? {} : { archivedAt: null }) },
    orderBy: { createdAt: 'asc' },
  });
  const dates = await completionDates(habits.map((h) => h.id));
  return { habits, dates, lites: habits.map((h) => toLite(h, dates)) };
}
