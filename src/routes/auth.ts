import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../db';
import { config } from '../config';
import { HttpError } from '../lib/errors';
import { isValidTimezone } from '../lib/dates';
import { generateRefreshToken, hashToken, signAccessToken } from '../lib/tokens';
import { ah } from '../middleware/auth';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
  name: z.string().trim().min(1).max(80),
  timezone: z.string().refine(isValidTimezone, 'Invalid IANA timezone').default('UTC'),
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string() });
const refreshSchema = z.object({ refreshToken: z.string().min(1) });

async function issueTokens(userId: string, familyId: string = crypto.randomUUID()) {
  const { raw, hash } = generateRefreshToken();
  await prisma.refreshToken.create({
    data: {
      userId,
      familyId,
      tokenHash: hash,
      expiresAt: new Date(Date.now() + config.REFRESH_TOKEN_TTL_DAYS * 86_400_000),
    },
  });
  return { accessToken: signAccessToken(userId), refreshToken: raw };
}

const publicUser = (u: { id: string; email: string; name: string; timezone: string }) => ({
  id: u.id,
  email: u.email,
  name: u.name,
  timezone: u.timezone,
});

authRouter.post(
  '/register',
  ah(async (req, res) => {
    const body = registerSchema.parse(req.body);
    const exists = await prisma.user.findUnique({ where: { email: body.email } });
    if (exists) throw new HttpError(409, 'Email already registered');
    const user = await prisma.user.create({
      data: {
        email: body.email,
        name: body.name,
        timezone: body.timezone,
        passwordHash: await bcrypt.hash(body.password, 12),
      },
    });
    res.status(201).json({ user: publicUser(user), ...(await issueTokens(user.id)) });
  }),
);

authRouter.post(
  '/login',
  ah(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    const ok = user && (await bcrypt.compare(body.password, user.passwordHash));
    if (!user || !ok) throw new HttpError(401, 'Invalid email or password');
    res.json({ user: publicUser(user), ...(await issueTokens(user.id)) });
  }),
);

/** Rotation: each refresh token is single-use. Re-presenting a used token revokes the whole family. */
authRouter.post(
  '/refresh',
  ah(async (req, res) => {
    const { refreshToken } = refreshSchema.parse(req.body);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) } });
    if (!stored) throw new HttpError(401, 'Invalid refresh token');

    if (stored.revokedAt) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new HttpError(401, 'Refresh token reuse detected; please log in again');
    }
    if (stored.expiresAt < new Date()) throw new HttpError(401, 'Refresh token expired');

    // Atomic claim: only one concurrent request can revoke this token.
    const claimed = await prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count === 0) throw new HttpError(401, 'Invalid refresh token');

    res.json(await issueTokens(stored.userId, stored.familyId));
  }),
);

authRouter.post(
  '/logout',
  ah(async (req, res) => {
    const { refreshToken } = refreshSchema.parse(req.body);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) } });
    if (stored) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    res.status(204).end();
  }),
);
