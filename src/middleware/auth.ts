import type { NextFunction, Request, Response } from 'express';
import { verifyAccessToken } from '../lib/tokens';

function readUserId(req: Request): string | null {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return token ? verifyAccessToken(token) : null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const userId = readUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  res.locals.userId = userId;
  next();
}

// Signed-in people get res.locals.userId; everyone else just continues
export function optionalAuth(req: Request, res: Response, next: NextFunction) {
  const userId = readUserId(req);
  if (userId) res.locals.userId = userId;
  next();
}