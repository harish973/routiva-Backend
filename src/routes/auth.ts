import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '../db';
import { config } from '../config';
import { HttpError } from '../lib/errors';
import { isValidTimezone } from '../lib/dates';
import { mailer } from '../lib/mailer';
import { dummyVerify, hashPassword, verifyPassword } from '../lib/password';
import { created, ok } from '../lib/respond';
import { generateRefreshToken, hashToken, signAccessToken } from '../lib/tokens';
import { ah, requireAuth, uid } from '../middleware/auth';

export const authRouter = Router();

const password = z.string().min(8).max(128);
const email = z.string().trim().toLowerCase().email();
const registerSchema = z.object({
  email,
  password,
  name: z.string().trim().min(1).max(80),
  timezone: z.string().refine(isValidTimezone, 'Invalid IANA timezone').default('UTC'),
});
const loginSchema = z.object({ email, password: z.string().min(1) });
const refreshSchema = z.object({ refreshToken: z.string().min(1) });
const forgotSchema = z.object({ email });
const resetSchema = z.object({ token: z.string().min(1), password });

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
    const passwordHash = await hashPassword(body.password);
    const user = await prisma.user.create({
      data: {
        email: body.email,
        name: body.name,
        timezone: body.timezone,
        passwordHash,
        settings: { create: {} },
      },
    }); // duplicate email -> unique violation -> 409
    created(res, { user: publicUser(user), ...(await issueTokens(user.id)) });
  }),
);

authRouter.post(
  '/login',
  ah(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    if (!user) {
      await dummyVerify(body.password);
      throw new HttpError(401, 'Invalid email or password');
    }
    if (!(await verifyPassword(user.passwordHash, body.password))) {
      throw new HttpError(401, 'Invalid email or password');
    }
    ok(res, { user: publicUser(user), ...(await issueTokens(user.id)) });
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

    // Atomic claim: only one concurrent request can revoke (and therefore use) this token.
    const claimed = await prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (claimed.count === 0) throw new HttpError(401, 'Invalid refresh token');

    ok(res, await issueTokens(stored.userId, stored.familyId));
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

/** Always answers the same way so the endpoint can't be used to discover which emails are registered. */
authRouter.post(
  '/forgot-password',
  ah(async (req, res) => {
    const { email: address } = forgotSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: address } });
    if (user) {
      const raw = crypto.randomBytes(32).toString('base64url');
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(raw),
          expiresAt: new Date(Date.now() + config.RESET_TOKEN_TTL_MINUTES * 60_000),
        },
      });
      await mailer.sendPasswordReset(user.email, `${config.APP_URL}/reset-password?token=${raw}`);
    }
    ok(res, { message: 'If that email is registered, a reset link has been sent.' });
  }),
);

authRouter.post(
  '/reset-password',
  ah(async (req, res) => {
    const body = resetSchema.parse(req.body);
    const stored = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(body.token) } });
    if (!stored || stored.usedAt || stored.expiresAt < new Date()) {
      throw new HttpError(400, 'Invalid or expired reset token');
    }
    const passwordHash = await hashPassword(body.password);
    await prisma.$transaction(async (tx) => {
      // Claim the token atomically so it can only ever be used once.
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: stored.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count === 0) throw new HttpError(400, 'Invalid or expired reset token');
      await tx.user.update({ where: { id: stored.userId }, data: { passwordHash } });
      // A password reset signs the user out everywhere.
      await tx.refreshToken.updateMany({ where: { userId: stored.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    });
    ok(res, { message: 'Password updated. Please log in again.' });
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  ah(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: uid(req) } });
    ok(res, publicUser(user));
  }),
);
