import { Router } from 'express';
import { prisma } from '../db';
import { ACHIEVEMENTS } from '../lib/achievements';
import { parseISO, toISO, todayIn } from '../lib/dates';
import { HttpError } from '../lib/errors';
import { created, ok } from '../lib/respond';
import { STREAK_MILESTONES, levelProgress, xpForLevel } from '../lib/xp';
import { ah, requireAuth } from '../middleware/auth';
import { habitView, loadHabits } from '../services/habitView';
import { currentUser } from '../services/user';

export const gamificationRouter = Router();
gamificationRouter.use(requireAuth);

gamificationRouter.get('/profile', ah(async (req, res) => {
  const user = await currentUser(req);
  const [unlocked, recent] = await Promise.all([
    prisma.userAchievement.count({ where: { userId: user.id } }),
    prisma.xpTransaction.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 10 }),
  ]);
  ok(res, {
    totalXp: user.totalXp,
    ...levelProgress(user.totalXp),
    achievements: { unlocked, total: ACHIEVEMENTS.length },
    recentXp: recent.map((t) => ({ amount: t.amount, reason: t.reason, at: t.createdAt })),
  });
}));

gamificationRouter.get('/achievements', ah(async (req, res) => {
  const user = await currentUser(req);
  const mine = new Map((await prisma.userAchievement.findMany({ where: { userId: user.id } })).map((a) => [a.code, a.unlockedAt] as const));
  ok(res, ACHIEVEMENTS.map((a) => ({
    code: a.code, title: a.title, description: a.description, xpReward: a.xpReward,
    unlocked: mine.has(a.code), unlockedAt: mine.get(a.code) ?? null,
  })));
}));

gamificationRouter.get('/challenges', ah(async (req, res) => {
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const challenges = await prisma.challenge.findMany({ where: { endDate: { gte: parseISO(today) } }, orderBy: { startDate: 'asc' } });
  const mine = new Map((await prisma.challengeParticipant.findMany({ where: { userId: user.id } })).map((p) => [p.challengeId, p] as const));
  const items = [];
  for (const c of challenges) {
    const p = mine.get(c.id);
    let progress = 0;
    if (p) {
      const joinedOn = todayIn(user.timezone, p.joinedAt);
      const from = joinedOn > toISO(c.startDate) ? joinedOn : toISO(c.startDate);
      progress = await prisma.habitCompletion.count({
        where: { userId: user.id, completedOn: { gte: parseISO(from), lte: c.endDate } },
      });
    }
    items.push({
      id: c.id, title: c.title, description: c.description,
      startDate: toISO(c.startDate), endDate: toISO(c.endDate),
      target: c.targetCompletions, xpReward: c.xpReward,
      joined: !!p, completed: !!p?.completedAt, progress: Math.min(progress, c.targetCompletions),
    });
  }
  ok(res, items);
}));

gamificationRouter.post('/challenges/:id/join', ah(async (req, res) => {
  const user = await currentUser(req);
  const challenge = await prisma.challenge.findUnique({ where: { id: req.params.id } });
  if (!challenge) throw new HttpError(404, 'Challenge not found');
  if (toISO(challenge.endDate) < todayIn(user.timezone)) throw new HttpError(400, 'Challenge has ended');
  const p = await prisma.challengeParticipant.create({ data: { userId: user.id, challengeId: challenge.id } }); // duplicate -> 409
  created(res, { challengeId: challenge.id, joinedAt: p.joinedAt });
}));

gamificationRouter.get('/rewards', ah(async (req, res) => {
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const { habits, dates } = await loadHabits(user.id, { includeArchived: true });
  const best = Math.max(0, ...habits.map((h) => habitView(h, dates.get(h.id) ?? new Set(), today).longestStreak));
  const { level } = levelProgress(user.totalXp);
  ok(res, {
    streakRewards: STREAK_MILESTONES.map((m) => ({ days: m.days, bonusXp: m.bonus, reached: best >= m.days })),
    levels: Array.from({ length: 10 }, (_, i) => ({ level: i + 1, xpRequired: xpForLevel(i + 1), reached: level >= i + 1 })),
  });
}));
