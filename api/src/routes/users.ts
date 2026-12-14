import { Router } from 'express';
import { listUsers } from '../domain/store';
import { asyncRoute, HttpError } from '../http';
import { requireUser } from '../middleware/auth';
import { ROLES, type Role } from '../types';

export const usersRouter = Router();

usersRouter.use(requireUser);

usersRouter.get(
  '/',
  asyncRoute(async (req, res) => {
    if (req.user?.role === 'customer') throw new HttpError(403, 'You do not have access to the directory.');
    const requested = typeof req.query.role === 'string' ? req.query.role : '';
    const role = (ROLES as readonly string[]).includes(requested) ? (requested as Role) : undefined;
    res.json({ users: await listUsers(role) });
  }),
);
