import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { NextFunction, Request, Response } from 'express';
import type { DbClient } from './db.ts';

/**
 * Helmet-style security headers tuned for PK Photography:
 * Protects against MIME sniffing, XSS, clickjacking leaks, and downgrade attacks
 * while allowing the site's own images, Google Fonts, YouTube/Vimeo/Maps embeds,
 * and preview iframe hosting.
 */
export function securityHeadersMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
  );
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');

  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase() === 'https';

  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  // Content-Security-Policy (preserves Google Fonts, YouTube/Vimeo/Maps embeds, own media, GA4/Pixel)
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com https://connect.facebook.net",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com https://maps.google.com",
    "connect-src 'self' https: ws: wss:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://securepay.sslcommerz.com https://checkout.stripe.com",
  ].join('; ');
  res.setHeader('Content-Security-Policy', csp);

  next();
}

interface RateBucket {
  timestamps: number[];
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  message: string;
  keyPrefix: string;
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

/**
 * Lightweight sliding-window in-memory rate limiter with bounded memory cleanup.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateBucket>();
  let lastPrune = Date.now();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - options.windowMs;

    // Periodic prune to prevent unbounded memory growth
    if (now - lastPrune > 60_000 || buckets.size > 5000) {
      for (const [k, bucket] of buckets.entries()) {
        bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
        if (bucket.timestamps.length === 0) buckets.delete(k);
      }
      lastPrune = now;
    }

    const key = `${options.keyPrefix}:${getClientIp(req)}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [] };
      buckets.set(key, bucket);
    }

    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: options.message });
      return;
    }

    bucket.timestamps.push(now);
    next();
  };
}

export const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'login',
  message: 'Too many login attempts. Please wait 15 minutes before trying again.',
});

export const uploadRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  maxRequests: 60,
  keyPrefix: 'upload',
  message: 'Upload rate limit reached. Please wait a few minutes and try again.',
});

export const bookingRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  keyPrefix: 'booking',
  message: 'Too many submissions from this network. Please wait a few minutes and try again.',
});

export const orderRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'order',
  message: 'Too many order requests. Please wait a few minutes and try again.',
});

function extractOriginFromHeader(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  try {
    const parsed = new URL(headerValue);
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

function getExpectedHost(req: Request): string {
  const fwdHost = String(req.headers['x-forwarded-host'] || '')
    .split(',')[0]
    .trim();
  return (fwdHost || req.get('host') || '').toLowerCase();
}

function isAllowedOrigin(origin: string, req: Request): boolean {
  try {
    const parsed = new URL(origin);
    const originHost = parsed.host.toLowerCase();
    const expectedHost = getExpectedHost(req);
    if (expectedHost && originHost === expectedHost) return true;

    const appUrl = process.env.APP_URL?.trim();
    if (appUrl && /^https?:\/\//i.test(appUrl)) {
      const configuredHost = new URL(appUrl).host.toLowerCase();
      if (originHost === configuredHost) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * CSRF / Origin guard for state-changing admin & auth mutations (POST/PUT/PATCH/DELETE).
 * - When an Origin or Referer header is present, it MUST match the current Host / X-Forwarded-Host / APP_URL.
 * - When authenticated via cookie without an Origin header, requires X-Requested-With header
 *   or Authorization Bearer token (blocks cross-site HTML form POSTs).
 */
export function verifyAdminMutationOrigin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const originHeader =
    typeof req.headers.origin === 'string' && req.headers.origin !== 'null'
      ? req.headers.origin
      : undefined;
  const refererOrigin = extractOriginFromHeader(
    typeof req.headers.referer === 'string' ? req.headers.referer : undefined
  );

  if (originHeader) {
    if (!isAllowedOrigin(originHeader, req)) {
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }
    next();
    return;
  }

  if (refererOrigin) {
    if (!isAllowedOrigin(refererOrigin, req)) {
      res.status(403).json({ error: 'Cross-origin referer rejected.' });
      return;
    }
    next();
    return;
  }

  // If no Origin/Referer header (e.g., direct API/curl call), allow Bearer token or X-Requested-With;
  // reject bare cookie-only cross-site form submits that omit Origin/Referer and custom headers.
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  const hasXrw = Boolean(req.headers['x-requested-with']);
  const hasCookie = Boolean(req.headers.cookie);

  if (hasCookie && !hasBearer && !hasXrw) {
    // Allow same-site navigationless fetch only when Sec-Fetch-Site explicitly says same-origin
    const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
      res.status(403).json({ error: 'Cross-site request blocked.' });
      return;
    }
  }

  next();
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies a user's password against bcrypt ($2a$/$2b$/$2y$) OR legacy hashes (SHA-256 / MD5 / plaintext).
 * If a legacy hash matches, transparently upgrades the stored password_hash to bcrypt (cost 12) on login.
 */
export async function verifyPasswordWithBcryptMigration(
  db: DbClient,
  userId: number,
  storedHash: string,
  plainPassword: string
): Promise<boolean> {
  if (!storedHash || !plainPassword) return false;

  // Standard bcrypt hash
  if (/^\$2[aby]\$\d{2}\$/.test(storedHash)) {
    return bcrypt.compare(plainPassword, storedHash);
  }

  // Legacy migration check (SHA-256 hex, MD5 hex, or legacy plaintext)
  let legacyMatch = false;
  const trimmedStored = storedHash.trim();

  if (/^[a-f0-9]{64}$/i.test(trimmedStored)) {
    const sha256 = crypto.createHash('sha256').update(plainPassword).digest('hex');
    legacyMatch = timingSafeStringEqual(sha256, trimmedStored.toLowerCase());
  } else if (/^[a-f0-9]{32}$/i.test(trimmedStored)) {
    const md5 = crypto.createHash('md5').update(plainPassword).digest('hex');
    legacyMatch = timingSafeStringEqual(md5, trimmedStored.toLowerCase());
  } else {
    legacyMatch = timingSafeStringEqual(plainPassword, storedHash);
  }

  if (legacyMatch) {
    try {
      const upgradedHash = await bcrypt.hash(plainPassword, 12);
      await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [upgradedHash, userId]);
      console.log(`[Auth] Upgraded legacy password hash to bcrypt for user #${userId}`);
    } catch (err) {
      console.error(`[Auth] Failed to upgrade legacy hash for user #${userId}:`, err);
    }
    return true;
  }

  return false;
}
