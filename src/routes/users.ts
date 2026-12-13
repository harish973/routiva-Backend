import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { isValidTimezone } from '../lib/dates';
import { HttpError } from '../lib/errors';
import { verifyPassword } from '../lib/password';
import { ok } from '../lib/respond';
import { levelProgress } from '../lib/xp';
import { ah, requireAuth, uid } from '../middleware/auth';

export const usersRouter = Router();
usersRouter.use(requireAuth);

const patchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  timezone: z.string().refine(isValidTimezone, 'Invalid IANA timezone').optional(),
});
const deleteSchema = z.object({ password: z.string().min(1) });

const view = (u: { id: string; email: string; name: string; timezone: string; totalXp: number; createdAt: Date }) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  timezone: u.timezone,
  createdAt: u.createdAt,
  totalXp: u.totalXp,
  ...levelProgress(u.totalXp),
});

usersRouter.get('/me', ah(async (req, res) => {
  ok(res, view(await prisma.user.findUniqueOrThrow({ where: { id: uid(req) } })));
}));

usersRouter.patch('/me', ah(async (req, res) => {
  const data = patchSchema.parse(req.body);
  ok(res, view(await prisma.user.update({ where: { id: uid(req) }, data })));
}));

/** Permanent deletion (GDPR-style): requires the password and cascades to every owned record. */
usersRouter.delete('/me', ah(async (req, res) => {
  const { password } = deleteSchema.parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: uid(req) } });
  if (!(await verifyPassword(user.passwordHash, password))) throw new HttpError(401, 'Incorrect password');
  await prisma.user.delete({ where: { id: user.id } });
  res.status(204).end();
}));
