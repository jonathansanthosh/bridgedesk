import { Router } from 'express';
import { z } from 'zod';
import { toSlaDto } from '../domain/serialize';
import { getSlaSettings, loadUserMap, saveSlaSettings } from '../domain/store';
import { asyncRoute, parseBody } from '../http';
import { requireAdmin, requireUser } from '../middleware/auth';

const days = z.number().int().min(1, 'Use a whole number of at least 1 day.').max(3650);
const suites = z.number().int().min(1, 'Use a whole number of at least 1.').max(99, 'Use 99 or fewer failed suites.');

const slaSchema = z.object({
  maxTotalResolutionDays: days,
  maxTestingDays: days,
  maxInProgressDays: days,
  maxBlockedDays: days,
  deployedAcceptanceWindowDays: days,
  maxFailedTestSuites: suites,
  resolutionAtRiskDays: days,
});

export const settingsRouter = Router();

settingsRouter.use(requireUser, requireAdmin);

settingsRouter.get(
  '/sla',
  asyncRoute(async (_req, res) => {
    const sla = await getSlaSettings();
    const users = await loadUserMap();
    res.json({ sla: toSlaDto(sla, sla.updated_by ? users.get(sla.updated_by) ?? null : null) });
  }),
);

settingsRouter.put(
  '/sla',
  asyncRoute(async (req, res) => {
    const body = parseBody(slaSchema, req.body);
    const sla = await saveSlaSettings(body, req.user!.id);
    const users = await loadUserMap();
    res.json({ sla: toSlaDto(sla, sla.updated_by ? users.get(sla.updated_by) ?? null : null) });
  }),
);
