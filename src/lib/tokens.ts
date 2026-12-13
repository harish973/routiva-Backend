import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config';

export function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.JWT_ACCESS_SECRET, {
    expiresIn: config.ACCESS_TOKEN_TTL as jwt.SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): string {
  const payload = jwt.verify(token, config.JWT_ACCESS_SECRET);
  if (typeof payload === 'string' || !payload.sub) throw new Error('bad token');
  return payload.sub;
}

export function generateRefreshToken() {
  const raw = crypto.randomBytes(48).toString('base64url');
  return { raw, hash: hashToken(raw) };
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}
