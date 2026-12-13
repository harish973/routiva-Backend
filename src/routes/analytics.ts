import { Router } from 'express';
import { prisma } from '../db';
import { categoryPerformance, rangeSeries, seriesRate, weeklyBuckets } from '../lib/analytics';
import { addDays, addMonths, endOfMonth, startOfMonth, todayIn } from '../lib/dates';
import { ok } from '../lib/respond';
import { ah, requireAuth } from '../middleware/auth';
import { habitView, loadHabits } from '../services/habitView';
import { currentUser } from '../services/user';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

// Everything below is computed from persisted completions; nothing is cached or stored.

analyticsRouter.get('/overview', ah(async (req, res) => {
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const from = addDays(today, -29);
  const { habits, lites, dates } = await loadHabits(user.id, { includeArchived: true });
  const active = habits.filter((h) => !h.archivedAt);
  const views = active.map((h) => habitView(h, dates.get(h.id) ?? new Set(), today));
  const names = new Map((await prisma.habitCategory.findMany({ where: { userId: user.id } })).map((c) => [c.id, c.name] as const));
  const days = rangeSeries(lites, from, today);
  ok(res, {
    range: { from, to: today },
    completionRate: seriesRate(days),
    totalCompletions: await prisma.habitCompletion.count({ where: { userId: user.id } }),
    activeHabits: active.length,
    bestCurrentStreak: Math.max(0, ...views.map((v) => v.currentStreak)),
    longestStreak: Math.max(0, ...views.map((v) => v.longestStreak)),
    consistency: days,
    categories: categoryPerformance(lites, from, today).map((c) => ({
      ...c,
      name: c.categoryId ? names.get(c.categoryId) ?? 'Unknown' : 'Uncategorised',
    })),
  });
}));

analyticsRouter.get('/weekly', ah(async (req, res) => {
  const user = await currentUser(req);
  const { lites } = await loadHabits(user.id, { includeArchived: true });
  ok(res, { weeks: weeklyBuckets(lites, todayIn(user.timezone), 8) });
}));

analyticsRouter.get('/monthly', ah(async (req, res) => {
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const { lites } = await loadHabits(user.id, { includeArchived: true });
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const from = addMonths(startOfMonth(today), -i);
    const end = endOfMonth(from);
    const pts = rangeSeries(lites, from, end < today ? end : today);
    months.push({
      month: from.slice(0, 7),
      rate: seriesRate(pts),
      completed: pts.reduce((s, p) => s + p.completed, 0),
      scheduled: pts.reduce((s, p) => s + p.scheduled, 0),
    });
  }
  ok(res, { months });
}));

analyticsRouter.get('/streaks', ah(async (req, res) => {
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const { habits, dates } = await loadHabits(user.id);
  ok(res, habits.map((h) => {
    const v = habitView(h, dates.get(h.id) ?? new Set(), today);
    return { habitId: h.id, title: h.title, currentStreak: v.currentStreak, longestStreak: v.longestStreak };
  }));
}));
