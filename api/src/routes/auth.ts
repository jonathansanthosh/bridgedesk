import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { createSession, deleteSessionByToken, getAuthUser, insertUser, setPasswordHash } from '../domain/store';
import { asyncRoute, HttpError, parseBody } from '../http';
import { readBearer, requireUser } from '../middleware/auth';
import { ROLES } from '../types';

const DEMO_PASSWORD = 'Password123!';

const registerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter your name.').max(120),
  email: z.string().trim().email('Enter a valid email address.').max(180).transform((value) => value.toLowerCase()),
  password: z.string().min(8, 'Use at least 8 characters.').max(72),
  role: z.enum(ROLES, { errorMap: () => ({ message: 'Choose a role: customer, support / QA, developer, or admin.' }) }),
  companyName: z.string().trim().max(160).optional(),
  companyRole: z.string().trim().max(120).optional(),
}).superRefine((value, ctx) => {
  if (value.role !== 'customer') return;
  if (!value.companyName || value.companyName.length < 2) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter the company name.', path: ['companyName'] });
  }
  if (!value.companyRole || value.companyRole.length < 2) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter the role at the company.', path: ['companyRole'] });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').transform((value) => value.toLowerCase()),
  password: z.string().min(1, 'Enter your password.'),
});

export const authRouter = Router();

authRouter.post(
  '/register',
  asyncRoute(async (req, res) => {
    const body = parseBody(registerSchema, req.body);
    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await insertUser({
      fullName: body.fullName,
      email: body.email,
      passwordHash,
      role: body.role,
      companyName: body.role === 'customer' ? body.companyName : null,
      companyRole: body.role === 'customer' ? body.companyRole : null,
    });
    const token = await createSession(user.id);
    res.status(201).json({ token, user });
  }),
);

authRouter.post(
  '/login',
  asyncRoute(async (req, res) => {
    const body = parseBody(loginSchema, req.body);
    const account = await getAuthUser(body.email);
    if (!account || !account.is_active) throw new HttpError(401, 'Invalid email or password.');

    if (account.password_hash.startsWith('demo_hash_')) {
      if (body.password !== DEMO_PASSWORD) throw new HttpError(401, 'Invalid email or password.');
      await setPasswordHash(account.id, await bcrypt.hash(body.password, 10));
    } else {
      const matches = await bcrypt.compare(body.password, account.password_hash);
      if (!matches) throw new HttpError(401, 'Invalid email or password.');
    }

    const token = await createSession(account.id);
    res.json({
      token,
      user: { id: account.id, fullName: account.full_name, email: account.email, role: account.role },
    });
  }),
);

authRouter.post(
  '/logout',
  requireUser,
  asyncRoute(async (req, res) => {
    await deleteSessionByToken(readBearer(req));
    res.json({ ok: true });
  }),
);

authRouter.get(
  '/me',
  requireUser,
  asyncRoute(async (req, res) => {
    res.json({ user: req.user });
  }),
);
