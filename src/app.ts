import cors from 'cors';
import express from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { config } from './config';
import { errorHandler } from './middleware/error';
import { openapi } from './openapi';
import { analyticsRouter } from './routes/analytics';
import { authRouter } from './routes/auth';
import { calendarRouter } from './routes/calendar';
import { categoriesRouter } from './routes/categories';
import { dashboardRouter } from './routes/dashboard';
import { gamificationRouter } from './routes/gamification';
import { habitsRouter } from './routes/habits';
import { settingsRouter } from './routes/settings';
import { usersRouter } from './routes/users';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY);

  // Swagger UI needs inline scripts, so it is mounted before helmet's strict CSP.
  app.get('/api/openapi.json', (_req, res) => res.json(openapi));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));

  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGIN.split(',') }));
  app.use(express.json({ limit: '100kb' }));
  app.use(rateLimit({ windowMs: 15 * 60_000, limit: config.RATE_LIMIT_MAX, standardHeaders: true, legacyHeaders: false }));

  app.get('/health', (_req, res) => res.json({ data: { ok: true } }));

  const v1 = express.Router();
  v1.use('/auth', rateLimit({ windowMs: 15 * 60_000, limit: config.AUTH_RATE_LIMIT_MAX, standardHeaders: true, legacyHeaders: false }), authRouter);
  v1.use('/users', usersRouter);
  v1.use('/categories', categoriesRouter);
  v1.use('/habits', habitsRouter);
  v1.use('/calendar', calendarRouter);
  v1.use('/dashboard', dashboardRouter);
  v1.use('/analytics', analyticsRouter);
  v1.use('/gamification', gamificationRouter);
  v1.use('/settings', settingsRouter);
  app.use('/api/v1', v1);

  app.use((_req, res) => res.status(404).json({ error: { message: 'Not found' } }));
  app.use(errorHandler);
  return app;
}
