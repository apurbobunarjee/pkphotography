import crypto from 'node:crypto';
import type { Express, Request } from 'express';
import { requireAuth, requireRole } from './auth.ts';
import type { DbClient } from './db.ts';
import { createRateLimiter, verifyAdminMutationOrigin } from './security.ts';

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

const ALLOWED_REVIEW_STATUSES = new Set<ReviewStatus>(['pending', 'approved', 'rejected']);

const EVENT_TYPE_WHITELIST = new Map<string, string>([
  ['wedding', 'Wedding'],
  ['outdoor', 'Outdoor'],
  ['pre-wedding', 'Pre-Wedding'],
  ['pre wedding', 'Pre-Wedding'],
  ['post-wedding', 'Post-Wedding'],
  ['post wedding', 'Post-Wedding'],
  ['other', 'Other'],
]);

const FALLBACK_IP_SALT = crypto.randomBytes(32).toString('hex');

const reviewSubmitRateLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 5,
  keyPrefix: 'review_submit',
  message: 'You have reached the hourly limit for submitting reviews. Please try again later.',
});

let ensureTablePromise: Promise<void> | null = null;

export function ensureReviewsTable(db: DbClient): Promise<void> {
  if (!ensureTablePromise) {
    ensureTablePromise = (async () => {
      if (db.mode === 'mysql') {
        await db.execute(`
          CREATE TABLE IF NOT EXISTS reviews (
            id INT AUTO_INCREMENT PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            rating TINYINT NOT NULL,
            review_text TEXT NOT NULL,
            event_type VARCHAR(80) NOT NULL DEFAULT '',
            contact VARCHAR(160) NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'pending',
            is_featured TINYINT(1) NOT NULL DEFAULT 0,
            ip_hash VARCHAR(64) NULL,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            approved_at DATETIME NULL,
            INDEX idx_reviews_status_featured_created (status, is_featured, created_at)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      } else {
        await db.execute(`
          CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            rating INTEGER NOT NULL,
            review_text TEXT NOT NULL,
            event_type TEXT NOT NULL DEFAULT '',
            contact TEXT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            is_featured INTEGER NOT NULL DEFAULT 0,
            ip_hash TEXT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            approved_at TEXT NULL
          )
        `);
        await db.execute(`
          CREATE INDEX IF NOT EXISTS idx_reviews_status_featured_created
          ON reviews (status, is_featured, created_at)
        `);
      }
    })().catch((err) => {
      ensureTablePromise = null;
      throw err;
    });
  }
  return ensureTablePromise;
}

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  if (Array.isArray(xff) && xff.length > 0 && xff[0].trim()) {
    return xff[0].split(',')[0].trim().slice(0, 64);
  }
  return (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 64);
}

function hashClientIp(req: Request): string {
  const ip = getClientIp(req);
  const salt =
    process.env.REVIEW_IP_SALT?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    FALLBACK_IP_SALT;
  return crypto.createHash('sha256').update(`${salt}:${ip}`).digest('hex');
}

function stripHtmlAndControlChars(raw: unknown, preserveNewlines = false): string {
  if (typeof raw !== 'string') return '';
  // Remove script/style elements along with their content first
  let cleaned = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    // Strip all remaining HTML tags
    .replace(/<[^>]*>/g, ' ')
    // Remove stray angle brackets
    .replace(/[<>]/g, '')
    // Strip non-printable ASCII control chars (keep \n when multiline)
    .replace(preserveNewlines ? /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');

  if (preserveNewlines) {
    cleaned = cleaned
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } else {
    cleaned = cleaned.replace(/\s+/g, ' ').trim();
  }
  return cleaned;
}

/**
 * Blocks URLs/links (http://, https://, ftp://, www., javascript:) without rejecting
 * normal periods inside names or sentences (e.g. "Dr. Rahim", "good.nice").
 */
function containsBlockedLink(text: string): boolean {
  if (!text) return false;
  return /(?:https?|ftp):\/\/|\bwww\.|javascript:/i.test(text);
}

function parsePositiveIntId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

function formatUtcTimestamp(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

interface PublicReviewRow {
  id: number;
  name: string;
  rating: number;
  review_text: string;
  event_type: string;
  is_featured: number;
  created_at: string;
  approved_at: string | null;
}

interface AdminReviewRow extends PublicReviewRow {
  contact: string | null;
  status: string;
}

function serializePublicReview(row: PublicReviewRow) {
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    rating: Number(row.rating || 0),
    review_text: String(row.review_text || ''),
    event_type: String(row.event_type || ''),
    is_featured: Boolean(row.is_featured),
    created_at: String(row.created_at || ''),
    approved_at: row.approved_at ? String(row.approved_at) : null,
  };
}

function serializeAdminReview(row: AdminReviewRow) {
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    rating: Number(row.rating || 0),
    review_text: String(row.review_text || ''),
    event_type: String(row.event_type || ''),
    contact: row.contact ? String(row.contact) : null,
    status: String(row.status || 'pending') as ReviewStatus,
    is_featured: Boolean(row.is_featured),
    created_at: String(row.created_at || ''),
    approved_at: row.approved_at ? String(row.approved_at) : null,
  };
}

async function getAdminReviewCounts(db: DbClient) {
  const rows = await db.query<{ status: string; cnt: number }>(
    'SELECT status, COUNT(*) AS cnt FROM reviews GROUP BY status'
  );
  const counts = { pending: 0, approved: 0, rejected: 0, all: 0 };
  for (const row of rows) {
    const st = String(row.status || '').toLowerCase();
    const n = Number(row.cnt || 0);
    if (st === 'pending') counts.pending = n;
    else if (st === 'approved') counts.approved = n;
    else if (st === 'rejected') counts.rejected = n;
    counts.all += n;
  }
  return counts;
}

export function registerReviewRoutes(app: Express, db: DbClient): void {
  // Ensure reviews table exists idempotently on startup (zero seeded rows)
  void ensureReviewsTable(db).catch((err) => {
    console.error('[Reviews] Initial table setup failed:', err);
  });

  // =========================================================================
  // PUBLIC: GET /api/reviews (approved only, featured first then newest)
  // Explicit column SELECT only — contact & ip_hash NEVER selected or leaked.
  // =========================================================================
  app.get('/api/reviews', async (req, res) => {
    try {
      await ensureReviewsTable(db);

      const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;
      const safeLimit =
        Number.isFinite(rawLimit) && rawLimit >= 1
          ? Math.min(Math.floor(rawLimit), 100)
          : 50;

      const [rows, agg] = await Promise.all([
        db.query<PublicReviewRow>(
          `SELECT id, name, rating, review_text, event_type, is_featured, created_at, approved_at
           FROM reviews
           WHERE status = ?
           ORDER BY is_featured DESC, COALESCE(approved_at, created_at) DESC, id DESC
           LIMIT 100`,
          ['approved']
        ),
        db.queryOne<{ cnt: number; avg_rating: number | null }>(
          'SELECT COUNT(*) AS cnt, AVG(rating) AS avg_rating FROM reviews WHERE status = ?',
          ['approved']
        ),
      ]);

      const approvedCount = Number(agg?.cnt || 0);
      const rawAvg = agg?.avg_rating !== null && agg?.avg_rating !== undefined ? Number(agg.avg_rating) : 0;
      const averageRating =
        approvedCount > 0 && Number.isFinite(rawAvg)
          ? Math.round(rawAvg * 10) / 10
          : 0;

      res.json({
        reviews: rows.slice(0, safeLimit).map(serializePublicReview),
        averageRating,
        approvedCount,
      });
    } catch (err) {
      console.error('GET /api/reviews error:', err);
      res.status(500).json({ error: 'Unable to load reviews right now.' });
    }
  });

  // =========================================================================
  // PUBLIC: POST /api/reviews (always pending, honeypot, rate limited 5/hr/IP)
  // =========================================================================
  app.post('/api/reviews', reviewSubmitRateLimiter, async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};

      // Honeypot check: bots filling hidden `website` field get silent 200 OK without DB insert
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        res.status(200).json({
          ok: true,
          message: 'Thank you for your review! It will be published after verification.',
        });
        return;
      }

      const rawName = stripHtmlAndControlChars(body.name, false);
      const rawReviewText = stripHtmlAndControlChars(
        body.review_text !== undefined ? body.review_text : body.reviewText,
        true
      );
      const rawEventTypeInput = stripHtmlAndControlChars(
        body.event_type !== undefined ? body.event_type : body.eventType,
        false
      );
      const rawContact = stripHtmlAndControlChars(body.contact, false);

      // Rating: strict integer 1-5
      const rawRating = body.rating;
      const ratingNum =
        typeof rawRating === 'number'
          ? rawRating
          : typeof rawRating === 'string' && /^\d+$/.test(rawRating.trim())
          ? Number(rawRating.trim())
          : NaN;

      if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
        res.status(400).json({ error: 'Please select a star rating between 1 and 5.' });
        return;
      }

      if (rawName.length < 2 || rawName.length > 80) {
        res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
        return;
      }

      if (rawReviewText.length < 10 || rawReviewText.length > 1000) {
        res.status(400).json({ error: 'Review text must be between 10 and 1000 characters.' });
        return;
      }

      if (rawEventTypeInput.length > 60) {
        res.status(400).json({ error: 'Event type must be 60 characters or fewer.' });
        return;
      }

      if (rawContact.length > 120) {
        res.status(400).json({ error: 'Contact details must be 120 characters or fewer.' });
        return;
      }

      if (
        containsBlockedLink(rawName) ||
        containsBlockedLink(rawReviewText) ||
        containsBlockedLink(rawEventTypeInput) ||
        containsBlockedLink(rawContact)
      ) {
        res.status(400).json({ error: 'Links and website URLs are not allowed in reviews.' });
        return;
      }

      const normalizedEventType = rawEventTypeInput
        ? EVENT_TYPE_WHITELIST.get(rawEventTypeInput.toLowerCase()) || rawEventTypeInput
        : '';

      const contactValue = rawContact.length > 0 ? rawContact : null;
      const ipHash = hashClientIp(req);

      await ensureReviewsTable(db);

      const nowStr = formatUtcTimestamp();
      const result = await db.execute(
        `INSERT INTO reviews
          (name, rating, review_text, event_type, contact, status, is_featured, ip_hash, created_at, approved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rawName,
          ratingNum,
          rawReviewText,
          normalizedEventType,
          contactValue,
          'pending',
          0,
          ipHash,
          nowStr,
          null,
        ]
      );

      res.status(201).json({
        ok: true,
        id: Number(result.insertId || 0),
        message: 'Thank you for your review! It will be published after verification.',
      });
    } catch (err) {
      console.error('POST /api/reviews error:', err);
      res.status(500).json({ error: 'Unable to submit your review right now. Please try again.' });
    }
  });

  // =========================================================================
  // ADMIN: GET /api/admin/reviews?status=pending|approved|rejected|all
  // Protected by requireAuth + origin/CSRF middleware; contact visible to admin only.
  // =========================================================================
  app.get('/api/admin/reviews', requireAuth, async (req, res) => {
    try {
      await ensureReviewsTable(db);

      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status.trim().toLowerCase() : 'all';
      const statusFilter: ReviewStatus | 'all' = ALLOWED_REVIEW_STATUSES.has(
        rawStatus as ReviewStatus
      )
        ? (rawStatus as ReviewStatus)
        : 'all';

      const [rows, counts] = await Promise.all([
        statusFilter === 'all'
          ? db.query<AdminReviewRow>(
              `SELECT id, name, rating, review_text, event_type, contact, status, is_featured, created_at, approved_at
               FROM reviews
               ORDER BY created_at DESC, id DESC`
            )
          : db.query<AdminReviewRow>(
              `SELECT id, name, rating, review_text, event_type, contact, status, is_featured, created_at, approved_at
               FROM reviews
               WHERE status = ?
               ORDER BY is_featured DESC, created_at DESC, id DESC`,
              [statusFilter]
            ),
        getAdminReviewCounts(db),
      ]);

      res.json({
        reviews: rows.map(serializeAdminReview),
        counts,
      });
    } catch (err) {
      console.error('GET /api/admin/reviews error:', err);
      res.status(500).json({ error: 'Failed to load reviews.' });
    }
  });

  // =========================================================================
  // ADMIN: PATCH /api/admin/reviews/:id
  // Actions whitelist: approve | reject | toggle_featured | set_featured
  // =========================================================================
  app.patch('/api/admin/reviews/:id', verifyAdminMutationOrigin, requireAuth, async (req, res) => {
    try {
      const id = parsePositiveIntId(String(req.params.id || ''));
      if (!id) {
        res.status(400).json({ error: 'Invalid review ID.' });
        return;
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const action = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
      const allowedActions = new Set(['approve', 'reject', 'toggle_featured', 'set_featured']);

      if (!allowedActions.has(action)) {
        res.status(400).json({
          error: 'Invalid action. Allowed actions: approve, reject, toggle_featured, set_featured.',
        });
        return;
      }

      await ensureReviewsTable(db);

      const existing = await db.queryOne<AdminReviewRow>(
        `SELECT id, name, rating, review_text, event_type, contact, status, is_featured, created_at, approved_at
         FROM reviews
         WHERE id = ?
         LIMIT 1`,
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Review not found.' });
        return;
      }

      const nowStr = formatUtcTimestamp();

      if (action === 'approve') {
        const nextApprovedAt = existing.approved_at || nowStr;
        await db.execute(
          'UPDATE reviews SET status = ?, approved_at = ? WHERE id = ?',
          ['approved', nextApprovedAt, id]
        );
      } else if (action === 'reject') {
        await db.execute(
          'UPDATE reviews SET status = ?, is_featured = ? WHERE id = ?',
          ['rejected', 0, id]
        );
      } else if (action === 'toggle_featured') {
        const nextFeatured = existing.is_featured ? 0 : 1;
        await db.execute('UPDATE reviews SET is_featured = ? WHERE id = ?', [nextFeatured, id]);
      } else if (action === 'set_featured') {
        const rawFeatured =
          body.is_featured !== undefined ? body.is_featured : body.isFeatured;
        if (typeof rawFeatured !== 'boolean') {
          res.status(400).json({ error: 'is_featured must be a boolean value.' });
          return;
        }
        await db.execute('UPDATE reviews SET is_featured = ? WHERE id = ?', [
          rawFeatured ? 1 : 0,
          id,
        ]);
      }

      const [updated, counts] = await Promise.all([
        db.queryOne<AdminReviewRow>(
          `SELECT id, name, rating, review_text, event_type, contact, status, is_featured, created_at, approved_at
           FROM reviews
           WHERE id = ?
           LIMIT 1`,
          [id]
        ),
        getAdminReviewCounts(db),
      ]);

      res.json({
        ok: true,
        review: updated ? serializeAdminReview(updated) : null,
        counts,
      });
    } catch (err) {
      console.error('PATCH /api/admin/reviews/:id error:', err);
      res.status(500).json({ error: 'Failed to update review.' });
    }
  });

  // =========================================================================
  // ADMIN: DELETE /api/admin/reviews/:id (super_admin only)
  // =========================================================================
  app.delete(
    '/api/admin/reviews/:id',
    verifyAdminMutationOrigin,
    requireAuth,
    requireRole('super_admin'),
    async (req, res) => {
      try {
        const id = parsePositiveIntId(String(req.params.id || ''));
        if (!id) {
          res.status(400).json({ error: 'Invalid review ID.' });
          return;
        }

        await ensureReviewsTable(db);

        const existing = await db.queryOne<{ id: number }>(
          'SELECT id FROM reviews WHERE id = ? LIMIT 1',
          [id]
        );
        if (!existing) {
          res.status(404).json({ error: 'Review not found.' });
          return;
        }

        await db.execute('DELETE FROM reviews WHERE id = ?', [id]);
        const counts = await getAdminReviewCounts(db);

        res.json({ ok: true, deletedId: id, counts });
      } catch (err) {
        console.error('DELETE /api/admin/reviews/:id error:', err);
        res.status(500).json({ error: 'Failed to delete review.' });
      }
    }
  );
}
