import { Response } from 'express';

/** Every success response is `{ data, meta? }`; every error is `{ error: { message, details? } }`. */
export function ok(res: Response, data: unknown, meta?: Record<string, unknown>, status = 200) {
  return res.status(status).json(meta ? { data, meta } : { data });
}
export const created = (res: Response, data: unknown) => ok(res, data, undefined, 201);
