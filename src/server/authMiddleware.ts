import type { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

if (!getApps().length) {
  initializeApp({
    projectId: firebaseConfig.projectId,
  });
}

export const adminAuth = getAuth();

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'parvezawz@gmail.com';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export async function verifyBearerToken(token: string): Promise<DecodedIdToken | null> {
  if (!token || token.length < 20) return null;
  try {
    return await adminAuth.verifyIdToken(token);
  } catch {
    return null;
  }
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const decoded = await verifyBearerToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
    return;
  }
  req.user = decoded;
  next();
}

export function isSuperAdminToken(user?: DecodedIdToken): boolean {
  return Boolean(user?.email && user.email_verified && user.email === BOOTSTRAPPED_SUPER_ADMIN_EMAIL);
}
