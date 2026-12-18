import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : FALLBACK_SECRET;
}

export interface AuthTokenPayload {
  tokenType?: 'admin';
  userId: number;
  email: string;
  name: string;
  role: string;
}

export interface GalleryTokenPayload {
  tokenType: 'gallery';
  galleryId: number;
  accessSlug: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload;
}

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign({ ...payload, tokenType: 'admin' }, getJwtSecret(), { expiresIn: '12h' });
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (
      typeof decoded === 'object' &&
      decoded !== null &&
      'userId' in decoded &&
      (decoded as { tokenType?: string }).tokenType !== 'gallery'
    ) {
      return decoded as AuthTokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function signGalleryToken(payload: { galleryId: number; accessSlug: string }): string {
  return jwt.sign(
    {
      tokenType: 'gallery',
      galleryId: payload.galleryId,
      accessSlug: payload.accessSlug,
    },
    getJwtSecret(),
    { expiresIn: '6h' }
  );
}

export function verifyGalleryToken(token: string): GalleryTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (
      typeof decoded === 'object' &&
      decoded !== null &&
      (decoded as { tokenType?: string }).tokenType === 'gallery' &&
      typeof (decoded as { galleryId?: unknown }).galleryId === 'number' &&
      typeof (decoded as { accessSlug?: unknown }).accessSlug === 'string'
    ) {
      return decoded as GalleryTokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export type UserRole = 'super_admin' | 'editor' | 'client';

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid token.' });
    return;
  }

  req.user = payload;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const role = String(req.user.role || '') as UserRole;
    if (!allowedRoles.includes(role)) {
      res.status(403).json({
        error: 'Forbidden: Your account role does not have permission for this action.',
      });
      return;
    }
    next();
  };
}

