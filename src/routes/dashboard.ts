import { Router } from 'express';
import { prisma } from '../db';
import { daySummary, rangeSeries, seriesRate } from '../lib/analytics';
import { addDays, parseISO, todayIn } from '../lib/dates';
import { ok } from '../lib/respond';
import { levelProgress } from '../lib/xp';
import { ah, requireAuth } from '../middleware/auth';
import { habitView, loadHabits } from '../services/habitView';
import { currentUser } from '../services/user';

export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);

dashboardRouter.get('/summary', ah(async (req, res) => {
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const { habits, lites, dates } = await loadHabits(user.id);
  const views = habits.map((h) => habitView(h, dates.get(h.id) ?? new Set(), today));
  ok(res, {
    date: today,
    today: daySummary(lites, today),
    activeHabits: habits.length,
    bestCurrentStreak: Math.max(0, ...views.map((v) => v.currentStreak)),
    totalXp: user.totalXp,
    ...levelProgress(user.totalXp),
  });
}));

dashboardRouter.get('/today', ah(async (req, res) => {
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const { habits, dates } = await loadHabits(user.id);
  const done = await prisma.habitCompletion.findMany({ where: { userId: user.id, completedOn: parseISO(today) } });
  const completionByHabit = new Map(done.map((c) => [c.habitId, c.id] as const));
  const items = habits
    .map((h) => habitView(h, dates.get(h.id) ?? new Set(), today))
    .filter((v) => v.scheduledToday)
    .map((v) => ({ ...v, completionId: completionByHabit.get(v.id) ?? null }));
  ok(res, { date: today, habits: items });
}));

dashboardRouter.get('/weekly', ah(async (req, res) => {
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const { lites } = await loadHabits(user.id);
  const days = rangeSeries(lites, addDays(today, -6), today);
  ok(res, { from: days[0].date, to: today, rate: seriesRate(days), days });
}));
