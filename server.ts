import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import express from 'express';
import { requireAuth, signAuthToken, type AuthenticatedRequest } from './server/auth.ts';
import { getDb } from './server/db.ts';
import {
  attachMediaBlobDb,
  backfillLocalUploadsToMediaBlobs,
  ensureUploadDirs,
  inferMimeTypeFromKey,
  loadMediaBlob,
  normalizeUploadFileKey,
  UPLOADS_ROOT,
} from './server/mediaProcessor.ts';
import { registerBookingRoutes } from './server/bookingRoutes.ts';
import { createStudioNotification } from './server/notifications.ts';
import { registerPortfolioRoutes } from './server/portfolioRoutes.ts';
import { registerProofingRoutes } from './server/proofingRoutes.ts';
import { createRedirectMiddleware, registerSeoAndAdminRoutes } from './server/seoAdminRoutes.ts';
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

async function startServer() {
  const db = await getDb();
  const app = express();

  ensureUploadDirs();
  attachMediaBlobDb(db);
  void backfillLocalUploadsToMediaBlobs().catch((err) => {
    console.warn('[PK Photography] Background media_blobs backfill skipped:', err);
  });

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Serve processed WebP uploads and watermark assets resiliently:
  // 1) Serve from local disk if present; 2) Fallback to DB media_blobs & warm-restore to disk.
  const ALLOWED_UPLOAD_MIMES = new Set([
    'image/webp',
    'image/png',
    'image/jpeg',
    'image/avif',
    'image/gif',
    'image/x-icon',
    'image/vnd.microsoft.icon',
  ]);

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

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    try {
      if (fs.existsSync(diskPath) && fs.statSync(diskPath).isFile()) {
        const mimeType = inferMimeTypeFromKey(fileKey, 'application/octet-stream');
        res.setHeader('Content-Type', ALLOWED_UPLOAD_MIMES.has(mimeType) ? mimeType : 'application/octet-stream');
        if (req.method === 'HEAD') {
          res.status(200).end();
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

      // Warm-write restored file back to local disk so subsequent hits serve directly from filesystem
      try {
        fs.mkdirSync(path.dirname(diskPath), { recursive: true });
        fs.writeFileSync(diskPath, blob.data);
      } catch {
        // Ignore read-only filesystem or concurrent write races
      }

      const safeMime = ALLOWED_UPLOAD_MIMES.has(blob.mimeType)
        ? blob.mimeType
        : inferMimeTypeFromKey(fileKey, 'application/octet-stream');
      res.setHeader('Content-Type', ALLOWED_UPLOAD_MIMES.has(safeMime) ? safeMime : 'application/octet-stream');
      res.setHeader('Content-Length', String(blob.data.length));
      if (req.method === 'HEAD') {
        res.status(200).end();
        return;
      }
      res.status(200).send(blob.data);
    } catch (err) {
      console.error('GET /uploads error:', err);
      res.status(500).end();
    }
  });

  // Phase 6: 301 / 302 Redirect Middleware (checks active redirects table)
  app.use(createRedirectMiddleware(db));

  // Phase 6: Centralized RBAC Enforcement for all /api/admin/* endpoints
  const EDITOR_ALLOWED_ADMIN_PREFIXES = [
    '/api/admin/stats',
    '/api/admin/analytics',
    '/api/admin/notifications',
    '/api/admin/categories',
    '/api/admin/albums',
    '/api/admin/media',
    '/api/admin/hero-slides',
    '/api/admin/watermark-settings',
    '/api/admin/blog',
    '/api/admin/seo',
    '/api/admin/redirects',
    '/api/admin/team-members',
    '/api/admin/package-tabs',
  ];

  app.use('/api/admin', requireAuth, (req: AuthenticatedRequest, res, next) => {
    const role = String(req.user?.role || '');
    if (role === 'super_admin') {
      next();
      return;
    }
    if (role === 'editor') {
      const fullPath = `/api/admin${req.path}`;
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
  });

  // Register Phase 2–6 Modular Routes
  registerPortfolioRoutes(app, db);
  registerProofingRoutes(app, db);
  registerBookingRoutes(app, db);
  registerStoreRoutes(app, db);
  registerSeoAndAdminRoutes(app, db);
  registerTeamRoutes(app, db);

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

  // Public Career Application Submission
  app.post('/api/careers', async (req, res) => {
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

  // Auth: Login
  app.post('/api/auth/login', async (req, res) => {
    try {
      const email = sanitizeString(req.body?.email, 190).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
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

      if (user.is_active !== undefined && !Boolean(user.is_active)) {
        res.status(403).json({ error: 'This account has been deactivated by a Super Admin.' });
        return;
      }

      if (user.role === 'client') {
        res.status(403).json({
          error: 'Client accounts do not have access to the Studio Admin Portal.',
        });
        return;
      }

      const valid = await bcrypt.compare(password, user.password_hash);
      if (!valid) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      await db.execute('UPDATE users SET last_login_at = ? WHERE id = ?', [nowStr, Number(user.id)]);

      const token = signAuthToken({
        userId: Number(user.id),
        email: user.email,
        name: user.name,
        role: user.role,
      });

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

  // Auth: Current User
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
  app.post('/api/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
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

      const valid = await bcrypt.compare(currentPassword, user.password_hash);
      if (!valid) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }

      const nextHash = await bcrypt.hash(newPassword, 10);
      await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [nextHash, userId]);
      res.json({ message: 'Password updated successfully.' });
    } catch (err) {
      console.error('POST /api/auth/change-password error:', err);
      res.status(500).json({ error: 'Could not update password.' });
    }
  });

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

  // Frontend serving: Vite middleware in development, dist/ static in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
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
