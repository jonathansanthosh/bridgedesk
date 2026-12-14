import type { NextFunction, Request, Response } from 'express';
import { userFromToken } from '../domain/store';
import { HttpError } from '../http';

export function readBearer(req: Request): string {
  const header = req.header('authorization') || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

export async function requireUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = readBearer(req);
    if (!token) throw new HttpError(401, 'Sign in to continue.');
    const user = await userFromToken(token);
    if (!user) throw new HttpError(401, 'Your session expired. Sign in again.');
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== 'admin') {
    next(new HttpError(403, 'Only an admin can do that.'));
    return;
  }
  next();
}
