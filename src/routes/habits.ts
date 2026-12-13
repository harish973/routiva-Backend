import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError } from '../lib/errors';
import { addDays, ISODate, parseISO, toISO, todayIn } from '../lib/dates';
import { currentStreak, longestStreak } from '../lib/streak';
import { levelProgress, xpForCompletion } from '../lib/xp';
import { ah, AuthedRequest, requireAuth } from '../middleware/auth';

export const habitsRouter = Router();
habitsRouter.use(requireAuth);

const MAX_BACKFILL_DAYS = 7;
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const scheduleSchema = z
  .array(z.number().int().min(0).max(6))
  .min(1)
  .max(7)
  .transform((a) => [...new Set(a)].sort((x, y) => x - y));

const createSchema = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  scheduleDays: scheduleSchema.default([0, 1, 2, 3, 4, 5, 6]),
});
const updateSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  scheduleDays: scheduleSchema.optional(),
});
const completeSchema = z.object({ date: isoDate.optional() });

const uid = (req: unknown) => (req as AuthedRequest).userId;

async function ownedHabit(id: string, userId: string) {
  const habit = await prisma.habit.findFirst({ where: { id, userId } });
  if (!habit) throw new HttpError(404, 'Habit not found');
  return habit;
}

function withStats(
  habit: { id: string; title: string; description: string | null; scheduleDays: number[]; archivedAt: Date | null; createdAt: Date },
  dates: Set<ISODate>,
  today: ISODate,
) {
  return {
    ...habit,
    currentStreak: currentStreak(dates, habit.scheduleDays, today),
    longestStreak: longestStreak(dates, habit.scheduleDays, today),
    completedToday: dates.has(today),
    totalCompletions: dates.size,
  };
}

async function datesFor(habitId: string): Promise<Set<ISODate>> {
  const rows = await prisma.habitCompletion.findMany({ where: { habitId }, select: { completedOn: true } });
  return new Set(rows.map((r) => toISO(r.completedOn)));
}

habitsRouter.get(
  '/',
  ah(async (req, res) => {
    const userId = uid(req);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const today = todayIn(user.timezone);
    const includeArchived = req.query.includeArchived === 'true';
    const habits = await prisma.habit.findMany({
      where: { userId, ...(includeArchived ? {} : { archivedAt: null }) },
      orderBy: { createdAt: 'asc' },
    });
    const rows = await prisma.habitCompletion.findMany({
      where: { habitId: { in: habits.map((h) => h.id) } },
      select: { habitId: true, completedOn: true },
    });
    const byHabit = new Map<string, Set<ISODate>>();
    for (const r of rows) {
      if (!byHabit.has(r.habitId)) byHabit.set(r.habitId, new Set());
      byHabit.get(r.habitId)!.add(toISO(r.completedOn));
    }
    res.json(habits.map((h) => withStats(h, byHabit.get(h.id) ?? new Set(), today)));
  }),
);

habitsRouter.post(
  '/',
  ah(async (req, res) => {
    const userId = uid(req);
    const body = createSchema.parse(req.body);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const habit = await prisma.habit.create({ data: { ...body, userId } });
    res.status(201).json(withStats(habit, new Set(), todayIn(user.timezone)));
  }),
);

habitsRouter.get(
  '/:id',
  ah(async (req, res) => {
    const userId = uid(req);
    const habit = await ownedHabit(req.params.id, userId);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    res.json(withStats(habit, await datesFor(habit.id), todayIn(user.timezone)));
  }),
);

habitsRouter.patch(
  '/:id',
  ah(async (req, res) => {
    const userId = uid(req);
    await ownedHabit(req.params.id, userId);
    const data = updateSchema.parse(req.body);
    const habit = await prisma.habit.update({ where: { id: req.params.id }, data });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    res.json(withStats(habit, await datesFor(habit.id), todayIn(user.timezone)));
  }),
);

/** Archive (soft delete) keeps history and XP intact. */
habitsRouter.delete(
  '/:id',
  ah(async (req, res) => {
    await ownedHabit(req.params.id, uid(req));
    await prisma.habit.update({ where: { id: req.params.id }, data: { archivedAt: new Date() } });
    res.status(204).end();
  }),
);

habitsRouter.post(
  '/:id/completions',
  ah(async (req, res) => {
    const userId = uid(req);
    const { date } = completeSchema.parse(req.body ?? {});
    const habit = await ownedHabit(req.params.id, userId);
    if (habit.archivedAt) throw new HttpError(400, 'Habit is archived');

    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const today = todayIn(user.timezone);
    const on = date ?? today;
    if (on > today) throw new HttpError(400, 'Cannot complete a habit in the future');
    if (on < addDays(today, -MAX_BACKFILL_DAYS)) {
      throw new HttpError(400, `Can only backfill up to ${MAX_BACKFILL_DAYS} days`);
    }

    const result = await prisma.$transaction(async (tx) => {
      const rows = await tx.habitCompletion.findMany({
        where: { habitId: habit.id },
        select: { completedOn: true },
      });
      const dates = new Set(rows.map((r) => toISO(r.completedOn)));
      if (dates.has(on)) throw new HttpError(409, 'Already completed for that date');

      const before = currentStreak(dates, habit.scheduleDays, today);
      dates.add(on);
      const after = currentStreak(dates, habit.scheduleDays, today);
      const xp = xpForCompletion(before, after);

      await tx.habitCompletion.create({
        data: { habitId: habit.id, userId, completedOn: parseISO(on), xpAwarded: xp.total },
      });
      const updated = await tx.user.update({
        where: { id: userId },
        data: { totalXp: { increment: xp.total } },
      });
      return { xp, dates, totalXp: updated.totalXp };
    });

    res.status(201).json({
      habit: withStats(habit, result.dates, today),
      xpAwarded: result.xp,
      user: { totalXp: result.totalXp, ...levelProgress(result.totalXp) },
    });
  }),
);

/** Undo a completion; the XP it awarded is taken back. */
habitsRouter.delete(
  '/:id/completions/:date',
  ah(async (req, res) => {
    const userId = uid(req);
    const on = isoDate.parse(req.params.date);
    const habit = await ownedHabit(req.params.id, userId);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const today = todayIn(user.timezone);

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.habitCompletion.findUnique({
        where: { habitId_completedOn: { habitId: habit.id, completedOn: parseISO(on) } },
      });
      if (!existing) throw new HttpError(404, 'No completion on that date');
      await tx.habitCompletion.delete({ where: { id: existing.id } });
      const current = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      const updated = await tx.user.update({
        where: { id: userId },
        data: { totalXp: Math.max(0, current.totalXp - existing.xpAwarded) },
      });
      const rows = await tx.habitCompletion.findMany({
        where: { habitId: habit.id },
        select: { completedOn: true },
      });
      return { dates: new Set(rows.map((r) => toISO(r.completedOn))), totalXp: updated.totalXp };
    });

    res.json({
      habit: withStats(habit, result.dates, today),
      user: { totalXp: result.totalXp, ...levelProgress(result.totalXp) },
    });
  }),
);

habitsRouter.get(
  '/:id/completions',
  ah(async (req, res) => {
    const habit = await ownedHabit(req.params.id, uid(req));
    const rows = await prisma.habitCompletion.findMany({
      where: { habitId: habit.id },
      orderBy: { completedOn: 'desc' },
      take: 365,
    });
    res.json(rows.map((r) => ({ date: toISO(r.completedOn), xpAwarded: r.xpAwarded })));
  }),
);
