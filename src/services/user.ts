import type { Request } from 'express';
import { prisma } from '../db';
import { uid } from '../middleware/auth';

export const currentUser = (req: Request) => prisma.user.findUniqueOrThrow({ where: { id: uid(req) } });
