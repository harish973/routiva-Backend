import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { ok } from '../lib/respond';
import { ah, requireAuth, uid } from '../middleware/auth';

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

const patchSchema = z.object({
  theme: z.enum(['SYSTEM', 'LIGHT', 'DARK']).optional(),
  notificationsEnabled: z.boolean().optional(),
  dailyReminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm').nullable().optional(),
  shareProgress: z.boolean().optional(),
});

const view = (s: { theme: string; notificationsEnabled: boolean; dailyReminderTime: string | null; shareProgress: boolean }) => ({
  theme: s.theme,
  notificationsEnabled: s.notificationsEnabled,
  dailyReminderTime: s.dailyReminderTime,
  shareProgress: s.shareProgress,
});

settingsRouter.get('/', ah(async (req, res) => {
  const userId = uid(req);
  ok(res, view(await prisma.userSettings.upsert({ where: { userId }, update: {}, create: { userId } })));
}));

settingsRouter.patch('/', ah(async (req, res) => {
  const userId = uid(req);
  const data = patchSchema.parse(req.body);
  ok(res, view(await prisma.userSettings.upsert({ where: { userId }, update: data, create: { userId, ...data } })));
}));
