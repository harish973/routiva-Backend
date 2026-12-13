import { Router } from 'express';
import { z } from 'zod';
import type { Habit, Prisma } from '@prisma/client';
import { prisma } from '../db';
import { addDays, ISODate, parseISO, toISO, todayIn } from '../lib/dates';
import { HttpError } from '../lib/errors';
import { created, ok } from '../lib/respond';
import { Frequency, validateScheduleDays } from '../lib/schedule';
import { completeHabit, undoCompletion } from '../services/completion';
import { completionDates, habitView } from '../services/habitView';
import { ah, requireAuth, uid } from '../middleware/auth';

export const habitsRouter = Router();
habitsRouter.use(requireAuth);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm');

const habitFields = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).nullable(),
  categoryId: z.string().min(1).nullable(),
  frequency: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']),
  scheduleDays: z.array(z.number().int()).max(31),
  startDate: isoDate,
  endDate: isoDate.nullable(),
  reminderEnabled: z.boolean(),
  reminderTime: hhmm.nullable(),
});
type HabitInput = z.infer<typeof habitFields>;

const createSchema = habitFields.partial().required({ title: true });
const updateSchema = habitFields.partial();

/** Cross-field rules; run on the final (merged) values so PATCH can't produce an invalid habit. */
function normalize(v: HabitInput): HabitInput {
  const problem = validateScheduleDays(v.frequency as Frequency, v.scheduleDays);
  if (problem) throw new HttpError(400, problem);
  if (v.endDate && v.endDate < v.startDate) throw new HttpError(400, 'endDate must not be before startDate');
  if (v.reminderEnabled && !v.reminderTime) throw new HttpError(400, 'reminderTime is required when reminders are enabled');
  const days = v.frequency === 'DAILY' ? [] : [...new Set(v.scheduleDays)].sort((a, b) => a - b);
  return { ...v, scheduleDays: days };
}

async function assertCategory(categoryId: string | null, userId: string) {
  if (!categoryId) return;
  const c = await prisma.habitCategory.findFirst({ where: { id: categoryId, userId } });
  if (!c) throw new HttpError(400, 'Unknown category');
}

async function ownedHabit(id: string, userId: string): Promise<Habit> {
  const habit = await prisma.habit.findFirst({ where: { id, userId } });
  if (!habit) throw new HttpError(404, 'Habit not found');
  return habit;
}

const owner = (u: { id: string; timezone: string }) => ({ id: u.id, timezone: u.timezone });
const currentUser = (req: Parameters<typeof uid>[0]) => prisma.user.findUniqueOrThrow({ where: { id: uid(req) } });

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  categoryId: z.string().optional(),
  includeArchived: z.enum(['true', 'false']).default('false'),
  sort: z.enum(['createdAt', 'title']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('asc'),
});

habitsRouter.get('/', ah(async (req, res) => {
  const q = listQuery.parse(req.query);
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const where: Prisma.HabitWhereInput = {
    userId: user.id,
    ...(q.includeArchived === 'true' ? {} : { archivedAt: null }),
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.q ? { title: { contains: q.q, mode: 'insensitive' as const } } : {}),
  };
  const [total, habits] = await Promise.all([
    prisma.habit.count({ where }),
    prisma.habit.findMany({ where, orderBy: q.sort === 'title' ? { title: q.order } : { createdAt: q.order }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
  ]);
  const dates = await completionDates(habits.map((h) => h.id));
  ok(res, habits.map((h) => habitView(h, dates.get(h.id) ?? new Set(), today)), {
    page: q.page, pageSize: q.pageSize, total, totalPages: Math.ceil(total / q.pageSize),
  });
}));

habitsRouter.post('/', ah(async (req, res) => {
  const body = createSchema.parse(req.body);
  const user = await currentUser(req);
  const today = todayIn(user.timezone);
  const v = normalize({
    title: body.title,
    description: body.description ?? null,
    categoryId: body.categoryId ?? null,
    frequency: body.frequency ?? 'DAILY',
    scheduleDays: body.scheduleDays ?? [],
    startDate: body.startDate ?? today,
    endDate: body.endDate ?? null,
    reminderEnabled: body.reminderEnabled ?? false,
    reminderTime: body.reminderTime ?? null,
  });
  await assertCategory(v.categoryId, user.id);
  const habit = await prisma.habit.create({
    data: {
      userId: user.id, title: v.title, description: v.description, categoryId: v.categoryId,
      frequency: v.frequency, scheduleDays: v.scheduleDays,
      startDate: parseISO(v.startDate), endDate: v.endDate ? parseISO(v.endDate) : null,
      reminderEnabled: v.reminderEnabled, reminderTime: v.reminderTime,
    },
  });
  created(res, habitView(habit, new Set(), today));
}));

habitsRouter.get('/:id', ah(async (req, res) => {
  const user = await currentUser(req);
  const habit = await ownedHabit(req.params.id, user.id);
  const dates = await completionDates([habit.id]);
  ok(res, habitView(habit, dates.get(habit.id) ?? new Set(), todayIn(user.timezone)));
}));

habitsRouter.patch('/:id', ah(async (req, res) => {
  const user = await currentUser(req);
  const habit = await ownedHabit(req.params.id, user.id);
  const patch = updateSchema.parse(req.body);
  const v = normalize({
    title: patch.title ?? habit.title,
    description: patch.description !== undefined ? patch.description : habit.description,
    categoryId: patch.categoryId !== undefined ? patch.categoryId : habit.categoryId,
    frequency: patch.frequency ?? habit.frequency,
    scheduleDays: patch.scheduleDays ?? habit.scheduleDays,
    startDate: patch.startDate ?? toISO(habit.startDate),
    endDate: patch.endDate !== undefined ? patch.endDate : habit.endDate ? toISO(habit.endDate) : null,
    reminderEnabled: patch.reminderEnabled ?? habit.reminderEnabled,
    reminderTime: patch.reminderTime !== undefined ? patch.reminderTime : habit.reminderTime,
  });
  await assertCategory(v.categoryId, user.id);
  const updated = await prisma.habit.update({
    where: { id: habit.id },
    data: {
      title: v.title, description: v.description, categoryId: v.categoryId,
      frequency: v.frequency, scheduleDays: v.scheduleDays,
      startDate: parseISO(v.startDate), endDate: v.endDate ? parseISO(v.endDate) : null,
      reminderEnabled: v.reminderEnabled, reminderTime: v.reminderTime,
    },
  });
  const dates = await completionDates([habit.id]);
  ok(res, habitView(updated, dates.get(habit.id) ?? new Set(), todayIn(user.timezone)));
}));

/** Soft delete: archived habits keep their history (calendar, analytics, XP stay consistent). */
habitsRouter.delete('/:id', ah(async (req, res) => {
  const habit = await ownedHabit(req.params.id, uid(req));
  if (!habit.archivedAt) await prisma.habit.update({ where: { id: habit.id }, data: { archivedAt: new Date() } });
  res.status(204).end();
}));

habitsRouter.post('/:id/complete', ah(async (req, res) => {
  const { date } = z.object({ date: isoDate.optional() }).parse(req.body ?? {});
  const user = await currentUser(req);
  const habit = await ownedHabit(req.params.id, user.id);
  const r = await completeHabit(owner(user), habit, date);
  created(res, {
    completion: r.completion,
    xp: r.xp,
    habit: habitView(habit, r.dates, todayIn(user.timezone)),
    user: r.user,
    achievementsUnlocked: r.achievementsUnlocked,
    challengesCompleted: r.challengesCompleted,
  });
}));

habitsRouter.delete('/:id/completions/:completionId', ah(async (req, res) => {
  const user = await currentUser(req);
  const habit = await ownedHabit(req.params.id, user.id);
  const r = await undoCompletion(owner(user), habit, req.params.completionId);
  ok(res, { habit: habitView(habit, r.dates, todayIn(user.timezone)), user: r.user });
}));

habitsRouter.get('/:id/completions', ah(async (req, res) => {
  const habit = await ownedHabit(req.params.id, uid(req));
  const { days } = z.object({ days: z.coerce.number().int().min(1).max(730).default(90) }).parse(req.query);
  const user = await currentUser(req);
  const from = addDays(todayIn(user.timezone), -days);
  const rows = await prisma.habitCompletion.findMany({
    where: { habitId: habit.id, completedOn: { gte: parseISO(from) } },
    orderBy: { completedOn: 'desc' },
  });
  ok(res, rows.map((r) => ({ id: r.id, date: toISO(r.completedOn) as ISODate, xpAwarded: r.xpAwarded })));
}));
