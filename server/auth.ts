import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getDb, type DbClient } from './db.ts';

export const ADMIN_SESSION_COOKIE = 'pk_admin_session';
export const ADMIN_SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : FALLBACK_SECRET;
}

export interface AuthTokenPayload {
  tokenType?: 'admin';
  jti?: string;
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

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https';
}

export function setAdminSessionCookie(req: Request, res: Response, token: string): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${ADMIN_SESSION_TTL_SECONDS}`,
    'HttpOnly',
  ];
  if (secure) {
    // SameSite=None + Secure + Partitioned works in both first-party HTTPS (pkphotographybd.com)
    // and embedded HTTPS preview iframes, paired with strict Origin/CSRF checks on mutations.
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function clearAdminSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${ADMIN_SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

export function signAuthToken(payload: AuthTokenPayload): string {
  const jti = payload.jti || crypto.randomBytes(16).toString('hex');
  return jwt.sign({ ...payload, jti, tokenType: 'admin' }, getJwtSecret(), {
    expiresIn: ADMIN_SESSION_TTL_SECONDS,
  });
}

export async function createPersistedAdminSession(
  db: DbClient,
  payload: Omit<AuthTokenPayload, 'jti' | 'tokenType'>
): Promise<{ token: string; jti: string }> {
  const jti = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000)
    .toISOString()
    .slice(0, 19)
    .replace('T', ' ');

  await db.execute(
    'INSERT INTO admin_sessions (token_jti, user_id, expires_at) VALUES (?, ?, ?)',
    [jti, payload.userId, expiresAt]
  );

  // Best-effort cleanup of old expired sessions
  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  void db
    .execute('DELETE FROM admin_sessions WHERE expires_at < ?', [nowStr])
    .catch(() => {
      /* non-fatal */
    });

  const token = signAuthToken({ ...payload, jti });
  return { token, jti };
}

export async function revokeAdminSession(db: DbClient, jti: string | undefined): Promise<void> {
  if (!jti) return;
  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  try {
    await db.execute('UPDATE admin_sessions SET revoked_at = ? WHERE token_jti = ?', [nowStr, jti]);
  } catch (err) {
    console.error('[Auth] Failed to revoke admin session:', err);
  }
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

export function extractAdminTokenFromRequest(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const bearer = header.slice('Bearer '.length).trim();
    if (bearer) return bearer;
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[ADMIN_SESSION_COOKIE];
  return cookieToken && cookieToken.trim() ? cookieToken.trim() : null;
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

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractAdminTokenFromRequest(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid token.' });
    return;
  }

  try {
    const db = await getDb();

    // Check server-side revocation for persisted sessions
    if (payload.jti) {
      const sessionRow = await db.queryOne<{ revoked_at: string | null; expires_at: string }>(
        'SELECT revoked_at, expires_at FROM admin_sessions WHERE token_jti = ? LIMIT 1',
        [payload.jti]
      );
      if (!sessionRow || sessionRow.revoked_at) {
        res.status(401).json({ error: 'Session has been signed out or expired.' });
        return;
      }
    }

    // Verify account still exists, is active, and reflect live role
    const userRow = await db.queryOne<{
      id: number;
      name: string;
      email: string;
      role: string;
      is_active: number;
    }>('SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1', [payload.userId]);

    if (!userRow || (userRow.is_active !== undefined && !Boolean(userRow.is_active))) {
      res.status(401).json({ error: 'Account is inactive or unavailable.' });
      return;
    }

    req.user = {
      ...payload,
      name: String(userRow.name),
      email: String(userRow.email),
      role: String(userRow.role),
    };
    next();
  } catch (err) {
    console.error('[Auth] Session validation failed:', err);
    res.status(500).json({ error: 'Authentication check failed.' });
  }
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
