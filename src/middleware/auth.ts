import { NextFunction, Request, RequestHandler, Response } from 'express';
import { HttpError } from '../lib/errors';
import { verifyAccessToken } from '../lib/tokens';

export interface AuthedRequest extends Request {
  userId: string;
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(new HttpError(401, 'Missing access token'));
  try {
    (req as AuthedRequest).userId = verifyAccessToken(header.slice(7));
    next();
  } catch {
    next(new HttpError(401, 'Invalid or expired access token'));
  }
};

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
export const ah =
  (fn: AsyncHandler): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

export const uid = (req: Request) => (req as AuthedRequest).userId;
