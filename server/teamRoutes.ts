import type { Express } from 'express';
import multer from 'multer';
import { requireAuth, requireRole } from './auth.ts';
import type { DbClient } from './db.ts';
import {
  isAllowedImageFilename,
  isAllowedImageMime,
  processTeamPortrait,
  safeDeleteUploadUrl,
} from './mediaProcessor.ts';
import { uploadRateLimiter } from './security.ts';

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function normalizeOptionalHttpUrl(
  value: unknown,
  fieldLabel: string
): { value: string | null; error?: string } {
  if (value === null || value === undefined) return { value: null };
  const raw = typeof value === 'string' ? value.trim().slice(0, 400) : '';
  if (!raw) return { value: null };
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { value: null, error: `${fieldLabel} must start with https:// or http://` };
    }
    return { value: parsed.toString() };
  } catch {
    return { value: null, error: `${fieldLabel} must be a valid https:// or http:// URL.` };
  }
}

function normalizeGroupType(value: unknown): 'founder' | 'member' {
  return value === 'founder' ? 'founder' : 'member';
}

function nowTimestamp(): string {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function mapTeamRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    role: String(row.role || ''),
    groupType: row.group_type === 'founder' ? ('founder' as const) : ('member' as const),
    photoUrl: row.photo_url ? String(row.photo_url) : null,
    facebookUrl: row.facebook_url ? String(row.facebook_url) : null,
    instagramUrl: row.instagram_url ? String(row.instagram_url) : null,
    bio: row.bio ? String(row.bio) : '',
    sortOrder: Number(row.sort_order || 0),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

const portraitUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max per portrait
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (isAllowedImageMime(file.mimetype) && isAllowedImageFilename(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, WebP, or AVIF image files are allowed.'));
    }
  },
});

export function registerTeamRoutes(app: Express, db: DbClient): void {
  // ---------------- PUBLIC: ACTIVE TEAM & FOUNDING MEMBERS ----------------
  app.get('/api/team-members', async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM team_members WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
      );
      const members = rows.map(mapTeamRow);
      res.json({ members });
    } catch (err) {
      console.error('GET /api/team-members error:', err);
      res.status(500).json({ error: 'Failed to load team members.' });
    }
  });

  // ---------------- ADMIN: LIST ALL TEAM MEMBERS ----------------
  app.get(
    '/api/admin/team-members',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (_req, res) => {
      try {
        const rows = await db.query<Record<string, unknown>>(
          'SELECT * FROM team_members ORDER BY sort_order ASC, id ASC'
        );
        res.json({ members: rows.map(mapTeamRow) });
      } catch (err) {
        console.error('GET /api/admin/team-members error:', err);
        res.status(500).json({ error: 'Failed to load team members.' });
      }
    }
  );

  // ---------------- ADMIN: CREATE TEAM MEMBER ----------------
  app.post(
    '/api/admin/team-members',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req, res) => {
      try {
        const body = req.body ?? {};
        const name = sanitizeString(body.name, 160);
        const role = sanitizeString(body.role, 160);
        const groupType = normalizeGroupType(body.groupType ?? body.group_type);
        const bio = sanitizeString(body.bio, 1200);
        const isActive = body.isActive === undefined && body.is_active === undefined
          ? 1
          : Boolean(body.isActive ?? body.is_active)
          ? 1
          : 0;

        if (!name || name.length < 2) {
          res.status(400).json({ error: 'Member name is required.' });
          return;
        }
        if (!role || role.length < 2) {
          res.status(400).json({ error: 'Member role is required.' });
          return;
        }

        const fb = normalizeOptionalHttpUrl(body.facebookUrl ?? body.facebook_url, 'Facebook URL');
        if (fb.error) {
          res.status(400).json({ error: fb.error });
          return;
        }

        const ig = normalizeOptionalHttpUrl(body.instagramUrl ?? body.instagram_url, 'Instagram URL');
        if (ig.error) {
          res.status(400).json({ error: ig.error });
          return;
        }

        let sortOrder = Number(body.sortOrder ?? body.sort_order);
        if (!Number.isFinite(sortOrder) || sortOrder < 0) {
          const maxRow = await db.queryOne<{ maxOrder: number }>(
            'SELECT COALESCE(MAX(sort_order), 0) AS maxOrder FROM team_members WHERE group_type = ?',
            [groupType]
          );
          sortOrder = Number(maxRow?.maxOrder || 0) + 1;
        }

        const now = nowTimestamp();
        const result = await db.execute(
          `INSERT INTO team_members
            (name, role, group_type, photo_url, facebook_url, instagram_url, bio, sort_order, is_active, updated_at)
           VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`,
          [name, role, groupType, fb.value, ig.value, bio, sortOrder, isActive, now]
        );

        const created = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM team_members WHERE id = ? LIMIT 1',
          [Number(result.insertId || 0)]
        );

        res.status(201).json({
          member: created ? mapTeamRow(created) : null,
        });
      } catch (err) {
        console.error('POST /api/admin/team-members error:', err);
        res.status(500).json({ error: 'Failed to create team member.' });
      }
    }
  );

  // ---------------- ADMIN: UPDATE TEAM MEMBER ----------------
  app.put(
    '/api/admin/team-members/:id',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid team member ID.' });
          return;
        }

        const existing = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM team_members WHERE id = ? LIMIT 1',
          [id]
        );
        if (!existing) {
          res.status(404).json({ error: 'Team member not found.' });
          return;
        }

        const body = req.body ?? {};
        const name =
          body.name !== undefined ? sanitizeString(body.name, 160) : String(existing.name || '');
        const role =
          body.role !== undefined ? sanitizeString(body.role, 160) : String(existing.role || '');
        const groupType =
          body.groupType !== undefined || body.group_type !== undefined
            ? normalizeGroupType(body.groupType ?? body.group_type)
            : existing.group_type === 'founder'
            ? 'founder'
            : 'member';
        const bio =
          body.bio !== undefined
            ? sanitizeString(body.bio, 1200)
            : existing.bio
            ? String(existing.bio)
            : '';

        if (!name || name.length < 2) {
          res.status(400).json({ error: 'Member name is required.' });
          return;
        }
        if (!role || role.length < 2) {
          res.status(400).json({ error: 'Member role is required.' });
          return;
        }

        let facebookUrl = existing.facebook_url ? String(existing.facebook_url) : null;
        if (body.facebookUrl !== undefined || body.facebook_url !== undefined) {
          const fb = normalizeOptionalHttpUrl(body.facebookUrl ?? body.facebook_url, 'Facebook URL');
          if (fb.error) {
            res.status(400).json({ error: fb.error });
            return;
          }
          facebookUrl = fb.value;
        }

        let instagramUrl = existing.instagram_url ? String(existing.instagram_url) : null;
        if (body.instagramUrl !== undefined || body.instagram_url !== undefined) {
          const ig = normalizeOptionalHttpUrl(
            body.instagramUrl ?? body.instagram_url,
            'Instagram URL'
          );
          if (ig.error) {
            res.status(400).json({ error: ig.error });
            return;
          }
          instagramUrl = ig.value;
        }

        let photoUrl = existing.photo_url ? String(existing.photo_url) : null;
        if (body.clearPhoto === true) {
          if (photoUrl) {
            safeDeleteUploadUrl(photoUrl);
          }
          photoUrl = null;
        }

        const isActive =
          body.isActive !== undefined || body.is_active !== undefined
            ? Boolean(body.isActive ?? body.is_active)
              ? 1
              : 0
            : Number(existing.is_active ? 1 : 0);

        const sortOrder =
          body.sortOrder !== undefined || body.sort_order !== undefined
            ? Math.max(0, Number(body.sortOrder ?? body.sort_order) || 0)
            : Number(existing.sort_order || 0);

        const now = nowTimestamp();
        await db.execute(
          `UPDATE team_members
           SET name = ?, role = ?, group_type = ?, photo_url = ?, facebook_url = ?, instagram_url = ?,
               bio = ?, sort_order = ?, is_active = ?, updated_at = ?
           WHERE id = ?`,
          [
            name,
            role,
            groupType,
            photoUrl,
            facebookUrl,
            instagramUrl,
            bio,
            sortOrder,
            isActive,
            now,
            id,
          ]
        );

        const updated = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM team_members WHERE id = ? LIMIT 1',
          [id]
        );

        res.json({ member: updated ? mapTeamRow(updated) : null });
      } catch (err) {
        console.error('PUT /api/admin/team-members/:id error:', err);
        res.status(500).json({ error: 'Failed to update team member.' });
      }
    }
  );

  // ---------------- ADMIN: UPLOAD PORTRAIT PHOTO ----------------
  app.post(
    '/api/admin/team-members/:id/photo',
    uploadRateLimiter,
    requireAuth,
    requireRole('super_admin', 'editor'),
    (req, res, next) => {
      portraitUpload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid file upload.' });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid team member ID.' });
          return;
        }

        const existing = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM team_members WHERE id = ? LIMIT 1',
          [id]
        );
        if (!existing) {
          res.status(404).json({ error: 'Team member not found.' });
          return;
        }

        const file = req.file;
        if (!file || !file.buffer || file.buffer.length === 0) {
          res.status(400).json({ error: 'Please select an image file to upload.' });
          return;
        }

        const newPhotoUrl = await processTeamPortrait(
          file.buffer,
          file.mimetype,
          file.originalname
        );
        const oldPhotoUrl = existing.photo_url ? String(existing.photo_url) : null;

        const now = nowTimestamp();
        await db.execute(
          'UPDATE team_members SET photo_url = ?, updated_at = ? WHERE id = ?',
          [newPhotoUrl, now, id]
        );

        // Safely delete previous uploaded portrait (strictly confined under uploads/)
        if (oldPhotoUrl && oldPhotoUrl !== newPhotoUrl) {
          safeDeleteUploadUrl(oldPhotoUrl);
        }

        const updated = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM team_members WHERE id = ? LIMIT 1',
          [id]
        );

        res.json({
          photoUrl: newPhotoUrl,
          member: updated ? mapTeamRow(updated) : null,
        });
      } catch (err) {
        console.error('POST /api/admin/team-members/:id/photo error:', err);
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Failed to process and upload portrait photo.';
        res.status(400).json({ error: message });
      }
    }
  );

  // ---------------- ADMIN: REORDER TEAM MEMBERS ----------------
  app.post(
    '/api/admin/team-members/reorder',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req, res) => {
      try {
        const items = Array.isArray(req.body?.items) ? req.body.items : [];
        if (items.length === 0) {
          res.status(400).json({ error: 'Reorder items array is required.' });
          return;
        }

        const now = nowTimestamp();
        for (const item of items) {
          const id = Number(item?.id);
          const sortOrder = Number(item?.sort_order ?? item?.sortOrder);
          if (Number.isInteger(id) && id > 0 && Number.isFinite(sortOrder)) {
            await db.execute(
              'UPDATE team_members SET sort_order = ?, updated_at = ? WHERE id = ?',
              [Math.max(0, Math.round(sortOrder)), now, id]
            );
          }
        }

        res.json({ ok: true });
      } catch (err) {
        console.error('POST /api/admin/team-members/reorder error:', err);
        res.status(500).json({ error: 'Failed to save team display order.' });
      }
    }
  );

  // ---------------- ADMIN: PERMANENTLY DELETE TEAM MEMBER ----------------
  app.delete(
    '/api/admin/team-members/:id',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid team member ID.' });
          return;
        }

        const existing = await db.queryOne<{ id: number; photo_url: string | null }>(
          'SELECT id, photo_url FROM team_members WHERE id = ? LIMIT 1',
          [id]
        );
        if (!existing) {
          res.status(404).json({ error: 'Team member not found.' });
          return;
        }

        await db.execute('DELETE FROM team_members WHERE id = ?', [id]);
        if (existing.photo_url) {
          safeDeleteUploadUrl(existing.photo_url);
        }

        res.json({ ok: true, deletedId: id });
      } catch (err) {
        console.error('DELETE /api/admin/team-members/:id error:', err);
        res.status(500).json({ error: 'Failed to delete team member.' });
      }
    }
  );
}
