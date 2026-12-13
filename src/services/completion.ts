import type { Habit, Prisma } from '@prisma/client';
import { prisma } from '../db';
import { newlyUnlocked } from '../lib/achievements';
import { addDays, ISODate, parseISO, toISO, todayIn } from '../lib/dates';
import { HttpError } from '../lib/errors';
import { isScheduled } from '../lib/schedule';
import { currentStreak } from '../lib/streak';
import { levelForXp, levelProgress, xpForCompletion } from '../lib/xp';
import { specOf } from './habitView';

export const MAX_BACKFILL_DAYS = 7;

interface Owner {
  id: string;
  timezone: string;
}

async function addXp(tx: Prisma.TransactionClient, userId: string, amount: number, reason: string, completionId?: string) {
  await tx.xpTransaction.create({ data: { userId, amount, reason, completionId } });
  const user = await tx.user.update({ where: { id: userId }, data: { totalXp: { increment: amount } } });
  return user.totalXp;
}

/**
 * Records a completion and everything that follows from it - XP, achievements,
 * challenge progress - in ONE transaction. The unique (habitId, completedOn)
 * constraint is the final guard against concurrent duplicates (surfaces as 409).
 */
export async function completeHabit(owner: Owner, habit: Habit, on?: ISODate) {
  if (habit.archivedAt) throw new HttpError(400, 'Habit is archived');
  const today = todayIn(owner.timezone);
  const date = on ?? today;
  if (date > today) throw new HttpError(400, 'Cannot complete a habit in the future');
  if (date < addDays(today, -MAX_BACKFILL_DAYS)) {
    throw new HttpError(400, `Can only backfill up to ${MAX_BACKFILL_DAYS} days`);
  }
  const spec = specOf(habit);
  if (!isScheduled(spec, date)) throw new HttpError(400, 'Habit is not scheduled on that date');

  return prisma.$transaction(async (tx) => {
    const rows = await tx.habitCompletion.findMany({ where: { habitId: habit.id }, select: { completedOn: true } });
    const dates = new Set<ISODate>(rows.map((r) => toISO(r.completedOn)));
    if (dates.has(date)) throw new HttpError(409, 'Already completed for that date');

    const before = currentStreak(dates, spec, today);
    dates.add(date);
    const after = currentStreak(dates, spec, today);
    const xp = xpForCompletion(before, after);

    const completion = await tx.habitCompletion.create({
      data: { habitId: habit.id, userId: owner.id, completedOn: parseISO(date), xpAwarded: xp.total },
    });
    let totalXp = await addXp(tx, owner.id, xp.total, 'COMPLETION', completion.id);

    // Achievements (re-evaluated because their own XP can unlock level-based ones)
    const totalCompletions = await tx.habitCompletion.count({ where: { userId: owner.id } });
    const have = new Set((await tx.userAchievement.findMany({ where: { userId: owner.id }, select: { code: true } })).map((a) => a.code));
    const unlocked: Array<{ code: string; title: string; xpReward: number }> = [];
    for (let pass = 0; pass < 3; pass++) {
      const fresh = newlyUnlocked({ totalCompletions, bestStreak: after, level: levelForXp(totalXp) }, have);
      if (fresh.length === 0) break;
      for (const a of fresh) {
        await tx.userAchievement.create({ data: { userId: owner.id, code: a.code } });
        totalXp = await addXp(tx, owner.id, a.xpReward, 'ACHIEVEMENT');
        have.add(a.code);
        unlocked.push({ code: a.code, title: a.title, xpReward: a.xpReward });
      }
    }

    // Challenges
    const challengesCompleted: Array<{ id: string; title: string; xpReward: number }> = [];
    const joined = await tx.challengeParticipant.findMany({
      where: { userId: owner.id, completedAt: null },
      include: { challenge: true },
    });
    for (const p of joined) {
      const c = p.challenge;
      const joinedOn = todayIn(owner.timezone, p.joinedAt);
      const from = joinedOn > toISO(c.startDate) ? joinedOn : toISO(c.startDate);
      const to = toISO(c.endDate);
      if (date < from || date > to) continue;
      const count = await tx.habitCompletion.count({
        where: { userId: owner.id, completedOn: { gte: parseISO(from), lte: parseISO(to) } },
      });
      if (count >= c.targetCompletions) {
        await tx.challengeParticipant.update({ where: { id: p.id }, data: { completedAt: new Date() } });
        totalXp = await addXp(tx, owner.id, c.xpReward, 'CHALLENGE');
        challengesCompleted.push({ id: c.id, title: c.title, xpReward: c.xpReward });
      }
    }

    return {
      completion: { id: completion.id, date, xpAwarded: xp.total },
      xp,
      dates,
      user: { totalXp, ...levelProgress(totalXp) },
      achievementsUnlocked: unlocked,
      challengesCompleted,
    };
  });
}

/**
 * Undo: removes the completion and reverses exactly the XP it awarded (recorded
 * as a negative XpTransaction so history stays auditable). Achievements and
 * challenge rewards already granted are intentionally kept.
 */
export async function undoCompletion(owner: Owner, habit: Habit, completionId: string) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.habitCompletion.findFirst({
      where: { id: completionId, habitId: habit.id, userId: owner.id },
    });
    if (!existing) throw new HttpError(404, 'Completion not found');
    await tx.habitCompletion.delete({ where: { id: existing.id } });

    const current = await tx.user.findUniqueOrThrow({ where: { id: owner.id } });
    const reversal = Math.min(existing.xpAwarded, current.totalXp); // never go below 0
    await tx.xpTransaction.create({
      data: { userId: owner.id, amount: -reversal, reason: 'REVERSAL', completionId: existing.id },
    });
    const updated = await tx.user.update({ where: { id: owner.id }, data: { totalXp: { decrement: reversal } } });

    const rows = await tx.habitCompletion.findMany({ where: { habitId: habit.id }, select: { completedOn: true } });
    return {
      dates: new Set<ISODate>(rows.map((r) => toISO(r.completedOn))),
      user: { totalXp: updated.totalXp, ...levelProgress(updated.totalXp) },
    };
  });
}
