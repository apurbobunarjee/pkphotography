import path from 'node:path';
import * as archiverNamespace from 'archiver';
import bcrypt from 'bcryptjs';

interface ZipArchiveStream {
  pipe: (destination: NodeJS.WritableStream) => unknown;
  file: (filePath: string, data: { name: string }) => unknown;
  finalize: () => Promise<void>;
  on: (event: string, listener: (err: Error) => void) => unknown;
}

function createZipArchive(options: { zlib: { level: number } }): ZipArchiveStream {
  const ns = archiverNamespace as unknown as {
    ZipArchive?: new (opts: { zlib: { level: number } }) => ZipArchiveStream;
    default?: ((format: 'zip', opts: { zlib: { level: number } }) => ZipArchiveStream) & {
      ZipArchive?: new (opts: { zlib: { level: number } }) => ZipArchiveStream;
    };
  };
  if (typeof ns.ZipArchive === 'function') {
    return new ns.ZipArchive(options);
  }
  if (typeof ns.default?.ZipArchive === 'function') {
    return new ns.default.ZipArchive(options);
  }
  if (typeof ns.default === 'function') {
    return ns.default('zip', options);
  }
  throw new Error('Archiver ZIP implementation unavailable.');
}
import type { Express, Request, Response } from 'express';
import {
  requireAuth,
  signGalleryToken,
  verifyGalleryToken,
  type AuthenticatedRequest,
} from './auth.ts';
import type { DbClient } from './db.ts';
import { createStudioNotification } from './notifications.ts';
import {
  ensureLocalUploadFromBlob,
  renderWatermarkedDownloadBuffer,
  resolveReadableMediaPath,
  type WatermarkConfig,
  type WatermarkPosition,
} from './mediaProcessor.ts';
import { loginRateLimiter } from './security.ts';

type DownloadPermission = 'none' | 'low_res_watermarked' | 'full_res_zip';
type SelectionStatus = 'open' | 'submitted' | 'locked';

const ALLOWED_DOWNLOAD_PERMS: DownloadPermission[] = [
  'none',
  'low_res_watermarked',
  'full_res_zip',
];
const ALLOWED_SELECTION_STATUSES: SelectionStatus[] = ['open', 'submitted', 'locked'];

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function slugify(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `gallery-${Date.now().toString().slice(-6)}`;
}

function normalizeExpiresAt(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  // Store ISO UTC string compatible with both SQLite TEXT and MySQL DATETIME parsing
  return parsed.toISOString().slice(0, 19).replace('T', ' ');
}

function parseStoredDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const str = String(raw).trim();
  if (!str) return null;
  // Handle "YYYY-MM-DD HH:MM:SS" as UTC
  const normalized = str.includes('T') ? str : `${str.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (!Number.isNaN(d.getTime())) return d;
  const fallback = new Date(str);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function computeExpiryState(row: Record<string, unknown>): {
  isExpired: boolean;
  isArchived: boolean;
  daysRemaining: number | null;
  statusLabel: 'Active' | 'Expiring Soon' | 'Expired' | 'Archived';
} {
  const isArchived = Boolean(row.is_archived);
  const expiresDate = parseStoredDate(row.expires_at);
  const now = Date.now();

  if (isArchived) {
    return {
      isExpired: false,
      isArchived: true,
      daysRemaining: null,
      statusLabel: 'Archived',
    };
  }

  if (!expiresDate) {
    return {
      isExpired: false,
      isArchived: false,
      daysRemaining: null,
      statusLabel: 'Active',
    };
  }

  const diffMs = expiresDate.getTime() - now;
  if (diffMs <= 0) {
    return {
      isExpired: true,
      isArchived: false,
      daysRemaining: 0,
      statusLabel: 'Expired',
    };
  }

  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return {
    isExpired: false,
    isArchived: false,
    daysRemaining,
    statusLabel: daysRemaining <= 7 ? 'Expiring Soon' : 'Active',
  };
}

function getExpiredMessage(isArchived: boolean): {
  error: string;
  messageEn: string;
  messageBn: string;
} {
  if (isArchived) {
    return {
      error: 'This private gallery has been archived.',
      messageEn:
        'This private gallery has been archived by PK Photography. Please contact our Sreemangal studio at 01617-666229 if you need access restored.',
      messageBn:
        'এই প্রাইভেট গ্যালারিটি আর্কাইভ করা হয়েছে। পুনরায় অ্যাক্সেসের জন্য অনুগ্রহ করে পিকে ফটোগ্রাফি স্টুডিওতে (01617-666229) যোগাযোগ করুন।',
    };
  }
  return {
    error: 'This private gallery link has expired.',
    messageEn:
      'This private gallery link has expired. Please reach out to PK Photography (01617-666229) to extend your viewing window.',
    messageBn:
      'এই প্রাইভেট গ্যালারি লিঙ্কটির মেয়াদ শেষ হয়ে গেছে। সময়সীমা বাড়াতে অনুগ্রহ করে পিকে ফটোগ্রাফিতে (01617-666229) যোগাযোগ করুন।',
  };
}

async function getWatermarkConfig(db: DbClient): Promise<WatermarkConfig> {
  const row = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM watermark_settings ORDER BY id ASC LIMIT 1'
  );
  if (!row) {
    return {
      enabled: true,
      mode: 'text',
      text: 'PK Photography',
      logoUrl: '',
      position: 'bottom-right',
      opacity: 0.45,
    };
  }
  const pos = String(row.position || 'bottom-right') as WatermarkPosition;
  return {
    enabled: Boolean(row.enabled),
    mode: row.mode === 'logo' ? 'logo' : 'text',
    text: String(row.text || 'PK Photography'),
    logoUrl: String(row.logo_url || ''),
    position: ['bottom-right', 'bottom-left', 'center', 'top-right'].includes(pos)
      ? pos
      : 'bottom-right',
    opacity: Math.min(1, Math.max(0.1, Number(row.opacity) || 0.45)),
  };
}

function safeDownloadFilename(raw: string, fallbackExt = '.jpg'): string {
  const base = path.basename(raw || 'pk-photo').replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.includes('.') ? base : `${base}${fallbackExt}`;
}

async function loadGalleryBySlugAndVerifyAccess(
  db: DbClient,
  req: Request,
  res: Response
): Promise<{
  gallery: Record<string, unknown>;
  album: Record<string, unknown>;
} | null> {
  const slug = sanitizeString(req.params.slug, 160);
  const gallery = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM private_galleries WHERE access_slug = ? LIMIT 1',
    [slug]
  );

  if (!gallery) {
    res.status(404).json({ error: 'Private gallery not found.' });
    return null;
  }

  const expiry = computeExpiryState(gallery);
  if (expiry.isArchived || expiry.isExpired) {
    res.status(410).json(getExpiredMessage(expiry.isArchived));
    return null;
  }

  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Gallery password verification required.' });
    return null;
  }

  const token = header.slice('Bearer '.length).trim();
  const payload = verifyGalleryToken(token);
  if (!payload || payload.galleryId !== Number(gallery.id) || payload.accessSlug !== slug) {
    res.status(401).json({ error: 'Gallery session expired. Please unlock again.' });
    return null;
  }

  const album = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM albums WHERE id = ? LIMIT 1',
    [Number(gallery.album_id)]
  );
  if (!album) {
    res.status(404).json({ error: 'Linked album not found.' });
    return null;
  }

  return { gallery, album };
}

export function registerProofingRoutes(app: Express, db: DbClient): void {
  /* =========================================================
     ADMIN ENDPOINTS (JWT requireAuth PROTECTED)
     ========================================================= */

  // List all private galleries with live counts & expiry status
  app.get('/api/admin/proofing', requireAuth, async (_req, res) => {
    try {
      const galleries = await db.query<Record<string, unknown>>(
        `SELECT pg.*, a.title AS album_title, a.title_bn AS album_title_bn, a.slug AS album_slug, a.location AS album_location
         FROM private_galleries pg
         LEFT JOIN albums a ON a.id = pg.album_id
         ORDER BY pg.id DESC`
      );

      const mediaCounts = await db.query<{ album_id: number; cnt: number }>(
        'SELECT album_id, COUNT(*) AS cnt FROM media_items WHERE album_id IS NOT NULL GROUP BY album_id'
      );
      const mediaCountMap = new Map(mediaCounts.map((r) => [Number(r.album_id), Number(r.cnt)]));

      const selStats = await db.query<{
        gallery_id: number;
        selected_cnt: number;
        favorite_cnt: number;
      }>(
        `SELECT gallery_id,
                SUM(CASE WHEN is_selected = 1 THEN 1 ELSE 0 END) AS selected_cnt,
                SUM(CASE WHEN is_favorite = 1 THEN 1 ELSE 0 END) AS favorite_cnt
         FROM proofing_selections
         GROUP BY gallery_id`
      );
      const selMap = new Map(
        selStats.map((r) => [
          Number(r.gallery_id),
          { selectedCount: Number(r.selected_cnt || 0), favoriteCount: Number(r.favorite_cnt || 0) },
        ])
      );

      const commentStats = await db.query<{
        gallery_id: number;
        total_cnt: number;
        unresolved_cnt: number;
      }>(
        `SELECT gallery_id,
                COUNT(*) AS total_cnt,
                SUM(CASE WHEN is_resolved = 0 AND author_type = 'client' THEN 1 ELSE 0 END) AS unresolved_cnt
         FROM proofing_comments
         GROUP BY gallery_id`
      );
      const commentMap = new Map(
        commentStats.map((r) => [
          Number(r.gallery_id),
          {
            totalComments: Number(r.total_cnt || 0),
            unresolvedComments: Number(r.unresolved_cnt || 0),
          },
        ])
      );

      const formatted = galleries.map((g) => {
        const id = Number(g.id);
        const albumId = Number(g.album_id);
        const expiry = computeExpiryState(g);
        const sel = selMap.get(id) || { selectedCount: 0, favoriteCount: 0 };
        const com = commentMap.get(id) || { totalComments: 0, unresolvedComments: 0 };
        return {
          id,
          albumId,
          albumTitle: String(g.album_title || 'Untitled Album'),
          albumTitleBn: String(g.album_title_bn || ''),
          albumSlug: String(g.album_slug || ''),
          clientName: String(g.client_name),
          clientEmail: String(g.client_email || ''),
          clientPhone: String(g.client_phone || ''),
          accessSlug: String(g.access_slug),
          downloadPermission: String(g.download_permission) as DownloadPermission,
          paymentCleared: Boolean(g.payment_cleared),
          selectionLimit:
            g.selection_limit !== null && g.selection_limit !== undefined
              ? Number(g.selection_limit)
              : null,
          selectionStatus: String(g.selection_status) as SelectionStatus,
          expiresAt: g.expires_at ? String(g.expires_at) : null,
          isArchived: expiry.isArchived,
          isExpired: expiry.isExpired,
          daysRemaining: expiry.daysRemaining,
          expiryStatus: expiry.statusLabel,
          totalPhotos: mediaCountMap.get(albumId) || 0,
          selectedCount: sel.selectedCount,
          favoriteCount: sel.favoriteCount,
          totalComments: com.totalComments,
          unresolvedComments: com.unresolvedComments,
          createdAt: String(g.created_at || ''),
        };
      });

      res.json({ galleries: formatted });
    } catch (err) {
      console.error('GET /api/admin/proofing error:', err);
      res.status(500).json({ error: 'Failed to load private galleries.' });
    }
  });

  // Create a new Private Proofing Gallery
  app.post('/api/admin/proofing', requireAuth, async (req, res) => {
    try {
      const body = req.body ?? {};
      const albumId = Number(body.albumId ?? body.album_id);
      const clientName = sanitizeString(body.clientName ?? body.client_name, 160);
      const clientEmail = sanitizeString(body.clientEmail ?? body.client_email, 190);
      const clientPhone = sanitizeString(body.clientPhone ?? body.client_phone, 40);
      const rawSlug = sanitizeString(body.accessSlug ?? body.access_slug, 160);
      const password = typeof body.password === 'string' ? body.password.trim() : '';
      const dlPermRaw = sanitizeString(body.downloadPermission ?? body.download_permission, 40);
      const downloadPermission: DownloadPermission = ALLOWED_DOWNLOAD_PERMS.includes(
        dlPermRaw as DownloadPermission
      )
        ? (dlPermRaw as DownloadPermission)
        : 'none';
      const paymentCleared = body.paymentCleared || body.payment_cleared ? 1 : 0;

      const limitRaw = body.selectionLimit ?? body.selection_limit;
      const selectionLimit =
        limitRaw !== null && limitRaw !== undefined && limitRaw !== ''
          ? Math.max(1, Number(limitRaw) || 0)
          : null;

      // Support expiryPresetDays (e.g. 30 or 90) OR explicit expiresAt ISO/date string
      let expiresAt: string | null = null;
      const presetDays = Number(body.expiryPresetDays);
      if (Number.isFinite(presetDays) && presetDays > 0) {
        const d = new Date(Date.now() + presetDays * 24 * 60 * 60 * 1000);
        expiresAt = d.toISOString().slice(0, 19).replace('T', ' ');
      } else if (body.expiresAt !== undefined || body.expires_at !== undefined) {
        expiresAt = normalizeExpiresAt(body.expiresAt ?? body.expires_at);
      }

      if (!Number.isInteger(albumId) || albumId <= 0) {
        res.status(400).json({ error: 'Please select an album to link.' });
        return;
      }
      const albumExists = await db.queryOne<{ id: number; title: string }>(
        'SELECT id, title FROM albums WHERE id = ? LIMIT 1',
        [albumId]
      );
      if (!albumExists) {
        res.status(404).json({ error: 'Selected album was not found.' });
        return;
      }
      if (!clientName || clientName.length < 2) {
        res.status(400).json({ error: 'Client name is required.' });
        return;
      }
      if (!password || password.length < 4) {
        res.status(400).json({ error: 'Gallery password must be at least 4 characters.' });
        return;
      }

      let accessSlug = slugify(rawSlug || `${clientName}-${new Date().getFullYear()}`);
      const slugConflict = await db.queryOne<{ id: number }>(
        'SELECT id FROM private_galleries WHERE access_slug = ? LIMIT 1',
        [accessSlug]
      );
      if (slugConflict) {
        accessSlug = `${accessSlug}-${Date.now().toString().slice(-4)}`;
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const result = await db.execute(
        `INSERT INTO private_galleries
          (album_id, client_name, client_email, client_phone, access_slug, password_hash, download_permission, payment_cleared, selection_limit, selection_status, expires_at, is_archived)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, 0)`,
        [
          albumId,
          clientName,
          clientEmail,
          clientPhone,
          accessSlug,
          passwordHash,
          downloadPermission,
          paymentCleared,
          selectionLimit,
          expiresAt,
        ]
      );

      res.status(201).json({
        id: Number(result.insertId),
        accessSlug,
        sharePath: `/client/${accessSlug}`,
      });
    } catch (err) {
      console.error('POST /api/admin/proofing error:', err);
      res.status(500).json({ error: 'Failed to create private gallery.' });
    }
  });

  // Update Private Gallery Settings
  app.put('/api/admin/proofing/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid gallery ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM private_galleries WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Private gallery not found.' });
        return;
      }

      const body = req.body ?? {};
      const albumId =
        body.albumId !== undefined || body.album_id !== undefined
          ? Number(body.albumId ?? body.album_id) || Number(existing.album_id)
          : Number(existing.album_id);
      const clientName =
        body.clientName !== undefined || body.client_name !== undefined
          ? sanitizeString(body.clientName ?? body.client_name, 160) || String(existing.client_name)
          : String(existing.client_name);
      const clientEmail =
        body.clientEmail !== undefined || body.client_email !== undefined
          ? sanitizeString(body.clientEmail ?? body.client_email, 190)
          : String(existing.client_email || '');
      const clientPhone =
        body.clientPhone !== undefined || body.client_phone !== undefined
          ? sanitizeString(body.clientPhone ?? body.client_phone, 40)
          : String(existing.client_phone || '');

      let passwordHash = String(existing.password_hash);
      if (typeof body.password === 'string' && body.password.trim().length > 0) {
        if (body.password.trim().length < 4) {
          res.status(400).json({ error: 'New password must be at least 4 characters.' });
          return;
        }
        passwordHash = await bcrypt.hash(body.password.trim(), 10);
      }

      const dlRaw = sanitizeString(body.downloadPermission ?? body.download_permission, 40);
      const downloadPermission: DownloadPermission = ALLOWED_DOWNLOAD_PERMS.includes(
        dlRaw as DownloadPermission
      )
        ? (dlRaw as DownloadPermission)
        : (String(existing.download_permission) as DownloadPermission);

      const paymentCleared =
        body.paymentCleared !== undefined || body.payment_cleared !== undefined
          ? body.paymentCleared || body.payment_cleared
            ? 1
            : 0
          : Number(existing.payment_cleared);

      let selectionLimit: number | null =
        existing.selection_limit !== null && existing.selection_limit !== undefined
          ? Number(existing.selection_limit)
          : null;
      if (body.selectionLimit !== undefined || body.selection_limit !== undefined) {
        const rawLim = body.selectionLimit ?? body.selection_limit;
        selectionLimit =
          rawLim !== null && rawLim !== '' && Number(rawLim) > 0 ? Number(rawLim) : null;
      }

      const statusRaw = sanitizeString(body.selectionStatus ?? body.selection_status, 30);
      const selectionStatus: SelectionStatus = ALLOWED_SELECTION_STATUSES.includes(
        statusRaw as SelectionStatus
      )
        ? (statusRaw as SelectionStatus)
        : (String(existing.selection_status) as SelectionStatus);

      let expiresAt: string | null = existing.expires_at ? String(existing.expires_at) : null;
      if (Number.isFinite(Number(body.expiryPresetDays)) && Number(body.expiryPresetDays) > 0) {
        const d = new Date(Date.now() + Number(body.expiryPresetDays) * 24 * 60 * 60 * 1000);
        expiresAt = d.toISOString().slice(0, 19).replace('T', ' ');
      } else if (body.expiresAt !== undefined || body.expires_at !== undefined) {
        expiresAt = normalizeExpiresAt(body.expiresAt ?? body.expires_at);
      }

      const isArchived =
        body.isArchived !== undefined || body.is_archived !== undefined
          ? body.isArchived || body.is_archived
            ? 1
            : 0
          : Number(existing.is_archived);

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

      await db.execute(
        `UPDATE private_galleries
         SET album_id = ?, client_name = ?, client_email = ?, client_phone = ?, password_hash = ?,
             download_permission = ?, payment_cleared = ?, selection_limit = ?, selection_status = ?,
             expires_at = ?, is_archived = ?, updated_at = ?
         WHERE id = ?`,
        [
          albumId,
          clientName,
          clientEmail,
          clientPhone,
          passwordHash,
          downloadPermission,
          paymentCleared,
          selectionLimit,
          selectionStatus,
          expiresAt,
          isArchived,
          nowStr,
          id,
        ]
      );

      res.json({ ok: true, id });
    } catch (err) {
      console.error('PUT /api/admin/proofing/:id error:', err);
      res.status(500).json({ error: 'Failed to update private gallery.' });
    }
  });

  // Delete Private Gallery (keeps the underlying Portfolio Album intact)
  app.delete('/api/admin/proofing/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid gallery ID.' });
        return;
      }
      await db.execute('DELETE FROM proofing_comments WHERE gallery_id = ?', [id]);
      await db.execute('DELETE FROM proofing_selections WHERE gallery_id = ?', [id]);
      await db.execute('DELETE FROM private_galleries WHERE id = ?', [id]);
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/proofing/:id error:', err);
      res.status(500).json({ error: 'Failed to delete private gallery.' });
    }
  });

  // Admin: View Client Selections, Favorites, and Comments for a Gallery
  app.get('/api/admin/proofing/:id/selections', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid gallery ID.' });
        return;
      }

      const gallery = await db.queryOne<Record<string, unknown>>(
        `SELECT pg.*, a.title AS album_title, a.title_bn AS album_title_bn, a.location AS album_location, a.event_date AS album_date
         FROM private_galleries pg
         LEFT JOIN albums a ON a.id = pg.album_id
         WHERE pg.id = ? LIMIT 1`,
        [id]
      );
      if (!gallery) {
        res.status(404).json({ error: 'Private gallery not found.' });
        return;
      }

      const mediaRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE album_id = ? ORDER BY sort_order ASC, id ASC',
        [Number(gallery.album_id)]
      );
      const selRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM proofing_selections WHERE gallery_id = ?',
        [id]
      );
      const commentRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM proofing_comments WHERE gallery_id = ? ORDER BY id ASC',
        [id]
      );

      const selByMedia = new Map(
        selRows.map((s) => [
          Number(s.media_item_id),
          { isFavorite: Boolean(s.is_favorite), isSelected: Boolean(s.is_selected) },
        ])
      );
      const commentsByMedia = new Map<
        number,
        Array<{
          id: number;
          authorType: 'client' | 'admin';
          authorName: string;
          commentText: string;
          isResolved: boolean;
          createdAt: string;
        }>
      >();

      for (const c of commentRows) {
        const mId = Number(c.media_item_id);
        const list = commentsByMedia.get(mId) || [];
        list.push({
          id: Number(c.id),
          authorType: c.author_type === 'admin' ? 'admin' : 'client',
          authorName: String(c.author_name),
          commentText: String(c.comment_text),
          isResolved: Boolean(c.is_resolved),
          createdAt: String(c.created_at || ''),
        });
        commentsByMedia.set(mId, list);
      }

      const photos = mediaRows.map((m) => {
        const mId = Number(m.id);
        const sel = selByMedia.get(mId) || { isFavorite: false, isSelected: false };
        return {
          id: mId,
          originalFilename: String(m.original_filename || path.basename(String(m.large_url || ''))),
          title: String(m.title || ''),
          thumbUrl: String(m.thumb_url),
          mediumUrl: String(m.medium_url),
          largeUrl: String(m.large_url),
          isFavorite: sel.isFavorite,
          isSelected: sel.isSelected,
          comments: commentsByMedia.get(mId) || [],
        };
      });

      const expiry = computeExpiryState(gallery);

      res.json({
        gallery: {
          id,
          albumId: Number(gallery.album_id),
          albumTitle: String(gallery.album_title || ''),
          albumTitleBn: String(gallery.album_title_bn || ''),
          albumLocation: String(gallery.album_location || ''),
          albumDate: String(gallery.album_date || ''),
          clientName: String(gallery.client_name),
          clientEmail: String(gallery.client_email || ''),
          clientPhone: String(gallery.client_phone || ''),
          accessSlug: String(gallery.access_slug),
          downloadPermission: String(gallery.download_permission) as DownloadPermission,
          paymentCleared: Boolean(gallery.payment_cleared),
          selectionLimit:
            gallery.selection_limit !== null && gallery.selection_limit !== undefined
              ? Number(gallery.selection_limit)
              : null,
          selectionStatus: String(gallery.selection_status) as SelectionStatus,
          expiresAt: gallery.expires_at ? String(gallery.expires_at) : null,
          isArchived: expiry.isArchived,
          isExpired: expiry.isExpired,
          expiryStatus: expiry.statusLabel,
        },
        photos,
      });
    } catch (err) {
      console.error('GET /api/admin/proofing/:id/selections error:', err);
      res.status(500).json({ error: 'Failed to load client selections.' });
    }
  });

  // Admin: Resolve comment and/or post an admin reply
  app.post(
    '/api/admin/proofing/:id/comments/:commentId/resolve',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      try {
        const galleryId = Number(req.params.id);
        const commentId = Number(req.params.commentId);
        if (!Number.isInteger(galleryId) || galleryId <= 0 || !Number.isInteger(commentId) || commentId <= 0) {
          res.status(400).json({ error: 'Invalid gallery or comment ID.' });
          return;
        }

        const existing = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM proofing_comments WHERE id = ? AND gallery_id = ? LIMIT 1',
          [commentId, galleryId]
        );
        if (!existing) {
          res.status(404).json({ error: 'Comment not found.' });
          return;
        }

        const nextResolved =
          req.body?.isResolved !== undefined ? (req.body.isResolved ? 1 : 0) : 1;
        await db.execute('UPDATE proofing_comments SET is_resolved = ? WHERE id = ?', [
          nextResolved,
          commentId,
        ]);

        let reply = null;
        const replyText = sanitizeString(req.body?.replyText ?? req.body?.reply, 1200);
        if (replyText) {
          const adminName = req.user?.name || 'PK Photography Studio';
          const ins = await db.execute(
            `INSERT INTO proofing_comments (gallery_id, media_item_id, author_type, author_name, comment_text, is_resolved)
             VALUES (?, ?, 'admin', ?, ?, 1)`,
            [galleryId, Number(existing.media_item_id), adminName, replyText]
          );
          reply = {
            id: Number(ins.insertId),
            authorType: 'admin',
            authorName: adminName,
            commentText: replyText,
            isResolved: true,
            createdAt: new Date().toISOString(),
          };
        }

        res.json({ ok: true, commentId, isResolved: Boolean(nextResolved), reply });
      } catch (err) {
        console.error('POST /api/admin/proofing/:id/comments/:commentId/resolve error:', err);
        res.status(500).json({ error: 'Failed to update comment.' });
      }
    }
  );

  /* =========================================================
     CLIENT PRIVATE GALLERY ENDPOINTS (/client/:slug)
     ========================================================= */

  // Public Safe Meta (NO photos ever exposed here)
  app.get('/api/client-gallery/:slug/meta', async (req, res) => {
    try {
      const slug = sanitizeString(req.params.slug, 160);
      const gallery = await db.queryOne<Record<string, unknown>>(
        `SELECT pg.id, pg.client_name, pg.access_slug, pg.expires_at, pg.is_archived,
                a.title AS album_title, a.title_bn AS album_title_bn, a.event_date, a.location
         FROM private_galleries pg
         LEFT JOIN albums a ON a.id = pg.album_id
         WHERE pg.access_slug = ? LIMIT 1`,
        [slug]
      );

      if (!gallery) {
        res.status(404).json({ error: 'Private gallery not found.' });
        return;
      }

      const expiry = computeExpiryState(gallery);
      const expiredInfo =
        expiry.isExpired || expiry.isArchived ? getExpiredMessage(expiry.isArchived) : null;

      res.json({
        gallery: {
          accessSlug: String(gallery.access_slug),
          clientName: String(gallery.client_name),
          albumTitle: String(gallery.album_title || 'Private Gallery'),
          albumTitleBn: String(gallery.album_title_bn || ''),
          eventDate: String(gallery.event_date || ''),
          location: String(gallery.location || ''),
          isExpired: expiry.isExpired,
          isArchived: expiry.isArchived,
          daysRemaining: expiry.daysRemaining,
          expiredMessageEn: expiredInfo?.messageEn || null,
          expiredMessageBn: expiredInfo?.messageBn || null,
        },
      });
    } catch (err) {
      console.error('GET /api/client-gallery/:slug/meta error:', err);
      res.status(500).json({ error: 'Failed to load gallery information.' });
    }
  });

  // Password Unlock -> Issues short-lived gallery-scoped JWT
  app.post('/api/client-gallery/:slug/unlock', loginRateLimiter, async (req, res) => {
    try {
      const slug = sanitizeString(req.params.slug, 160);
      const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';

      if (!password) {
        res.status(400).json({ error: 'Please enter the gallery password.' });
        return;
      }

      const gallery = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM private_galleries WHERE access_slug = ? LIMIT 1',
        [slug]
      );
      if (!gallery) {
        res.status(404).json({ error: 'Private gallery not found.' });
        return;
      }

      const expiry = computeExpiryState(gallery);
      if (expiry.isArchived || expiry.isExpired) {
        res.status(410).json(getExpiredMessage(expiry.isArchived));
        return;
      }

      const valid = await bcrypt.compare(password, String(gallery.password_hash));
      if (!valid) {
        res.status(401).json({ error: 'Incorrect password. Please try again.' });
        return;
      }

      const galleryToken = signGalleryToken({
        galleryId: Number(gallery.id),
        accessSlug: slug,
      });

      res.json({
        galleryToken,
        gallery: {
          id: Number(gallery.id),
          clientName: String(gallery.client_name),
          accessSlug: slug,
          downloadPermission: String(gallery.download_permission) as DownloadPermission,
          paymentCleared: Boolean(gallery.payment_cleared),
          selectionLimit:
            gallery.selection_limit !== null && gallery.selection_limit !== undefined
              ? Number(gallery.selection_limit)
              : null,
          selectionStatus: String(gallery.selection_status) as SelectionStatus,
          expiresAt: gallery.expires_at ? String(gallery.expires_at) : null,
          daysRemaining: expiry.daysRemaining,
        },
      });
    } catch (err) {
      console.error('POST /api/client-gallery/:slug/unlock error:', err);
      res.status(500).json({ error: 'Unable to unlock gallery right now.' });
    }
  });

  // Authenticated Client Photo List + Selections + Comments
  app.get('/api/client-gallery/:slug/photos', async (req, res) => {
    try {
      const verified = await loadGalleryBySlugAndVerifyAccess(db, req, res);
      if (!verified) return;
      const { gallery, album } = verified;
      const galleryId = Number(gallery.id);
      const albumId = Number(gallery.album_id);

      const mediaRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE album_id = ? ORDER BY sort_order ASC, id ASC',
        [albumId]
      );
      const selRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM proofing_selections WHERE gallery_id = ?',
        [galleryId]
      );
      const commentRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM proofing_comments WHERE gallery_id = ? ORDER BY id ASC',
        [galleryId]
      );

      const selByMedia = new Map(
        selRows.map((s) => [
          Number(s.media_item_id),
          { isFavorite: Boolean(s.is_favorite), isSelected: Boolean(s.is_selected) },
        ])
      );

      const commentsByMedia = new Map<
        number,
        Array<{
          id: number;
          authorType: 'client' | 'admin';
          authorName: string;
          commentText: string;
          isResolved: boolean;
          createdAt: string;
        }>
      >();

      for (const c of commentRows) {
        const mId = Number(c.media_item_id);
        const list = commentsByMedia.get(mId) || [];
        list.push({
          id: Number(c.id),
          authorType: c.author_type === 'admin' ? 'admin' : 'client',
          authorName: String(c.author_name),
          commentText: String(c.comment_text),
          isResolved: Boolean(c.is_resolved),
          createdAt: String(c.created_at || ''),
        });
        commentsByMedia.set(mId, list);
      }

      const canFullRes =
        String(gallery.download_permission) === 'full_res_zip' && Boolean(gallery.payment_cleared);

      const photos = mediaRows.map((m) => {
        const mId = Number(m.id);
        const sel = selByMedia.get(mId) || { isFavorite: false, isSelected: false };
        return {
          id: mId,
          type: m.type === 'video' ? 'video' : 'image',
          originalFilename: String(m.original_filename || path.basename(String(m.large_url || ''))),
          title: String(m.title || ''),
          altText: String(m.alt_text || m.title || ''),
          thumbUrl: String(m.thumb_url),
          // Only expose full-res large_url directly when full-res download is cleared; otherwise use medium_url for viewing
          viewUrl: canFullRes ? String(m.large_url) : String(m.medium_url),
          videoEmbedUrl: m.video_embed_url ? String(m.video_embed_url) : null,
          isFavorite: sel.isFavorite,
          isSelected: sel.isSelected,
          comments: commentsByMedia.get(mId) || [],
        };
      });

      const expiry = computeExpiryState(gallery);

      res.json({
        gallery: {
          id: galleryId,
          clientName: String(gallery.client_name),
          albumTitle: String(album.title || ''),
          albumTitleBn: String(album.title_bn || ''),
          location: String(album.location || ''),
          eventDate: String(album.event_date || ''),
          accessSlug: String(gallery.access_slug),
          downloadPermission: String(gallery.download_permission) as DownloadPermission,
          paymentCleared: Boolean(gallery.payment_cleared),
          canDownloadFullZip: canFullRes,
          canDownloadSingle:
            String(gallery.download_permission) === 'low_res_watermarked' || canFullRes,
          selectionLimit:
            gallery.selection_limit !== null && gallery.selection_limit !== undefined
              ? Number(gallery.selection_limit)
              : null,
          selectionStatus: String(gallery.selection_status) as SelectionStatus,
          expiresAt: gallery.expires_at ? String(gallery.expires_at) : null,
          daysRemaining: expiry.daysRemaining,
        },
        photos,
      });
    } catch (err) {
      console.error('GET /api/client-gallery/:slug/photos error:', err);
      res.status(500).json({ error: 'Failed to load proofing gallery.' });
    }
  });

  // Client: Toggle Favorite / Select on a Photo (enforces selection_limit)
  app.post('/api/client-gallery/:slug/select', async (req, res) => {
    try {
      const verified = await loadGalleryBySlugAndVerifyAccess(db, req, res);
      if (!verified) return;
      const { gallery } = verified;
      const galleryId = Number(gallery.id);
      const albumId = Number(gallery.album_id);

      if (String(gallery.selection_status) === 'locked') {
        res.status(403).json({
          error: 'This selection has been locked by PK Photography for final album production.',
        });
        return;
      }

      const mediaItemId = Number(req.body?.mediaItemId ?? req.body?.media_item_id);
      if (!Number.isInteger(mediaItemId) || mediaItemId <= 0) {
        res.status(400).json({ error: 'Invalid photo ID.' });
        return;
      }

      const belongs = await db.queryOne<{ id: number }>(
        'SELECT id FROM media_items WHERE id = ? AND album_id = ? LIMIT 1',
        [mediaItemId, albumId]
      );
      if (!belongs) {
        res.status(404).json({ error: 'Photo does not belong to this gallery.' });
        return;
      }

      const existing = await db.queryOne<{
        id: number;
        is_favorite: number;
        is_selected: number;
      }>(
        'SELECT id, is_favorite, is_selected FROM proofing_selections WHERE gallery_id = ? AND media_item_id = ? LIMIT 1',
        [galleryId, mediaItemId]
      );

      const nextFavorite =
        req.body?.isFavorite !== undefined || req.body?.is_favorite !== undefined
          ? req.body?.isFavorite || req.body?.is_favorite
            ? 1
            : 0
          : existing
          ? Number(existing.is_favorite)
          : 0;

      const nextSelected =
        req.body?.isSelected !== undefined || req.body?.is_selected !== undefined
          ? req.body?.isSelected || req.body?.is_selected
            ? 1
            : 0
          : existing
          ? Number(existing.is_selected)
          : 0;

      // Enforce selection_limit when turning ON is_selected
      const limit =
        gallery.selection_limit !== null && gallery.selection_limit !== undefined
          ? Number(gallery.selection_limit)
          : null;
      const wasSelected = existing ? Number(existing.is_selected) === 1 : false;

      if (limit !== null && nextSelected === 1 && !wasSelected) {
        const countRow = await db.queryOne<{ cnt: number }>(
          'SELECT COUNT(*) AS cnt FROM proofing_selections WHERE gallery_id = ? AND is_selected = 1',
          [galleryId]
        );
        const currentSelected = Number(countRow?.cnt || 0);
        if (currentSelected >= limit) {
          res.status(400).json({
            error: `Selection limit reached (${limit} photos). Unselect a photo before choosing another.`,
          });
          return;
        }
      }

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      if (existing) {
        await db.execute(
          'UPDATE proofing_selections SET is_favorite = ?, is_selected = ?, updated_at = ? WHERE id = ?',
          [nextFavorite, nextSelected, nowStr, Number(existing.id)]
        );
      } else {
        await db.execute(
          `INSERT INTO proofing_selections (gallery_id, media_item_id, is_favorite, is_selected, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
          [galleryId, mediaItemId, nextFavorite, nextSelected, nowStr]
        );
      }

      res.json({
        mediaItemId,
        isFavorite: Boolean(nextFavorite),
        isSelected: Boolean(nextSelected),
      });
    } catch (err) {
      console.error('POST /api/client-gallery/:slug/select error:', err);
      res.status(500).json({ error: 'Failed to save selection.' });
    }
  });

  // Client: Submit Final Selection
  app.post('/api/client-gallery/:slug/submit-selection', async (req, res) => {
    try {
      const verified = await loadGalleryBySlugAndVerifyAccess(db, req, res);
      if (!verified) return;
      const { gallery } = verified;
      const galleryId = Number(gallery.id);

      if (String(gallery.selection_status) === 'locked') {
        res.status(403).json({ error: 'Selection is already locked by the studio.' });
        return;
      }

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      await db.execute(
        'UPDATE private_galleries SET selection_status = ?, updated_at = ? WHERE id = ?',
        ['submitted', nowStr, galleryId]
      );

      await createStudioNotification(db, {
        eventType: 'proofing_submitted',
        title: `Client Proofing Submitted — ${String(gallery.client_name || gallery.access_slug)}`,
        message: `Client ${String(gallery.client_name || '')} finalized their photo selections for gallery "${String(gallery.access_slug || '')}". Ready for studio review.`,
      });

      res.json({ ok: true, selectionStatus: 'submitted' });
    } catch (err) {
      console.error('POST /api/client-gallery/:slug/submit-selection error:', err);
      res.status(500).json({ error: 'Failed to submit selection.' });
    }
  });

  // Client: Add Editing Comment on a Photo
  app.post('/api/client-gallery/:slug/comments', async (req, res) => {
    try {
      const verified = await loadGalleryBySlugAndVerifyAccess(db, req, res);
      if (!verified) return;
      const { gallery } = verified;
      const galleryId = Number(gallery.id);
      const albumId = Number(gallery.album_id);

      const mediaItemId = Number(req.body?.mediaItemId ?? req.body?.media_item_id);
      const commentText = sanitizeString(req.body?.commentText ?? req.body?.comment_text, 1200);
      const authorName =
        sanitizeString(req.body?.authorName ?? req.body?.author_name, 120) ||
        String(gallery.client_name);

      if (!Number.isInteger(mediaItemId) || mediaItemId <= 0) {
        res.status(400).json({ error: 'Invalid photo ID.' });
        return;
      }
      if (!commentText || commentText.length < 2) {
        res.status(400).json({ error: 'Please write an editing instruction or comment.' });
        return;
      }

      const belongs = await db.queryOne<{ id: number }>(
        'SELECT id FROM media_items WHERE id = ? AND album_id = ? LIMIT 1',
        [mediaItemId, albumId]
      );
      if (!belongs) {
        res.status(404).json({ error: 'Photo does not belong to this gallery.' });
        return;
      }

      const ins = await db.execute(
        `INSERT INTO proofing_comments (gallery_id, media_item_id, author_type, author_name, comment_text, is_resolved)
         VALUES (?, ?, 'client', ?, ?, 0)`,
        [galleryId, mediaItemId, authorName, commentText]
      );

      res.status(201).json({
        comment: {
          id: Number(ins.insertId),
          authorType: 'client',
          authorName,
          commentText,
          isResolved: false,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (err) {
      console.error('POST /api/client-gallery/:slug/comments error:', err);
      res.status(500).json({ error: 'Failed to post comment.' });
    }
  });

  // Client: Controlled Single-Photo Download
  app.get('/api/client-gallery/:slug/download/:mediaId', async (req, res) => {
    try {
      const verified = await loadGalleryBySlugAndVerifyAccess(db, req, res);
      if (!verified) return;
      const { gallery } = verified;
      const albumId = Number(gallery.album_id);

      const perm = String(gallery.download_permission) as DownloadPermission;
      const paymentCleared = Boolean(gallery.payment_cleared);

      if (perm === 'none') {
        res.status(403).json({ error: 'Downloads are disabled for this proofing gallery.' });
        return;
      }
      if (perm === 'full_res_zip' && !paymentCleared) {
        res.status(403).json({
          error: 'Full-resolution downloads unlock automatically once final payment is cleared.',
        });
        return;
      }

      const mediaId = Number(req.params.mediaId);
      if (!Number.isInteger(mediaId) || mediaId <= 0) {
        res.status(400).json({ error: 'Invalid photo ID.' });
        return;
      }

      const media = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE id = ? AND album_id = ? LIMIT 1',
        [mediaId, albumId]
      );
      if (!media) {
        res.status(404).json({ error: 'Photo not found.' });
        return;
      }

      const targetUrl = perm === 'full_res_zip' ? String(media.large_url) : String(media.medium_url);
      const resolvedPath =
        resolveReadableMediaPath(targetUrl) || (await ensureLocalUploadFromBlob(targetUrl));
      if (!resolvedPath) {
        res.status(404).json({ error: 'Image file is unavailable on storage.' });
        return;
      }

      const origName = safeDownloadFilename(String(media.original_filename || `photo-${mediaId}`));

      if (perm === 'low_res_watermarked') {
        if (Boolean(media.is_watermarked)) {
          res.setHeader('Content-Disposition', `attachment; filename="watermarked-${origName}"`);
          res.sendFile(resolvedPath);
          return;
        }
        const wmConfig = await getWatermarkConfig(db);
        const rendered = await renderWatermarkedDownloadBuffer(resolvedPath, wmConfig);
        const stem = origName.replace(/\.[^.]+$/, '');
        res.setHeader('Content-Type', rendered.contentType);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="preview-${stem}${rendered.extension}"`
        );
        res.send(rendered.buffer);
        return;
      }

      // Full-res single download (perm === 'full_res_zip' && paymentCleared === true)
      res.setHeader('Content-Disposition', `attachment; filename="${origName}"`);
      res.sendFile(resolvedPath);
    } catch (err) {
      console.error('GET /api/client-gallery/:slug/download/:mediaId error:', err);
      res.status(500).json({ error: 'Failed to prepare photo download.' });
    }
  });

  // Client: Full-Resolution ZIP Stream (strictly requires full_res_zip AND payment_cleared)
  app.get('/api/client-gallery/:slug/download-zip', async (req, res) => {
    try {
      const verified = await loadGalleryBySlugAndVerifyAccess(db, req, res);
      if (!verified) return;
      const { gallery, album } = verified;
      const albumId = Number(gallery.album_id);

      const perm = String(gallery.download_permission) as DownloadPermission;
      const paymentCleared = Boolean(gallery.payment_cleared);

      if (perm !== 'full_res_zip' || !paymentCleared) {
        res.status(403).json({
          error:
            perm !== 'full_res_zip'
              ? 'Full-resolution ZIP download is not enabled for this gallery.'
              : 'Full-resolution ZIP download is locked until final payment is cleared.',
        });
        return;
      }

      const mediaRows = await db.query<Record<string, unknown>>(
        "SELECT id, original_filename, large_url FROM media_items WHERE album_id = ? AND type = 'image' ORDER BY sort_order ASC, id ASC",
        [albumId]
      );

      const filesToPack: Array<{ filePath: string; entryName: string }> = [];
      const usedNames = new Set<string>();

      for (let i = 0; i < mediaRows.length; i++) {
        const m = mediaRows[i];
        const largeUrl = String(m.large_url || '');
        // Confine strictly to uploads/ (or bundled demo images if testing with a seeded album)
        const resolved =
          resolveReadableMediaPath(largeUrl) || (await ensureLocalUploadFromBlob(largeUrl));
        if (!resolved) continue;

        const ext = path.extname(resolved) || '.webp';
        const baseName = safeDownloadFilename(
          String(m.original_filename || `PK-${String(i + 1).padStart(3, '0')}${ext}`),
          ext
        );
        const stem = baseName.replace(/\.[^.]+$/, '');
        let entryName = `${stem}${ext}`;
        let dup = 1;
        while (usedNames.has(entryName)) {
          entryName = `${stem}-${dup}${ext}`;
          dup += 1;
        }
        usedNames.add(entryName);
        filesToPack.push({ filePath: resolved, entryName });
      }

      if (filesToPack.length === 0) {
        res.status(404).json({ error: 'No downloadable full-resolution photos found in this album.' });
        return;
      }

      const zipSlug = slugify(String(album.title || gallery.access_slug));
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="PK-Photography-${zipSlug}.zip"`);

      const archive = createZipArchive({ zlib: { level: 6 } });
      archive.on('error', (archiveErr: Error) => {
        console.error('[ZIP Stream] archive error:', archiveErr);
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed to generate ZIP archive.' });
        } else {
          res.end();
        }
      });

      archive.pipe(res);
      for (const entry of filesToPack) {
        archive.file(entry.filePath, { name: entry.entryName });
      }
      await archive.finalize();
    } catch (err) {
      console.error('GET /api/client-gallery/:slug/download-zip error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to stream ZIP download.' });
      }
    }
  });
}
