import { Router } from 'express';
import { buildDashboard } from '../domain/dashboard';
import { countFailedSuites, fetchAllTickets, getSlaSettings, listUsers } from '../domain/store';
import { asyncRoute } from '../http';
import { requireAdmin, requireUser } from '../middleware/auth';

export const dashboardRouter = Router();

dashboardRouter.use(requireUser, requireAdmin);

dashboardRouter.get(
  '/',
  asyncRoute(async (_req, res) => {
    const [tickets, users, sla, failedSuites] = await Promise.all([fetchAllTickets(), listUsers(), getSlaSettings(), countFailedSuites()]);
    res.json(buildDashboard(tickets, users, sla, Date.now(), failedSuites));
  }),
);
