import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db';
import { HttpError } from '../lib/errors';
import { created, ok } from '../lib/respond';
import { ah, requireAuth, uid } from '../middleware/auth';

export const categoriesRouter = Router();
categoriesRouter.use(requireAuth);

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Expected a #RRGGBB color');
const createSchema = z.object({ name: z.string().trim().min(1).max(40), color: color.optional(), icon: z.string().max(40).optional() });
const updateSchema = z.object({ name: z.string().trim().min(1).max(40).optional(), color: color.optional(), icon: z.string().max(40).nullable().optional() });

async function owned(id: string, userId: string) {
  const c = await prisma.habitCategory.findFirst({ where: { id, userId } });
  if (!c) throw new HttpError(404, 'Category not found');
  return c;
}

categoriesRouter.get('/', ah(async (req, res) => {
  ok(res, await prisma.habitCategory.findMany({ where: { userId: uid(req) }, orderBy: { name: 'asc' } }));
}));

categoriesRouter.post('/', ah(async (req, res) => {
  const body = createSchema.parse(req.body);
  created(res, await prisma.habitCategory.create({ data: { ...body, userId: uid(req) } }));
}));

categoriesRouter.patch('/:id', ah(async (req, res) => {
  await owned(req.params.id, uid(req));
  ok(res, await prisma.habitCategory.update({ where: { id: req.params.id }, data: updateSchema.parse(req.body) }));
}));

/** Habits in the category are kept and become uncategorised. */
categoriesRouter.delete('/:id', ah(async (req, res) => {
  await owned(req.params.id, uid(req));
  await prisma.habitCategory.delete({ where: { id: req.params.id } });
  res.status(204).end();
}));
