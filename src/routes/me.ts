import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { isValidTimezone } from '../lib/dates';
import { levelProgress } from '../lib/xp';
import { ah, AuthedRequest, requireAuth } from '../middleware/auth';

export const meRouter = Router();
meRouter.use(requireAuth);

const patchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  timezone: z.string().refine(isValidTimezone, 'Invalid IANA timezone').optional(),
});

const view = (u: { id: string; email: string; name: string; timezone: string; totalXp: number }) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  timezone: u.timezone,
  totalXp: u.totalXp,
  ...levelProgress(u.totalXp),
});

meRouter.get(
  '/',
  ah(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: (req as AuthedRequest).userId } });
    res.json(view(user));
  }),
);

meRouter.patch(
  '/',
  ah(async (req, res) => {
    const data = patchSchema.parse(req.body);
    const user = await prisma.user.update({ where: { id: (req as AuthedRequest).userId }, data });
    res.json(view(user));
  }),
);
