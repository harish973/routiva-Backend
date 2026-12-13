import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { daySummary, rangeSeries, DayPoint } from '../lib/analytics';
import { endOfMonth, ISODate, parseISO, todayIn } from '../lib/dates';
import { ok } from '../lib/respond';
import { isScheduled } from '../lib/schedule';
import { ah, requireAuth } from '../middleware/auth';
import { habitView, loadHabits, specOf } from '../services/habitView';
import { currentUser } from '../services/user';

export const calendarRouter = Router();
calendarRouter.use(requireAuth);

const statusOf = (p: DayPoint, today: ISODate) =>
  p.scheduled === 0 ? 'NONE'
  : p.completed === p.scheduled ? 'COMPLETE'
  : p.completed > 0 ? 'PARTIAL'
  : p.date < today ? 'MISSED'
  : 'PENDING';

calendarRouter.get('/', ah(async (req, res) => {
  const { month: m } = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM').optional() }).parse(req.query);
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const month = m ?? today.slice(0, 7);
  const from = `${month}-01`;
  // Archived habits are included so past months keep showing their real history.
  const { lites } = await loadHabits(user.id, { includeArchived: true });
  const days = rangeSeries(lites, from, endOfMonth(from)).map((p) => ({ ...p, status: statusOf(p, today) }));
  ok(res, { month, days });
}));

calendarRouter.get('/:date', ah(async (req, res) => {
  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD').parse(req.params.date);
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const { habits, lites, dates } = await loadHabits(user.id, { includeArchived: true });
  const done = await prisma.habitCompletion.findMany({ where: { userId: user.id, completedOn: parseISO(date) } });
  const completionByHabit = new Map(done.map((c) => [c.habitId, c.id] as const));
  const items = habits
    .filter((h) => isScheduled(specOf(h), date))
    .map((h) => ({
      habitId: h.id,
      title: h.title,
      categoryId: h.categoryId,
      completed: completionByHabit.has(h.id),
      completionId: completionByHabit.get(h.id) ?? null,
      currentStreak: habitView(h, dates.get(h.id) ?? new Set(), today).currentStreak,
    }));
  ok(res, { date, summary: daySummary(lites, date), habits: items });
}));
