import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import compression from 'compression';
import express from 'express';
import {
  clearAdminSessionCookie,
  createPersistedAdminSession,
  extractAdminTokenFromRequest,
  requireAuth,
  revokeAdminSession,
  setAdminSessionCookie,
  verifyAuthToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import { getDb, type DbClient } from './server/db.ts';
import {
  attachMediaBlobDb,
  backfillLocalUploadsToMediaBlobs,
  ensureUploadDirs,
  inferMimeTypeFromKey,
  loadMediaBlob,
  normalizeUploadFileKey,
  SAFE_SERVABLE_UPLOAD_MIMES,
  UPLOADS_ROOT,
} from './server/mediaProcessor.ts';
import {
  bookingRateLimiter,
  loginRateLimiter,
  securityHeadersMiddleware,
  verifyAdminMutationOrigin,
  verifyPasswordWithBcryptMigration,
} from './server/security.ts';
import { registerBookingRoutes } from './server/bookingRoutes.ts';
import { registerCmsRoutes } from './server/cmsRoutes.ts';
import { createStudioNotification } from './server/notifications.ts';
import { registerPortfolioRoutes } from './server/portfolioRoutes.ts';
import { registerProofingRoutes } from './server/proofingRoutes.ts';
import { registerReviewRoutes } from './server/reviewRoutes.ts';
import { createRedirectMiddleware, registerSeoAndAdminRoutes } from './server/seoAdminRoutes.ts';
import { injectSeoIntoHtml, resolvePageSeoForRequest } from './server/seoRenderer.ts';
import { registerStoreRoutes } from './server/storeRoutes.ts';
import { registerTeamRoutes } from './server/teamRoutes.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isSafeHttpUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function safeParseJsonArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function parseByteRange(
  rangeHeader: string | undefined,
  totalSize: number
): { start: number; end: number } | null {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) return null;
  const spec = rangeHeader.slice('bytes='.length).split(',')[0].trim();
  const [rawStart, rawEnd] = spec.split('-');
  let start = rawStart ? Number(rawStart) : NaN;
  let end = rawEnd ? Number(rawEnd) : NaN;

  if (Number.isNaN(start) && !Number.isNaN(end)) {
    // suffix range: bytes=-N
    start = Math.max(0, totalSize - end);
    end = totalSize - 1;
  } else {
    if (Number.isNaN(start)) return null;
    if (Number.isNaN(end) || end >= totalSize) end = totalSize - 1;
  }

  if (start < 0 || end < start || start >= totalSize) return null;
  return { start, end };
}

const KNOWN_STATIC_FRONTEND_PATHS = new Set<string>([
  '/',
  '/about',
  '/packages',
  '/packages/wedding',
  '/packages/outdoor',
  '/portfolio',
  '/stories',
  '/store',
  '/checkout',
  '/journal',
  '/why-us',
  '/career',
  '/book',
  '/gallery',
  '/order-success',
  '/admin',
  '/admin/login',
  '/admin/portfolio',
  '/admin/stories',
  '/admin/hero',
  '/admin/watermark',
  '/admin/proofing',
  '/admin/galleries',
  '/admin/bookings',
  '/admin/packages',
  '/admin/invoices',
  '/admin/store',
  '/admin/blog',
  '/admin/seo',
  '/admin/content',
  '/admin/faqs',
  '/admin/settings',
  '/admin/users',
  '/admin/team',
  '/admin/careers',
  '/admin/reviews',
]);

function safeDecodeSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

async function isKnownFrontendRoute(rawPathname: string, db: DbClient): Promise<boolean> {
  const normalized = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : '/';
  if (KNOWN_STATIC_FRONTEND_PATHS.has(normalized)) return true;

  // Admin dynamic routes
  if (/^\/admin\/proofing\/\d+$/.test(normalized)) return true;
  if (/^\/admin\/bookings\/\d+\/contract$/.test(normalized)) return true;

  // Story / Album detail pages (/story/:slug, /story/:slug/:subSlug, /stories/:slug, /portfolio/:slug)
  const storySubMatch = normalized.match(/^\/story\/([^/]+)(?:\/([^/]+))?$/);
  if (storySubMatch) {
    const slug = safeDecodeSegment(storySubMatch[1]);
    const subSlug = storySubMatch[2] ? safeDecodeSegment(storySubMatch[2]) : null;
    if (!slug) return false;
    if (subSlug) {
      const parent = await db.queryOne<{ id: number }>(
        'SELECT id FROM albums WHERE slug = ? LIMIT 1',
        [slug]
      );
      if (!parent) return false;
      const child = await db.queryOne<{ id: number }>(
        'SELECT id FROM albums WHERE slug = ? AND parent_album_id = ? LIMIT 1',
        [subSlug, Number(parent.id)]
      );
      return Boolean(child);
    }
    const [album, story] = await Promise.all([
      db.queryOne<{ id: number }>('SELECT id FROM albums WHERE slug = ? LIMIT 1', [slug]),
      db.queryOne<{ id: number }>('SELECT id FROM stories WHERE slug = ? LIMIT 1', [slug]),
    ]);
    return Boolean(album || story);
  }

  const storyMatch = normalized.match(/^\/(?:stories|portfolio)\/([^/]+)$/);
  if (storyMatch) {
    const slug = safeDecodeSegment(storyMatch[1]);
    if (!slug) return false;
    const [album, story] = await Promise.all([
      db.queryOne<{ id: number }>('SELECT id FROM albums WHERE slug = ? LIMIT 1', [slug]),
      db.queryOne<{ id: number }>('SELECT id FROM stories WHERE slug = ? LIMIT 1', [slug]),
    ]);
    return Boolean(album || story);
  }

  const journalMatch = normalized.match(/^\/journal\/([^/]+)$/);
  if (journalMatch) {
    const slug = safeDecodeSegment(journalMatch[1]);
    if (!slug) return false;
    const post = await db.queryOne<{ id: number }>(
      'SELECT id FROM blog_posts WHERE slug = ? AND is_published = 1 LIMIT 1',
      [slug]
    );
    return Boolean(post);
  }

  const clientGalleryMatch = normalized.match(/^\/(?:client|gallery)\/([^/]+)$/);
  if (clientGalleryMatch) {
    const slug = safeDecodeSegment(clientGalleryMatch[1]);
    if (!slug) return false;
    const gallery = await db.queryOne<{ id: number }>(
      'SELECT id FROM private_galleries WHERE slug = ? LIMIT 1',
      [slug]
    );
    return Boolean(gallery);
  }

  const orderMatch = normalized.match(/^\/order\/([^/]+)$/);
  if (orderMatch) {
    const code = safeDecodeSegment(orderMatch[1]);
    if (!code) return false;
    const order = await db.queryOne<{ id: number }>(
      'SELECT id FROM orders WHERE order_code = ? LIMIT 1',
      [code]
    );
    return Boolean(order);
  }

  return false;
}

async function startServer() {
  const db = await getDb();
  const app = express();

  ensureUploadDirs();
  attachMediaBlobDb(db);
  void backfillLocalUploadsToMediaBlobs().catch((err) => {
    console.error('[PK Photography] Background media_blobs backfill failed:', err);
  });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Canonical apex redirect: www.pkphotographybd.com -> https://pkphotographybd.com (GET/HEAD only)
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const rawForwarded = req.headers['x-forwarded-host'];
    const rawHost = Array.isArray(rawForwarded)
      ? rawForwarded[0]
      : typeof rawForwarded === 'string' && rawForwarded.trim()
      ? rawForwarded
      : req.headers.host || '';
    const firstHost = String(rawHost).split(',')[0].trim().toLowerCase();
    const hostname = firstHost.startsWith('[')
      ? firstHost
      : firstHost.replace(/:\d+$/, '');

    if (hostname === 'www.pkphotographybd.com') {
      const original = typeof req.originalUrl === 'string' ? req.originalUrl : '/';
      // Collapse leading slashes/backslashes so protocol-relative paths can never escape the apex host
      const sanitizedPath = '/' + original.replace(/^[/\\]+/, '');
      res.redirect(301, `https://pkphotographybd.com${sanitizedPath}`);
      return;
    }
    next();
  });

  app.use(securityHeadersMiddleware);
  app.use(
    compression({
      threshold: 512,
      filter: (req, res) => {
        if (req.path.startsWith('/uploads/')) return false;
        return compression.filter(req, res);
      },
    })
  );
  app.use(express.json({ limit: '2mb' }));

  // Serve processed WebP uploads, watermarks, and validated video/audio resiliently:
  // 1) Serve from local disk if present; 2) Fallback to DB media_blobs & warm-restore to disk.
  // Never serves executable or HTML content types; strictly enforces nosniff & path confinement.
  app.use('/uploads', async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }

    let decodedPath = req.path;
    try {
      decodedPath = decodeURIComponent(req.path);
    } catch {
      res.status(400).end();
      return;
    }

    const fileKey = normalizeUploadFileKey(decodedPath);
    if (!fileKey) {
      res.status(404).end();
      return;
    }

    const diskPath = path.resolve(UPLOADS_ROOT, fileKey);
    if (!diskPath.startsWith(UPLOADS_ROOT + path.sep)) {
      res.status(404).end();
      return;
    }

    const inferredMime = inferMimeTypeFromKey(fileKey, '');
    if (!inferredMime || !SAFE_SERVABLE_UPLOAD_MIMES.has(inferredMime)) {
      // Strictly block serving HTML, SVG, JS, or unknown executable types from /uploads
      res.status(404).end();
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Accept-Ranges', 'bytes');

    try {
      if (fs.existsSync(diskPath) && fs.statSync(diskPath).isFile()) {
        const stat = fs.statSync(diskPath);
        res.setHeader('Content-Type', inferredMime);
        if (req.method === 'HEAD') {
          res.setHeader('Content-Length', String(stat.size));
          res.status(200).end();
          return;
        }
        const range = parseByteRange(req.headers.range, stat.size);
        if (range) {
          const chunkSize = range.end - range.start + 1;
          res.status(206);
          res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${stat.size}`);
          res.setHeader('Content-Length', String(chunkSize));
          fs.createReadStream(diskPath, { start: range.start, end: range.end }).pipe(res);
          return;
        }
        res.sendFile(diskPath);
        return;
      }

      const blob = await loadMediaBlob(fileKey);
      if (!blob) {
        res.status(404).end();
        return;
      }

      const safeMime = SAFE_SERVABLE_UPLOAD_MIMES.has(blob.mimeType)
        ? blob.mimeType
        : inferredMime;
      if (!SAFE_SERVABLE_UPLOAD_MIMES.has(safeMime)) {
        res.status(404).end();
        return;
      }

      // Warm-write restored file back to local disk so subsequent hits serve directly from disk
      try {
        fs.mkdirSync(path.dirname(diskPath), { recursive: true });
        fs.writeFileSync(diskPath, blob.data);
      } catch (writeErr) {
        console.warn(`[Uploads] Could not warm-write restored file (${fileKey}):`, writeErr);
      }

      res.setHeader('Content-Type', safeMime);
      if (req.method === 'HEAD') {
        res.setHeader('Content-Length', String(blob.data.length));
        res.status(200).end();
        return;
      }

      const range = parseByteRange(req.headers.range, blob.data.length);
      if (range) {
        const slice = blob.data.subarray(range.start, range.end + 1);
        res.status(206);
        res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${blob.data.length}`);
        res.setHeader('Content-Length', String(slice.length));
        res.send(slice);
        return;
      }

      res.setHeader('Content-Length', String(blob.data.length));
      res.status(200).send(blob.data);
    } catch (err) {
      console.error(`GET /uploads/${fileKey} error:`, err);
      res.status(500).end();
    }
  });

  // Permanent 301 redirect for removed /services route (keeps old bookmarks/SEO links clean)
  app.all(/^\/services(\/.*)?$/i, (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(301, '/');
  });

  // Phase 6: 301 / 302 Redirect Middleware (checks active redirects table)
  app.use(createRedirectMiddleware(db));

  // Phase 6: Centralized RBAC + Origin/CSRF Enforcement for all /api/admin/* endpoints
  const EDITOR_ALLOWED_ADMIN_PREFIXES = [
    '/api/admin/stats',
    '/api/admin/analytics',
    '/api/admin/notifications',
    '/api/admin/categories',
    '/api/admin/albums',
    '/api/admin/media',
    '/api/admin/hero-slides',
    '/api/admin/watermark-settings',
    '/api/admin/watermark-logo',
    '/api/admin/blog',
    '/api/admin/seo',
    '/api/admin/redirects',
    '/api/admin/team-members',
    '/api/admin/package-tabs',
    '/api/admin/content-blocks',
    '/api/admin/faqs',
    '/api/admin/reviews',
  ];

  app.use(
    '/api/admin',
    verifyAdminMutationOrigin,
    requireAuth,
    (req: AuthenticatedRequest, res, next) => {
      const role = String(req.user?.role || '');
      if (role === 'super_admin') {
        next();
        return;
      }
      if (role === 'editor') {
        const fullPath = `/api/admin${req.path}`;
        // Explicitly keep media backfill & media health super_admin-only
        if (
          fullPath === '/api/admin/media/backfill-blobs' ||
          fullPath === '/api/admin/media/health'
        ) {
          res.status(403).json({
            error: 'Forbidden: Only Super Admin accounts can access media storage recovery tools.',
          });
          return;
        }
        const allowed = EDITOR_ALLOWED_ADMIN_PREFIXES.some(
          (prefix) => fullPath === prefix || fullPath.startsWith(`${prefix}/`)
        );
        if (allowed) {
          next();
          return;
        }
      }
      res.status(403).json({
        error: 'Forbidden: Your account role does not have permission to access this module.',
      });
    }
  );

  // Register Phase 2–6 + Phase 3A Modular Routes
  registerPortfolioRoutes(app, db);
  registerProofingRoutes(app, db);
  registerBookingRoutes(app, db);
  registerStoreRoutes(app, db);
  registerSeoAndAdminRoutes(app, db);
  registerTeamRoutes(app, db);
  registerCmsRoutes(app, db);
  registerReviewRoutes(app, db);

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, dbMode: db.mode });
  });

  // Public Stories API
  app.get('/api/stories', async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM stories ORDER BY sort_order ASC, id ASC'
      );

      const stories = rows.map((row) => ({
        id: Number(row.id),
        slug: String(row.slug),
        title: String(row.title),
        coupleNames: String(row.couple_names),
        location: String(row.location),
        eventType: String(row.event_type),
        eventDate: String(row.event_date),
        coverImage: String(row.cover_image),
        excerpt: String(row.excerpt),
        storyBody: String(row.story_body),
        gallery: safeParseJsonArray(row.gallery_json),
        isFeatured: Boolean(row.is_featured),
      }));

      res.json({ stories });
    } catch (err) {
      console.error('GET /api/stories error:', err);
      res.status(500).json({ error: 'Failed to load stories.' });
    }
  });

  // Public Career Application Submission (rate limited)
  app.post('/api/careers', bookingRateLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const rawRoles = Array.isArray(body.roles) ? body.roles : [];
      const roles = rawRoles
        .map((item: unknown) => sanitizeString(item, 60))
        .filter(Boolean)
        .slice(0, 8);

      const applicantName = sanitizeString(body.applicantName, 160);
      const phone = sanitizeString(body.phone, 40);
      const email = sanitizeString(body.email, 190);
      const city = sanitizeString(body.city, 120) || 'Sreemangal / Sylhet';
      const experienceYears = sanitizeString(body.experienceYears, 60) || '1-2 Years';
      const portfolioUrl = sanitizeString(body.portfolioUrl, 300);
      const gearSummary = sanitizeString(body.gearSummary, 240);
      const coverNote = sanitizeString(body.coverNote, 2000);

      if (roles.length === 0) {
        res.status(400).json({ error: 'Please select at least one role.' });
        return;
      }
      if (!applicantName || applicantName.length < 2) {
        res.status(400).json({ error: 'Please enter your full name.' });
        return;
      }
      if (!phone || phone.length < 6) {
        res.status(400).json({ error: 'Please enter a valid contact number.' });
        return;
      }
      if (!email || !isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (portfolioUrl && !isSafeHttpUrl(portfolioUrl)) {
        res.status(400).json({ error: 'Portfolio link must start with https:// or http://' });
        return;
      }

      const result = await db.execute(
        `INSERT INTO careers
          (roles_json, applicant_name, phone, email, city, experience_years, portfolio_url, gear_summary, cover_note, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          JSON.stringify(roles),
          applicantName,
          phone,
          email,
          city,
          experienceYears,
          portfolioUrl,
          gearSummary,
          coverNote,
          'New',
        ]
      );

      await createStudioNotification(db, {
        eventType: 'new_career',
        title: `New Career Application: ${applicantName}`,
        message: `${applicantName} applied for ${roles.join(', ')} (${experienceYears}) from ${city}. Phone: ${phone}`,
      });

      res.status(201).json({
        id: result.insertId,
        message: 'Thank you for applying to PK Photography.',
      });
    } catch (err) {
      console.error('POST /api/careers error:', err);
      res.status(500).json({ error: 'Unable to submit career application right now.' });
    }
  });

  // Auth: Login (rate limited, generic errors, bcrypt migration on legacy hash, HttpOnly cookie session)
  app.post('/api/auth/login', loginRateLimiter, async (req, res) => {
    try {
      const email = sanitizeString(req.body?.email, 190).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const user = await db.queryOne<{
        id: number;
        name: string;
        email: string;
        password_hash: string;
        role: string;
        is_active: number;
      }>(
        'SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ? LIMIT 1',
        [email]
      );

      if (!user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const valid = await verifyPasswordWithBcryptMigration(
        db,
        Number(user.id),
        String(user.password_hash || ''),
        password
      );
      if (!valid) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (
        (user.is_active !== undefined && !Boolean(user.is_active)) ||
        user.role === 'client'
      ) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      await db.execute('UPDATE users SET last_login_at = ? WHERE id = ?', [nowStr, Number(user.id)]);

      const { token } = await createPersistedAdminSession(db, {
        userId: Number(user.id),
        email: user.email,
        name: user.name,
        role: user.role,
      });

      setAdminSessionCookie(req, res, token);

      res.json({
        token,
        user: {
          id: Number(user.id),
          name: user.name,
          email: user.email,
          role: user.role,
        },
      });
    } catch (err) {
      console.error('POST /api/auth/login error:', err);
      res.status(500).json({ error: 'Login failed.' });
    }
  });

  // Auth: Logout (revokes server-side session and clears HttpOnly cookie)
  app.post('/api/auth/logout', verifyAdminMutationOrigin, async (req, res) => {
    try {
      const token = extractAdminTokenFromRequest(req);
      if (token) {
        const payload = verifyAuthToken(token);
        if (payload?.jti) {
          await revokeAdminSession(db, payload.jti);
        }
      }
      clearAdminSessionCookie(req, res);
      res.json({ ok: true, message: 'Signed out successfully.' });
    } catch (err) {
      console.error('POST /api/auth/logout error:', err);
      clearAdminSessionCookie(req, res);
      res.json({ ok: true });
    }
  });

  // Auth: Current User (works via persistent HttpOnly cookie across page reloads)
  app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const user = await db.queryOne<{
        id: number;
        name: string;
        email: string;
        role: string;
      }>('SELECT id, name, email, role FROM users WHERE id = ? LIMIT 1', [userId]);

      if (!user) {
        res.status(401).json({ error: 'Account not found.' });
        return;
      }
      res.json({ user });
    } catch (err) {
      console.error('GET /api/auth/me error:', err);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  // Auth: Change Password
  app.post(
    '/api/auth/change-password',
    verifyAdminMutationOrigin,
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const userId = req.user?.userId;
        const currentPassword =
          typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
        const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

        if (!userId || !currentPassword || newPassword.length < 8) {
          res.status(400).json({ error: 'New password must be at least 8 characters.' });
          return;
        }

        const user = await db.queryOne<{ id: number; password_hash: string }>(
          'SELECT id, password_hash FROM users WHERE id = ? LIMIT 1',
          [userId]
        );
        if (!user) {
          res.status(404).json({ error: 'User not found.' });
          return;
        }

        const valid = await verifyPasswordWithBcryptMigration(
          db,
          Number(user.id),
          user.password_hash,
          currentPassword
        );
        if (!valid) {
          res.status(400).json({ error: 'Current password is incorrect.' });
          return;
        }

        const nextHash = await bcrypt.hash(newPassword, 12);
        await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [nextHash, userId]);
        res.json({ message: 'Password updated successfully.' });
      } catch (err) {
        console.error('POST /api/auth/change-password error:', err);
        res.status(500).json({ error: 'Could not update password.' });
      }
    }
  );

  // Admin: Dashboard Summary Stats
  app.get('/api/admin/stats', requireAuth, async (_req, res) => {
    try {
      const bookingsCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM bookings');
      const newBookingsCount = await db.queryOne<{ cnt: number }>(
        "SELECT COUNT(*) as cnt FROM bookings WHERE status IN ('new', 'Pending')"
      );
      const careersCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM careers');
      const packagesCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM packages');
      const albumsCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM albums');
      const mediaCount = await db.queryOne<{ cnt: number }>('SELECT COUNT(*) as cnt FROM media_items');

      res.json({
        dbMode: db.mode,
        stats: {
          bookings: Number(bookingsCount?.cnt || 0),
          newBookings: Number(newBookingsCount?.cnt || 0),
          careers: Number(careersCount?.cnt || 0),
          packages: Number(packagesCount?.cnt || 0),
          stories: Number(albumsCount?.cnt || 0),
          mediaItems: Number(mediaCount?.cnt || 0),
        },
      });
    } catch (err) {
      console.error('GET /api/admin/stats error:', err);
      res.status(500).json({ error: 'Failed to load dashboard stats.' });
    }
  });

  // Catch-all JSON 404 for unknown /api/* endpoints (never return SPA HTML for API requests)
  app.use('/api', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Frontend serving: Vite middleware in development, dist/ static in production
  // Applies server-side SEO/OG meta injection and real HTTP 404 status for unknown frontend routes.
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        if (!fs.existsSync(indexPath)) {
          res.status(404).send('index.html not found');
          return;
        }
        const known = await isKnownFrontendRoute(req.path, db);
        const seo = await resolvePageSeoForRequest(req.path, db, !known);
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const finalHtml = injectSeoIntoHtml(transformed, seo);
        res.setHeader(
          'Cache-Control',
          seo.noindex || !known ? 'no-store' : 'public, max-age=0, must-revalidate'
        );
        res.status(known ? 200 : 404).type('text/html; charset=utf-8').send(finalHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        index: false,
        maxAge: '7d',
      })
    );
    app.get('*', async (req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(404).send('Build not found. Run npm run build first.');
        return;
      }
      try {
        const known = await isKnownFrontendRoute(req.path, db);
        const seo = await resolvePageSeoForRequest(req.path, db, !known);
        const rawHtml = fs.readFileSync(indexFile, 'utf-8');
        const finalHtml = injectSeoIntoHtml(rawHtml, seo);
        res.setHeader(
          'Cache-Control',
          seo.noindex || !known ? 'no-store' : 'public, max-age=0, must-revalidate'
        );
        res.status(known ? 200 : 404).type('text/html; charset=utf-8').send(finalHtml);
      } catch (err) {
        console.error('Production HTML serve error:', err);
        res.sendFile(indexFile);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[PK Photography] Server running on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('[PK Photography] Fatal server startup error:', err);
  process.exit(1);
});
