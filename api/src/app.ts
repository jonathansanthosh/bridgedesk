import cors from 'cors';
import express from 'express';
import { config } from './config';
import { ensureReady } from './db';
import { HttpError } from './http';
import { authRouter } from './routes/auth';
import { dashboardRouter } from './routes/dashboard';
import { settingsRouter } from './routes/settings';
import { ticketsRouter } from './routes/tickets';
import { usersRouter } from './routes/users';

const app = express();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || config.webOrigins.includes(origin)) callback(null, true);
      else callback(null, false);
    },
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  }),
);
app.use(express.json({ limit: '1mb' }));

app.use((req, _res, next) => {
  const queryIndex = req.url.indexOf('?');
  const pathOnly = queryIndex === -1 ? req.url : req.url.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : req.url.slice(queryIndex);
  if (pathOnly === '/api' || pathOnly.startsWith('/api/')) {
    next();
    return;
  }
  if (pathOnly === '/' || /^\/(auth|tickets|users|settings|dashboard|health)(\/|$)/.test(pathOnly)) {
    req.url = `/api${pathOnly === '/' ? '' : pathOnly}${query}`;
  }
  next();
});

app.use((_req, _res, next) => {
  ensureReady().then(() => next()).catch(next);
});

app.get('/', (_req, res) => {
  res.json({ service: 'bridgedesk-api', health: '/api/health' });
});

app.get('/api/health', async (_req, res, next) => {
  try {
    const { db } = await import('./db');
    const { error } = await db.from('sla_settings').select('id').limit(1);
    if (error) {
      res.status(500).json({ ok: false, db: false });
      return;
    }
    res.json({ ok: true, db: true });
  } catch (error) {
    next(error);
  }
});

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/tickets', ticketsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/dashboard', dashboardRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'Something went wrong.' });
});

export default app;
