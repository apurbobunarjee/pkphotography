import type { Express, Request, Response } from 'express';
import multer from 'multer';
import { requireAuth, requireRole } from './auth.ts';
import type { DbClient } from './db.ts';
import {
  deleteMediaFiles,
  isAllowedAudioVideoFilename,
  isAllowedAudioVideoMime,
  isAllowedImageFilename,
  isAllowedImageMime,
  MAX_AV_UPLOAD_BYTES,
  MediaBlobPersistenceError,
  processUploadedImage,
  processUploadedVideoOrAudio,
  safeDeleteUploadUrl,
  saveWatermarkLogo,
  type WatermarkConfig,
  type WatermarkPosition,
} from './mediaProcessor.ts';
import { uploadRateLimiter } from './security.ts';

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

/**
 * Normalizes a stored database parent_album_id (treating NULL, undefined, 0, or invalid values as null).
 */
function normalizeDbParentId(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Parses an incoming optional parentAlbumId from request bodies.
 * Empty markers (null, undefined, "", 0, "0", "null", "undefined", "none") clear the parent to top-level (null).
 * Positive integers are returned as valid candidates; anything else is marked invalid.
 */
function parseOptionalParentId(raw: unknown): {
  isEmpty: boolean;
  value: number | null;
  isInvalid: boolean;
} {
  if (raw === null || raw === undefined || raw === 0) {
    return { isEmpty: true, value: null, isInvalid: false };
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toLowerCase();
    if (!trimmed || trimmed === '0' || trimmed === 'null' || trimmed === 'undefined' || trimmed === 'none') {
      return { isEmpty: true, value: null, isInvalid: false };
    }
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    return { isEmpty: false, value: null, isInvalid: true };
  }
  return { isEmpty: false, value: n, isInvalid: false };
}

function slugify(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `item-${Date.now()}`;
}

function isSafeLinkUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  if (url.startsWith('tel:') || url.startsWith('mailto:')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeVideoEmbedUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return `https://www.youtube.com/embed/${v}`;
      }
      if (parsed.pathname.startsWith('/embed/')) {
        return `https://www.youtube.com${parsed.pathname}`;
      }
    }
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return `https://www.youtube.com/embed/${id}`;
      }
    }
    if (host.includes('vimeo.com')) {
      const match = parsed.pathname.match(/\/(\d+)/);
      if (match) {
        return `https://player.vimeo.com/video/${match[1]}`;
      }
    }
    return trimmed;
  } catch {
    return null;
  }
}

function safeParseExif(raw: unknown): Record<string, string> | null {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        out[k.slice(0, 40)] = v.trim().slice(0, 120);
      }
    }
    return Object.keys(out).length > 0 ? out : null;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return safeParseExif(parsed);
    } catch {
      return null;
    }
  }
  return null;
}

const uploadBatch = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AV_UPLOAD_BYTES, // 25MB images, up to 50MB direct video/audio
    files: 100, // up to 100 files per bulk request
  },
  fileFilter: (_req, file, cb) => {
    const isImg = isAllowedImageMime(file.mimetype) && isAllowedImageFilename(file.originalname);
    const isAv =
      isAllowedAudioVideoMime(file.mimetype) && isAllowedAudioVideoFilename(file.originalname);
    if (isImg || isAv) {
      cb(null, true);
    } else {
      cb(
        new Error(
          'Only JPG, PNG, WebP, AVIF images, MP4/WebM videos, and MP3/WAV audio files are allowed.'
        )
      );
    }
  },
});

const uploadSingle = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (isAllowedImageMime(file.mimetype) && isAllowedImageFilename(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WebP, and AVIF images are allowed.'));
    }
  },
});

async function getWatermarkConfig(db: DbClient): Promise<WatermarkConfig> {
  const row = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM watermark_settings ORDER BY id ASC LIMIT 1'
  );
  if (!row) {
    return {
      enabled: false,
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

function mapCategoryRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    name: String(row.name),
    nameBn: String(row.name_bn || ''),
    slug: String(row.slug),
    parentId: row.parent_id !== null && row.parent_id !== undefined ? Number(row.parent_id) : null,
    type: row.type === 'film' ? 'film' : 'photo',
    description: String(row.description || ''),
    sortOrder: Number(row.sort_order || 0),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at || ''),
  };
}

function mapMediaRow(row: Record<string, unknown>) {
  const rawType = String(row.type || 'image');
  const mediaType = rawType === 'video' ? 'video' : rawType === 'audio' ? 'audio' : 'image';
  return {
    id: Number(row.id),
    albumId: row.album_id !== null && row.album_id !== undefined ? Number(row.album_id) : null,
    type: mediaType,
    originalFilename: String(row.original_filename || ''),
    thumbUrl: String(row.thumb_url || ''),
    mediumUrl: String(row.medium_url || ''),
    largeUrl: String(row.large_url || ''),
    videoEmbedUrl: row.video_embed_url ? String(row.video_embed_url) : null,
    mimeType: row.mime_type ? String(row.mime_type) : null,
    fileSizeBytes:
      row.file_size_bytes !== null && row.file_size_bytes !== undefined
        ? Number(row.file_size_bytes)
        : null,
    altText: String(row.alt_text || ''),
    title: String(row.title || ''),
    description: String(row.description || ''),
    exif: safeParseExif(row.exif_json),
    isWatermarked: Boolean(row.is_watermarked),
    sortOrder: Number(row.sort_order || 0),
    createdAt: String(row.created_at || ''),
  };
}

function mapHeroRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    mediaItemId:
      row.media_item_id !== null && row.media_item_id !== undefined
        ? Number(row.media_item_id)
        : null,
    imageUrl: String(row.image_url),
    subtitle: String(row.subtitle || ''),
    title: String(row.title || ''),
    ctaText: String(row.cta_text || ''),
    ctaLink: String(row.cta_link || ''),
    sortOrder: Number(row.sort_order || 0),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at || ''),
  };
}

interface HydratedAlbumDto {
  id: number;
  title: string;
  titleBn: string;
  slug: string;
  parentAlbumId: number | null;
  categoryId: number | null;
  categoryName: string;
  categoryNameBn: string;
  categorySlug: string;
  categoryType: 'photo' | 'film';
  coverImageId: number | null;
  coverThumbUrl: string;
  coverMediumUrl: string;
  coverLargeUrl: string;
  eventDate: string;
  location: string;
  description: string;
  isFeatured: boolean;
  isPublished: boolean;
  sortOrder: number;
  viewCount: number;
  mediaCount: number;
  subAlbumCount: number;
  subAlbums: HydratedAlbumDto[];
  previewMedia: ReturnType<typeof mapMediaRow>[];
  createdAt: string;
}

async function fetchHydratedAlbums(
  db: DbClient,
  options: {
    onlyPublished?: boolean;
    featuredOnly?: boolean;
    topLevelOnly?: boolean;
    categorySlug?: string;
    typeFilter?: 'photo' | 'film' | '';
  } = {}
): Promise<HydratedAlbumDto[]> {
  const categories = (
    await db.query<Record<string, unknown>>(
      'SELECT * FROM categories ORDER BY sort_order ASC, id ASC'
    )
  ).map(mapCategoryRow);

  const catById = new Map(categories.map((c) => [c.id, c]));

  // Determine allowed category IDs if filtering by category slug (including child sub-categories)
  let allowedCategoryIds: Set<number> | null = null;
  if (options.categorySlug) {
    const matched = categories.find((c) => c.slug === options.categorySlug);
    if (!matched) {
      return [];
    }
    allowedCategoryIds = new Set<number>([matched.id]);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const c of categories) {
        if (c.parentId && allowedCategoryIds.has(c.parentId) && !allowedCategoryIds.has(c.id)) {
          allowedCategoryIds.add(c.id);
          expanded = true;
        }
      }
    }
  }

  const allAlbumRows = await db.query<Record<string, unknown>>(
    options.onlyPublished
      ? 'SELECT * FROM albums WHERE is_published = 1 ORDER BY sort_order ASC, id ASC'
      : 'SELECT * FROM albums ORDER BY sort_order ASC, id ASC'
  );

  const mediaRows = await db.query<Record<string, unknown>>(
    'SELECT * FROM media_items ORDER BY sort_order ASC, id ASC'
  );
  const mediaByAlbum = new Map<number, ReturnType<typeof mapMediaRow>[]>();
  const mediaById = new Map<number, ReturnType<typeof mapMediaRow>>();

  for (const row of mediaRows) {
    const item = mapMediaRow(row);
    mediaById.set(item.id, item);
    if (item.albumId !== null) {
      const list = mediaByAlbum.get(item.albumId) || [];
      list.push(item);
      mediaByAlbum.set(item.albumId, list);
    }
  }

  // First hydrate every row so parent albums can attach their child subAlbums cleanly
  const byId = new Map<number, HydratedAlbumDto>();
  const orderedAll: HydratedAlbumDto[] = [];

  for (const row of allAlbumRows) {
    const id = Number(row.id);
    const rawParentId = normalizeDbParentId(row.parent_album_id);
    const parentAlbumId = rawParentId !== null && rawParentId !== id ? rawParentId : null;
    const categoryId =
      row.category_id !== null && row.category_id !== undefined && Number(row.category_id) > 0
        ? Number(row.category_id)
        : null;
    const category = categoryId ? catById.get(categoryId) || null : null;
    const items = mediaByAlbum.get(id) || [];
    const coverImageId =
      row.cover_image_id !== null && row.cover_image_id !== undefined
        ? Number(row.cover_image_id)
        : null;
    const coverMedia = (coverImageId ? mediaById.get(coverImageId) : null) || items[0] || null;

    const dto: HydratedAlbumDto = {
      id,
      title: String(row.title),
      titleBn: String(row.title_bn || ''),
      slug: String(row.slug),
      parentAlbumId,
      categoryId,
      categoryName: category?.name || 'Uncategorized',
      categoryNameBn: category?.nameBn || '',
      categorySlug: category?.slug || '',
      categoryType: category?.type === 'film' ? 'film' : 'photo',
      coverImageId,
      coverThumbUrl: coverMedia?.thumbUrl || '',
      coverMediumUrl: coverMedia?.mediumUrl || '',
      coverLargeUrl: coverMedia?.largeUrl || '',
      eventDate: String(row.event_date || ''),
      location: String(row.location || ''),
      description: String(row.description || ''),
      isFeatured: Boolean(row.is_featured),
      isPublished: Boolean(row.is_published),
      sortOrder: Number(row.sort_order || 0),
      viewCount: Number(row.view_count || 0),
      mediaCount: items.length,
      subAlbumCount: 0,
      subAlbums: [],
      previewMedia: items.slice(0, 6),
      createdAt: String(row.created_at || ''),
    };

    byId.set(id, dto);
    orderedAll.push(dto);
  }

  // Attach children onto parent albums
  for (const dto of orderedAll) {
    if (dto.parentAlbumId !== null) {
      const parent = byId.get(dto.parentAlbumId);
      if (parent) {
        parent.subAlbums.push(dto);
        parent.subAlbumCount = parent.subAlbums.length;
      }
    }
  }

  // If a parent story has no direct cover image yet, fallback to its first sub-album cover
  for (const dto of orderedAll) {
    if (!dto.coverThumbUrl && dto.subAlbums.length > 0) {
      const subWithCover = dto.subAlbums.find((s) => s.coverMediumUrl || s.coverThumbUrl);
      if (subWithCover) {
        dto.coverThumbUrl = subWithCover.coverThumbUrl;
        dto.coverMediumUrl = subWithCover.coverMediumUrl;
        dto.coverLargeUrl = subWithCover.coverLargeUrl;
      }
    }
  }

  // Apply requested filters
  return orderedAll.filter((dto) => {
    if (options.topLevelOnly && dto.parentAlbumId !== null) return false;
    if (options.featuredOnly && !dto.isFeatured) return false;
    if (allowedCategoryIds && (!dto.categoryId || !allowedCategoryIds.has(dto.categoryId))) {
      return false;
    }
    if (options.typeFilter && dto.categoryType !== options.typeFilter) {
      return false;
    }
    return true;
  });
}

function makePlaceholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

/**
 * Permanently deletes one or more albums, recursively cascading to all child sub-albums,
 * their media_items, private proofing references, and local files inside `/uploads/`.
 */
async function permanentlyDeleteAlbums(
  db: DbClient,
  rawIds: number[]
): Promise<{ deletedAlbumIds: number[]; deletedMediaCount: number }> {
  const initialIds = Array.from(
    new Set(rawIds.map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0))
  );
  if (initialIds.length === 0) {
    return { deletedAlbumIds: [], deletedMediaCount: 0 };
  }

  // Expand to include all nested child sub-albums
  const allAlbumIds = new Set<number>(initialIds);
  let frontier = [...initialIds];
  let depthGuard = 0;
  while (frontier.length > 0 && depthGuard < 10) {
    depthGuard += 1;
    const childRows = await db.query<{ id: number }>(
      `SELECT id FROM albums WHERE parent_album_id IN (${makePlaceholders(frontier.length)})`,
      frontier
    );
    const nextFrontier: number[] = [];
    for (const row of childRows) {
      const cid = Number(row.id);
      if (!allAlbumIds.has(cid)) {
        allAlbumIds.add(cid);
        nextFrontier.push(cid);
      }
    }
    frontier = nextFrontier;
  }

  const albumIdList = Array.from(allAlbumIds);
  const albumPh = makePlaceholders(albumIdList.length);

  // Collect all media items for disk cleanup & FK detaching
  const mediaRows = await db.query<Record<string, unknown>>(
    `SELECT id, thumb_url, medium_url, large_url FROM media_items WHERE album_id IN (${albumPh})`,
    albumIdList
  );

  for (const row of mediaRows) {
    deleteMediaFiles({
      thumbUrl: String(row.thumb_url || ''),
      mediumUrl: String(row.medium_url || ''),
      largeUrl: String(row.large_url || ''),
    });
  }

  const mediaIds = mediaRows.map((r) => Number(r.id)).filter((id) => Number.isInteger(id) && id > 0);
  if (mediaIds.length > 0) {
    const mediaPh = makePlaceholders(mediaIds.length);
    await db.execute(
      `UPDATE store_products SET media_item_id = NULL WHERE media_item_id IN (${mediaPh})`,
      mediaIds
    );
    await db.execute(
      `UPDATE hero_slides SET media_item_id = NULL WHERE media_item_id IN (${mediaPh})`,
      mediaIds
    );
    await db.execute(
      `DELETE FROM proofing_comments WHERE media_item_id IN (${mediaPh})`,
      mediaIds
    );
    await db.execute(
      `DELETE FROM proofing_selections WHERE media_item_id IN (${mediaPh})`,
      mediaIds
    );
  }

  // Clean up private_galleries referencing deleted albums
  const pgRows = await db.query<{ id: number }>(
    `SELECT id FROM private_galleries WHERE album_id IN (${albumPh})`,
    albumIdList
  );
  const pgIds = pgRows.map((r) => Number(r.id)).filter((id) => Number.isInteger(id) && id > 0);
  if (pgIds.length > 0) {
    const pgPh = makePlaceholders(pgIds.length);
    await db.execute(`DELETE FROM proofing_comments WHERE gallery_id IN (${pgPh})`, pgIds);
    await db.execute(`DELETE FROM proofing_selections WHERE gallery_id IN (${pgPh})`, pgIds);
    await db.execute(`DELETE FROM private_galleries WHERE id IN (${pgPh})`, pgIds);
  }

  // Detach cover references, remove media_items, remove child sub-albums first, then parent albums
  await db.execute(`UPDATE albums SET cover_image_id = NULL WHERE id IN (${albumPh})`, albumIdList);
  await db.execute(`DELETE FROM media_items WHERE album_id IN (${albumPh})`, albumIdList);
  await db.execute(`DELETE FROM albums WHERE parent_album_id IN (${albumPh})`, albumIdList);
  await db.execute(`DELETE FROM albums WHERE id IN (${albumPh})`, albumIdList);

  return {
    deletedAlbumIds: albumIdList,
    deletedMediaCount: mediaIds.length,
  };
}

export function registerPortfolioRoutes(app: Express, db: DbClient): void {
  /* ---------------- CATEGORIES ---------------- */
  app.get('/api/categories', async (req, res) => {
    try {
      const type = sanitizeString(req.query.type, 20);
      const rows =
        type === 'photo' || type === 'film'
          ? await db.query<Record<string, unknown>>(
              'SELECT * FROM categories WHERE type = ? ORDER BY sort_order ASC, id ASC',
              [type]
            )
          : await db.query<Record<string, unknown>>(
              'SELECT * FROM categories ORDER BY sort_order ASC, id ASC'
            );

      const albumCounts = await db.query<{ category_id: number; cnt: number }>(
        'SELECT category_id, COUNT(*) as cnt FROM albums WHERE category_id IS NOT NULL GROUP BY category_id'
      );
      const countMap = new Map(albumCounts.map((r) => [Number(r.category_id), Number(r.cnt)]));

      const categories = rows.map((row) => ({
        ...mapCategoryRow(row),
        albumCount: countMap.get(Number(row.id)) || 0,
      }));
      res.json({ categories });
    } catch (err) {
      console.error('GET /api/categories error:', err);
      res.status(500).json({ error: 'Failed to load categories.' });
    }
  });

  app.post('/api/admin/categories', requireAuth, async (req, res) => {
    try {
      const name = sanitizeString(req.body?.name, 140);
      const nameBn = sanitizeString(req.body?.nameBn ?? req.body?.name_bn, 180);
      const rawSlug = sanitizeString(req.body?.slug, 140);
      const type = req.body?.type === 'film' ? 'film' : 'photo';
      const description = sanitizeString(req.body?.description, 1000);
      const parentIdRaw = req.body?.parentId ?? req.body?.parent_id;
      const parentId =
        parentIdRaw !== null && parentIdRaw !== undefined && parentIdRaw !== ''
          ? Number(parentIdRaw)
          : null;
      const sortOrder = Number.isFinite(Number(req.body?.sortOrder ?? req.body?.sort_order))
        ? Number(req.body?.sortOrder ?? req.body?.sort_order)
        : 0;
      const isActive = req.body?.isActive === false || req.body?.is_active === 0 ? 0 : 1;

      if (!name || name.length < 2) {
        res.status(400).json({ error: 'Category name is required.' });
        return;
      }

      if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
        res.status(400).json({ error: 'Invalid parent category.' });
        return;
      }

      let slug = slugify(rawSlug || name);
      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM categories WHERE slug = ? LIMIT 1',
        [slug]
      );
      if (existing) {
        slug = `${slug}-${Date.now().toString().slice(-4)}`;
      }

      const result = await db.execute(
        `INSERT INTO categories (name, name_bn, slug, parent_id, type, description, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [name, nameBn, slug, parentId, type, description, sortOrder, isActive]
      );

      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM categories WHERE id = ?',
        [Number(result.insertId)]
      );
      res.status(201).json({ category: created ? mapCategoryRow(created) : null });
    } catch (err) {
      console.error('POST /api/admin/categories error:', err);
      res.status(500).json({ error: 'Failed to create category.' });
    }
  });

  app.put('/api/admin/categories/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid category ID.' });
        return;
      }

      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM categories WHERE id = ?',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Category not found.' });
        return;
      }

      const name = sanitizeString(req.body?.name, 140) || String(existing.name);
      const nameBn =
        req.body?.nameBn !== undefined || req.body?.name_bn !== undefined
          ? sanitizeString(req.body?.nameBn ?? req.body?.name_bn, 180)
          : String(existing.name_bn || '');
      const slug =
        req.body?.slug !== undefined
          ? slugify(sanitizeString(req.body?.slug, 140) || name)
          : String(existing.slug);
      const type =
        req.body?.type === 'film' || req.body?.type === 'photo'
          ? req.body.type
          : String(existing.type);
      const description =
        req.body?.description !== undefined
          ? sanitizeString(req.body?.description, 1000)
          : String(existing.description || '');

      let parentId: number | null =
        existing.parent_id !== null && existing.parent_id !== undefined
          ? Number(existing.parent_id)
          : null;
      if (req.body?.parentId !== undefined || req.body?.parent_id !== undefined) {
        const rawParent = req.body?.parentId ?? req.body?.parent_id;
        parentId =
          rawParent !== null && rawParent !== '' && Number(rawParent) !== id
            ? Number(rawParent)
            : null;
      }

      const sortOrder =
        req.body?.sortOrder !== undefined || req.body?.sort_order !== undefined
          ? Number(req.body?.sortOrder ?? req.body?.sort_order) || 0
          : Number(existing.sort_order || 0);
      const isActive =
        req.body?.isActive !== undefined || req.body?.is_active !== undefined
          ? req.body?.isActive === false || req.body?.is_active === 0
            ? 0
            : 1
          : Number(existing.is_active);

      await db.execute(
        `UPDATE categories
         SET name = ?, name_bn = ?, slug = ?, parent_id = ?, type = ?, description = ?, sort_order = ?, is_active = ?
         WHERE id = ?`,
        [name, nameBn, slug, parentId, type, description, sortOrder, isActive, id]
      );

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM categories WHERE id = ?',
        [id]
      );
      res.json({ category: updated ? mapCategoryRow(updated) : null });
    } catch (err) {
      console.error('PUT /api/admin/categories/:id error:', err);
      res.status(500).json({ error: 'Failed to update category.' });
    }
  });

  app.delete('/api/admin/categories/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid category ID.' });
        return;
      }
      await db.execute('UPDATE categories SET parent_id = NULL WHERE parent_id = ?', [id]);
      await db.execute('UPDATE albums SET category_id = NULL WHERE category_id = ?', [id]);
      await db.execute('DELETE FROM categories WHERE id = ?', [id]);
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/categories/:id error:', err);
      res.status(500).json({ error: 'Failed to delete category.' });
    }
  });

  /* ---------------- ALBUMS ---------------- */
  app.get('/api/albums', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const categorySlug = sanitizeString(req.query.category, 140);
      const featuredOnly = req.query.featured === 'true' || req.query.featured === '1';
      const includeSubAlbums = req.query.includeSubAlbums === 'true' || req.query.includeSubAlbums === '1';
      const typeParam = sanitizeString(req.query.type, 20);
      const typeFilter = typeParam === 'photo' || typeParam === 'film' ? typeParam : '';

      const albums = await fetchHydratedAlbums(db, {
        onlyPublished: true,
        featuredOnly,
        topLevelOnly: !includeSubAlbums,
        categorySlug,
        typeFilter,
      });

      res.json({ albums });
    } catch (err) {
      console.error('GET /api/albums error:', err);
      res.status(500).json({ error: 'Failed to load albums.' });
    }
  });

  app.get('/api/albums/:slug/:subSlug', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const parentSlug = sanitizeString(req.params.slug, 160);
      const subSlug = sanitizeString(req.params.subSlug, 160);

      const parentRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM albums WHERE slug = ? AND is_published = 1 LIMIT 1',
        [parentSlug]
      );
      if (!parentRow) {
        res.status(404).json({ error: 'Story not found.' });
        return;
      }

      const parentId = Number(parentRow.id);
      const subRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM albums WHERE parent_album_id = ? AND (slug = ? OR slug = ?) AND is_published = 1 LIMIT 1',
        [parentId, subSlug, `${parentSlug}-${subSlug}`]
      );
      if (!subRow) {
        res.status(404).json({ error: 'Sub-album not found.' });
        return;
      }

      const subId = Number(subRow.id);
      await db.execute('UPDATE albums SET view_count = view_count + 1 WHERE id = ?', [subId]);

      const category = subRow.category_id
        ? await db.queryOne<Record<string, unknown>>('SELECT * FROM categories WHERE id = ?', [
            Number(subRow.category_id),
          ])
        : null;

      const mediaRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE album_id = ? ORDER BY sort_order ASC, id ASC',
        [subId]
      );
      const mediaItems = mediaRows.map(mapMediaRow);
      const coverId = subRow.cover_image_id ? Number(subRow.cover_image_id) : null;
      const coverMedia = mediaItems.find((m) => m.id === coverId) || mediaItems[0] || null;

      const parentAlbum = {
        id: parentId,
        title: String(parentRow.title),
        titleBn: String(parentRow.title_bn || ''),
        slug: String(parentRow.slug),
        categoryName: category ? String(category.name) : 'Wedding',
      };

      res.json({
        parentAlbum,
        album: {
          id: subId,
          title: String(subRow.title),
          titleBn: String(subRow.title_bn || ''),
          slug: String(subRow.slug),
          parentAlbumId: parentId,
          parentAlbum,
          subAlbums: [],
          subAlbumCount: 0,
          categoryId: subRow.category_id ? Number(subRow.category_id) : null,
          categoryName: category ? String(category.name) : 'Wedding',
          categorySlug: category ? String(category.slug) : '',
          categoryType: category && category.type === 'film' ? 'film' : 'photo',
          coverImageId: coverId,
          coverThumbUrl: coverMedia?.thumbUrl || '',
          coverMediumUrl: coverMedia?.mediumUrl || '',
          coverLargeUrl: coverMedia?.largeUrl || '',
          eventDate: String(subRow.event_date || ''),
          location: String(subRow.location || ''),
          description: String(subRow.description || ''),
          isFeatured: Boolean(subRow.is_featured),
          isPublished: Boolean(subRow.is_published),
          sortOrder: Number(subRow.sort_order || 0),
          viewCount: Number(subRow.view_count || 0) + 1,
          mediaCount: mediaItems.length,
          mediaItems,
        },
      });
    } catch (err) {
      console.error('GET /api/albums/:slug/:subSlug error:', err);
      res.status(500).json({ error: 'Failed to load sub-album.' });
    }
  });

  app.get('/api/albums/:slug', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const slug = sanitizeString(req.params.slug, 160);
      const albumRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM albums WHERE slug = ? AND is_published = 1 LIMIT 1',
        [slug]
      );
      if (!albumRow) {
        res.status(404).json({ error: 'Album not found.' });
        return;
      }

      const albumId = Number(albumRow.id);
      await db.execute('UPDATE albums SET view_count = view_count + 1 WHERE id = ?', [albumId]);

      const category = albumRow.category_id
        ? await db.queryOne<Record<string, unknown>>('SELECT * FROM categories WHERE id = ?', [
            Number(albumRow.category_id),
          ])
        : null;

      const parentAlbumId =
        albumRow.parent_album_id !== null && albumRow.parent_album_id !== undefined
          ? Number(albumRow.parent_album_id)
          : null;

      const parentRow = parentAlbumId
        ? await db.queryOne<Record<string, unknown>>(
            'SELECT id, title, title_bn, slug FROM albums WHERE id = ? LIMIT 1',
            [parentAlbumId]
          )
        : null;

      const mediaRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE album_id = ? ORDER BY sort_order ASC, id ASC',
        [albumId]
      );
      const mediaItems = mediaRows.map(mapMediaRow);
      const coverId = albumRow.cover_image_id ? Number(albumRow.cover_image_id) : null;
      const coverMedia = mediaItems.find((m) => m.id === coverId) || mediaItems[0] || null;

      // Load published child sub-albums if any
      const childRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM albums WHERE parent_album_id = ? AND is_published = 1 ORDER BY sort_order ASC, id ASC',
        [albumId]
      );
      const subAlbums = [];
      for (const child of childRows) {
        const cid = Number(child.id);
        const childMediaRows = await db.query<Record<string, unknown>>(
          'SELECT * FROM media_items WHERE album_id = ? ORDER BY sort_order ASC, id ASC',
          [cid]
        );
        const childMedia = childMediaRows.map(mapMediaRow);
        const cCoverId = child.cover_image_id ? Number(child.cover_image_id) : null;
        const cCover = childMedia.find((m) => m.id === cCoverId) || childMedia[0] || null;

        subAlbums.push({
          id: cid,
          title: String(child.title),
          titleBn: String(child.title_bn || ''),
          slug: String(child.slug),
          parentAlbumId: albumId,
          categoryId: child.category_id ? Number(child.category_id) : null,
          categoryName: category ? String(category.name) : 'Wedding',
          categorySlug: category ? String(category.slug) : '',
          categoryType: category && category.type === 'film' ? 'film' : 'photo',
          coverImageId: cCoverId,
          coverThumbUrl: cCover?.thumbUrl || '',
          coverMediumUrl: cCover?.mediumUrl || '',
          coverLargeUrl: cCover?.largeUrl || '',
          eventDate: String(child.event_date || ''),
          location: String(child.location || ''),
          description: String(child.description || ''),
          isFeatured: Boolean(child.is_featured),
          isPublished: Boolean(child.is_published),
          sortOrder: Number(child.sort_order || 0),
          viewCount: Number(child.view_count || 0),
          mediaCount: childMedia.length,
          subAlbums: [],
          subAlbumCount: 0,
        });
      }

      res.json({
        album: {
          id: albumId,
          title: String(albumRow.title),
          titleBn: String(albumRow.title_bn || ''),
          slug: String(albumRow.slug),
          parentAlbumId,
          parentAlbum: parentRow
            ? {
                id: Number(parentRow.id),
                title: String(parentRow.title),
                titleBn: String(parentRow.title_bn || ''),
                slug: String(parentRow.slug),
              }
            : null,
          subAlbums,
          subAlbumCount: subAlbums.length,
          categoryId: albumRow.category_id ? Number(albumRow.category_id) : null,
          categoryName: category ? String(category.name) : 'Uncategorized',
          categorySlug: category ? String(category.slug) : '',
          categoryType: category && category.type === 'film' ? 'film' : 'photo',
          coverImageId: coverId,
          coverThumbUrl: coverMedia?.thumbUrl || subAlbums[0]?.coverThumbUrl || '',
          coverMediumUrl: coverMedia?.mediumUrl || subAlbums[0]?.coverMediumUrl || '',
          coverLargeUrl: coverMedia?.largeUrl || subAlbums[0]?.coverLargeUrl || '',
          eventDate: String(albumRow.event_date || ''),
          location: String(albumRow.location || ''),
          description: String(albumRow.description || ''),
          isFeatured: Boolean(albumRow.is_featured),
          isPublished: Boolean(albumRow.is_published),
          sortOrder: Number(albumRow.sort_order || 0),
          viewCount: Number(albumRow.view_count || 0) + 1,
          mediaCount: mediaItems.length,
          mediaItems,
        },
      });
    } catch (err) {
      console.error('GET /api/albums/:slug error:', err);
      res.status(500).json({ error: 'Failed to load album.' });
    }
  });

  app.get('/api/admin/albums', requireAuth, async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const albums = await fetchHydratedAlbums(db, { onlyPublished: false, topLevelOnly: false });
      res.json({ albums });
    } catch (err) {
      console.error('GET /api/admin/albums error:', err);
      res.status(500).json({ error: 'Failed to load albums.' });
    }
  });

  app.get('/api/admin/albums/:id', requireAuth, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid album ID.' });
        return;
      }
      const albumRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM albums WHERE id = ? LIMIT 1',
        [id]
      );
      if (!albumRow) {
        res.status(404).json({ error: 'Album not found.' });
        return;
      }
      const mediaRows = await db.query<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE album_id = ? ORDER BY sort_order ASC, id ASC',
        [id]
      );
      res.json({
        album: {
          id,
          title: String(albumRow.title),
          titleBn: String(albumRow.title_bn || ''),
          slug: String(albumRow.slug),
          parentAlbumId: normalizeDbParentId(albumRow.parent_album_id),
          categoryId:
            albumRow.category_id && Number(albumRow.category_id) > 0
              ? Number(albumRow.category_id)
              : null,
          coverImageId: albumRow.cover_image_id ? Number(albumRow.cover_image_id) : null,
          eventDate: String(albumRow.event_date || ''),
          location: String(albumRow.location || ''),
          description: String(albumRow.description || ''),
          isFeatured: Boolean(albumRow.is_featured),
          isPublished: Boolean(albumRow.is_published),
          sortOrder: Number(albumRow.sort_order || 0),
          viewCount: Number(albumRow.view_count || 0),
        },
        mediaItems: mediaRows.map(mapMediaRow),
      });
    } catch (err) {
      console.error('GET /api/admin/albums/:id error:', err);
      res.status(500).json({ error: 'Failed to load album workspace.' });
    }
  });

  app.post('/api/admin/albums', requireAuth, async (req, res) => {
    try {
      const title = sanitizeString(req.body?.title, 200);
      const titleBn = sanitizeString(req.body?.titleBn ?? req.body?.title_bn, 220);
      const rawSlug = sanitizeString(req.body?.slug, 160);
      const categoryRaw = req.body?.categoryId ?? req.body?.category_id;
      let categoryId =
        categoryRaw !== null && categoryRaw !== undefined && categoryRaw !== ''
          ? Number(categoryRaw)
          : null;
      const parentRaw =
        req.body?.parentAlbumId !== undefined ? req.body.parentAlbumId : req.body?.parent_album_id;
      const parsedParent = parseOptionalParentId(parentRaw);
      if (parsedParent.isInvalid) {
        res.status(400).json({
          error: 'Please select a valid parent story or leave it empty for a top-level story.',
          field: 'parentAlbumId',
        });
        return;
      }
      const parentAlbumId = parsedParent.value;

      let eventDate = sanitizeString(req.body?.eventDate ?? req.body?.event_date, 80);
      let location = sanitizeString(req.body?.location, 180);
      const description = sanitizeString(req.body?.description, 3000);
      const isFeatured =
        parentAlbumId !== null
          ? 0
          : req.body?.isFeatured || req.body?.is_featured
          ? 1
          : 0;
      const isPublished =
        req.body?.isPublished === false || req.body?.is_published === 0 ? 0 : 1;

      if (!title || title.length < 2) {
        res.status(400).json({ error: 'Album title is required.', field: 'title' });
        return;
      }

      let parentRow: Record<string, unknown> | null = null;
      if (parentAlbumId !== null) {
        parentRow = await db.queryOne<Record<string, unknown>>(
          'SELECT id, slug, parent_album_id, category_id, event_date, location FROM albums WHERE id = ? LIMIT 1',
          [parentAlbumId]
        );
        if (!parentRow) {
          res.status(400).json({
            error: 'Selected parent story was not found.',
            field: 'parentAlbumId',
          });
          return;
        }
        if (normalizeDbParentId(parentRow.parent_album_id) !== null) {
          res.status(400).json({
            error: 'Sub-albums can only be created under a top-level story.',
            field: 'parentAlbumId',
          });
          return;
        }
        // Inherit parent category/date/location defaults if omitted
        if (categoryId === null && parentRow.category_id) {
          categoryId = Number(parentRow.category_id);
        }
        if (!eventDate && parentRow.event_date) {
          eventDate = String(parentRow.event_date);
        }
        if (!location && parentRow.location) {
          location = String(parentRow.location);
        }
      }

      let slug = slugify(rawSlug || title);
      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM albums WHERE slug = ? LIMIT 1',
        [slug]
      );
      if (existing) {
        if (parentRow) {
          const prefixed = slugify(`${String(parentRow.slug)}-${slug}`);
          const existingPrefixed = await db.queryOne<{ id: number }>(
            'SELECT id FROM albums WHERE slug = ? LIMIT 1',
            [prefixed]
          );
          slug = existingPrefixed ? `${prefixed}-${Date.now().toString().slice(-4)}` : prefixed;
        } else {
          slug = `${slug}-${Date.now().toString().slice(-4)}`;
        }
      }

      const maxRow =
        parentAlbumId !== null
          ? await db.queryOne<{ maxOrder: number }>(
              'SELECT MAX(sort_order) as maxOrder FROM albums WHERE parent_album_id = ?',
              [parentAlbumId]
            )
          : await db.queryOne<{ maxOrder: number }>(
              'SELECT MAX(sort_order) as maxOrder FROM albums WHERE parent_album_id IS NULL'
            );
      const nextSort = Number(maxRow?.maxOrder || 0) + 1;

      const result = await db.execute(
        `INSERT INTO albums
          (title, title_bn, slug, category_id, parent_album_id, cover_image_id, event_date, location, description, is_featured, is_published, sort_order, view_count)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, 0)`,
        [
          title,
          titleBn,
          slug,
          categoryId,
          parentAlbumId,
          eventDate,
          location,
          description,
          isFeatured,
          isPublished,
          nextSort,
        ]
      );

      res.status(201).json({ id: Number(result.insertId), slug, parentAlbumId });
    } catch (err) {
      console.error('POST /api/admin/albums error:', err);
      res.status(500).json({ error: 'Failed to create album.' });
    }
  });

  app.put(
    '/api/admin/albums/:id',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid album ID.' });
          return;
        }
        const existing = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM albums WHERE id = ? LIMIT 1',
          [id]
        );
        if (!existing) {
          res.status(404).json({ error: 'Album not found.' });
          return;
        }

        let title = String(existing.title);
        if (req.body?.title !== undefined) {
          const cleanedTitle = sanitizeString(req.body.title, 200);
          if (!cleanedTitle || cleanedTitle.length < 2) {
            res.status(400).json({ error: 'Title must be at least 2 characters.' });
            return;
          }
          title = cleanedTitle;
        }

        const titleBn =
          req.body?.titleBn !== undefined || req.body?.title_bn !== undefined
            ? sanitizeString(req.body?.titleBn ?? req.body?.title_bn, 220)
            : String(existing.title_bn || '');

        let slug = String(existing.slug);
        if (req.body?.slug !== undefined) {
          const rawDesiredSlug = sanitizeString(req.body.slug, 160);
          if (rawDesiredSlug) {
            const desiredSlug = slugify(rawDesiredSlug);
            if (desiredSlug !== String(existing.slug)) {
              const collision = await db.queryOne<{ id: number }>(
                'SELECT id FROM albums WHERE slug = ? AND id != ? LIMIT 1',
                [desiredSlug, id]
              );
              slug = collision ? `${desiredSlug}-${Date.now().toString().slice(-4)}` : desiredSlug;
            }
          }
        }

        let categoryId: number | null =
          existing.category_id !== null && existing.category_id !== undefined
            ? Number(existing.category_id)
            : null;
        if (req.body?.categoryId !== undefined || req.body?.category_id !== undefined) {
          const rawCat =
            req.body?.categoryId !== undefined ? req.body.categoryId : req.body?.category_id;
          if (rawCat === null || rawCat === undefined || rawCat === '') {
            categoryId = null;
          } else {
            const parsedCat = Number(rawCat);
            categoryId = Number.isInteger(parsedCat) && parsedCat > 0 ? parsedCat : null;
          }
        }

        const existingParentId: number | null = normalizeDbParentId(existing.parent_album_id);
        let parentAlbumId: number | null =
          existingParentId !== null && existingParentId !== id ? existingParentId : null;

        const hasParentField =
          Object.prototype.hasOwnProperty.call(req.body ?? {}, 'parentAlbumId') ||
          Object.prototype.hasOwnProperty.call(req.body ?? {}, 'parent_album_id');

        if (hasParentField) {
          const rawParent = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'parentAlbumId')
            ? req.body.parentAlbumId
            : req.body.parent_album_id;
          const parsedParent = parseOptionalParentId(rawParent);

          if (parsedParent.isEmpty) {
            // Explicitly clearing parent back to top-level story
            parentAlbumId = null;
          } else if (parsedParent.isInvalid || parsedParent.value === null) {
            res.status(400).json({
              error: 'Please select a valid parent story or choose None for a top-level story.',
              field: 'parentAlbumId',
            });
            return;
          } else if (parsedParent.value === id) {
            res.status(400).json({
              error: 'An album cannot be assigned as its own parent story.',
              field: 'parentAlbumId',
            });
            return;
          } else {
            const candidateParentId = parsedParent.value;
            const parentChanged = candidateParentId !== existingParentId;
            const parentCheck = await db.queryOne<{ id: number; parent_album_id: number | null }>(
              'SELECT id, parent_album_id FROM albums WHERE id = ? LIMIT 1',
              [candidateParentId]
            );
            const parentIsValidTopLevel =
              Boolean(parentCheck) && normalizeDbParentId(parentCheck?.parent_album_id) === null;

            if (!parentIsValidTopLevel) {
              if (parentChanged) {
                res.status(400).json({
                  error: !parentCheck
                    ? 'Selected parent story no longer exists. Choose another top-level story or None.'
                    : 'Parent must be an existing top-level story (nested sub-albums cannot be parents).',
                  field: 'parentAlbumId',
                });
                return;
              }
              // Unrelated edit (e.g., renaming title) on a row whose legacy DB parent_album_id was stale:
              // do not block the unrelated edit; preserve existing or clear self-reference safely.
              parentAlbumId = parentCheck ? candidateParentId : null;
            } else {
              if (parentChanged) {
                const hasChildren = await db.queryOne<{ id: number }>(
                  'SELECT id FROM albums WHERE parent_album_id = ? LIMIT 1',
                  [id]
                );
                if (hasChildren) {
                  res.status(400).json({
                    error:
                      'This story contains sub-albums and cannot be nested inside another story.',
                    field: 'parentAlbumId',
                  });
                  return;
                }
              }
              parentAlbumId = candidateParentId;
            }
          }
        }

        const eventDate =
          req.body?.eventDate !== undefined || req.body?.event_date !== undefined
            ? sanitizeString(req.body?.eventDate ?? req.body?.event_date, 80)
            : String(existing.event_date || '');
        const location =
          req.body?.location !== undefined
            ? sanitizeString(req.body.location, 180)
            : String(existing.location || '');
        const description =
          req.body?.description !== undefined
            ? sanitizeString(req.body.description, 3000)
            : String(existing.description || '');

        const isFeatured =
          parentAlbumId !== null
            ? 0
            : req.body?.isFeatured !== undefined || req.body?.is_featured !== undefined
            ? req.body?.isFeatured || req.body?.is_featured
              ? 1
              : 0
            : Number(existing.is_featured);
        const isPublished =
          req.body?.isPublished !== undefined || req.body?.is_published !== undefined
            ? req.body?.isPublished === false || req.body?.is_published === 0
              ? 0
              : 1
            : Number(existing.is_published);

        await db.execute(
          `UPDATE albums
           SET title = ?, title_bn = ?, slug = ?, category_id = ?, parent_album_id = ?, event_date = ?, location = ?, description = ?, is_featured = ?, is_published = ?
           WHERE id = ?`,
          [
            title,
            titleBn,
            slug,
            categoryId,
            parentAlbumId,
            eventDate,
            location,
            description,
            isFeatured,
            isPublished,
            id,
          ]
        );

        const refreshed = await fetchHydratedAlbums(db, {
          onlyPublished: false,
          topLevelOnly: false,
        });
        const updatedAlbum = refreshed.find((a) => a.id === id) || null;

        res.json({
          ok: true,
          id,
          slug,
          parentAlbumId,
          album: updatedAlbum,
        });
      } catch (err) {
        console.error('PUT /api/admin/albums/:id error:', err);
        res.status(500).json({ error: 'Failed to update album.' });
      }
    }
  );

  app.post('/api/admin/albums/reorder', requireAuth, async (req, res) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      for (const entry of items) {
        const id = Number(entry?.id);
        const sortOrder = Number(entry?.sort_order ?? entry?.sortOrder);
        if (Number.isInteger(id) && id > 0 && Number.isFinite(sortOrder)) {
          await db.execute('UPDATE albums SET sort_order = ? WHERE id = ?', [sortOrder, id]);
        }
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/admin/albums/reorder error:', err);
      res.status(500).json({ error: 'Failed to reorder albums.' });
    }
  });

  app.post('/api/admin/albums/bulk-delete', requireAuth, async (req, res) => {
    try {
      const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const ids = rawIds
        .map((v: unknown) => Number(v))
        .filter((v: number) => Number.isInteger(v) && v > 0);
      if (ids.length === 0) {
        res.status(400).json({ error: 'Please select at least one story or sub-album to delete.' });
        return;
      }

      const result = await permanentlyDeleteAlbums(db, ids);
      res.json({
        ok: true,
        deletedCount: result.deletedAlbumIds.length,
        deletedAlbumIds: result.deletedAlbumIds,
        deletedMediaCount: result.deletedMediaCount,
      });
    } catch (err) {
      console.error('POST /api/admin/albums/bulk-delete error:', err);
      res.status(500).json({ error: 'Failed to bulk-delete selected albums.' });
    }
  });

  app.post(
    '/api/admin/stories/clear-all-demo',
    requireAuth,
    requireRole('super_admin'),
    async (_req, res) => {
      try {
        const allAlbums = await db.query<{ id: number }>('SELECT id FROM albums');
        const allIds = allAlbums.map((a) => Number(a.id));
        const result = await permanentlyDeleteAlbums(db, allIds);

        // Also clear legacy Phase 1 stories table so nothing stale remains
        await db.execute('DELETE FROM stories');

        // Guarantee one-time seed flag stays locked so sample stories NEVER reappear on restart
        const existingFlag = await db.queryOne<{ id: number }>(
          'SELECT id FROM site_settings WHERE setting_key = ? LIMIT 1',
          ['stories_seed_v2_done']
        );
        if (existingFlag) {
          await db.execute(
            'UPDATE site_settings SET setting_value = ? WHERE setting_key = ?',
            ['1', 'stories_seed_v2_done']
          );
        } else {
          await db.execute(
            'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)',
            ['stories_seed_v2_done', '1']
          );
        }

        res.json({
          ok: true,
          deletedAlbums: result.deletedAlbumIds.length,
          deletedMedia: result.deletedMediaCount,
        });
      } catch (err) {
        console.error('POST /api/admin/stories/clear-all-demo error:', err);
        res.status(500).json({ error: 'Failed to clear sample stories.' });
      }
    }
  );

  app.post('/api/admin/albums/:id/delete-all-photos', requireAuth, async (req, res) => {
    try {
      const albumId = Number(req.params.id);
      if (!Number.isInteger(albumId) || albumId <= 0) {
        res.status(400).json({ error: 'Invalid album ID.' });
        return;
      }

      const album = await db.queryOne<{ id: number }>(
        'SELECT id FROM albums WHERE id = ? LIMIT 1',
        [albumId]
      );
      if (!album) {
        res.status(404).json({ error: 'Album not found.' });
        return;
      }

      const mediaRows = await db.query<Record<string, unknown>>(
        'SELECT id, thumb_url, medium_url, large_url FROM media_items WHERE album_id = ?',
        [albumId]
      );

      for (const row of mediaRows) {
        deleteMediaFiles({
          thumbUrl: String(row.thumb_url || ''),
          mediumUrl: String(row.medium_url || ''),
          largeUrl: String(row.large_url || ''),
        });
      }

      const mediaIds = mediaRows.map((r) => Number(r.id)).filter((id) => Number.isInteger(id) && id > 0);
      if (mediaIds.length > 0) {
        const mediaPh = makePlaceholders(mediaIds.length);
        await db.execute(
          `UPDATE store_products SET media_item_id = NULL WHERE media_item_id IN (${mediaPh})`,
          mediaIds
        );
        await db.execute(
          `UPDATE hero_slides SET media_item_id = NULL WHERE media_item_id IN (${mediaPh})`,
          mediaIds
        );
        await db.execute(
          `DELETE FROM proofing_comments WHERE media_item_id IN (${mediaPh})`,
          mediaIds
        );
        await db.execute(
          `DELETE FROM proofing_selections WHERE media_item_id IN (${mediaPh})`,
          mediaIds
        );
      }

      await db.execute('UPDATE albums SET cover_image_id = NULL WHERE id = ?', [albumId]);
      await db.execute('DELETE FROM media_items WHERE album_id = ?', [albumId]);

      res.json({ ok: true, albumId, deletedCount: mediaIds.length });
    } catch (err) {
      console.error('POST /api/admin/albums/:id/delete-all-photos error:', err);
      res.status(500).json({ error: 'Failed to delete photos in album.' });
    }
  });

  app.delete('/api/admin/albums/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid album ID.' });
        return;
      }

      const result = await permanentlyDeleteAlbums(db, [id]);
      res.json({
        ok: true,
        id,
        deletedAlbumIds: result.deletedAlbumIds,
        deletedMediaCount: result.deletedMediaCount,
      });
    } catch (err) {
      console.error('DELETE /api/admin/albums/:id error:', err);
      res.status(500).json({ error: 'Failed to delete album.' });
    }
  });

  app.post('/api/admin/albums/:id/set-cover', requireAuth, async (req, res) => {
    try {
      const albumId = Number(req.params.id);
      const mediaItemId = Number(req.body?.media_item_id ?? req.body?.mediaItemId);
      if (!Number.isInteger(albumId) || albumId <= 0 || !Number.isInteger(mediaItemId) || mediaItemId <= 0) {
        res.status(400).json({ error: 'Valid album ID and media item ID are required.' });
        return;
      }
      const media = await db.queryOne<{ id: number }>(
        'SELECT id FROM media_items WHERE id = ? AND album_id = ? LIMIT 1',
        [mediaItemId, albumId]
      );
      if (!media) {
        res.status(404).json({ error: 'Media item does not belong to this album.' });
        return;
      }
      await db.execute('UPDATE albums SET cover_image_id = ? WHERE id = ?', [mediaItemId, albumId]);
      res.json({ ok: true, albumId, coverImageId: mediaItemId });
    } catch (err) {
      console.error('POST /api/admin/albums/:id/set-cover error:', err);
      res.status(500).json({ error: 'Failed to set album cover.' });
    }
  });

  /* ---------------- BULK MEDIA UPLOAD & MANAGEMENT (Images + MP4/WebM Video + MP3/WAV Audio) ---------------- */
  app.post(
    '/api/admin/albums/:id/upload',
    uploadRateLimiter,
    requireAuth,
    (req: Request, res: Response, next) => {
      uploadBatch.array('files', 100)(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Upload validation failed.' });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      try {
        const albumId = Number(req.params.id);
        if (!Number.isInteger(albumId) || albumId <= 0) {
          res.status(400).json({ error: 'Invalid album ID.' });
          return;
        }

        const album = await db.queryOne<{ id: number; cover_image_id: number | null; title: string }>(
          'SELECT id, cover_image_id, title FROM albums WHERE id = ? LIMIT 1',
          [albumId]
        );
        if (!album) {
          res.status(404).json({ error: 'Album not found.' });
          return;
        }

        const files = (req.files as Express.Multer.File[]) || [];
        if (files.length === 0) {
          res.status(400).json({ error: 'No valid media files received.' });
          return;
        }

        const watermarkConfig = await getWatermarkConfig(db);
        const flagRaw = req.body?.applyWatermark;
        const applyWatermark =
          flagRaw !== undefined
            ? flagRaw === 'true' || flagRaw === true || flagRaw === '1'
            : watermarkConfig.enabled;

        const maxRow = await db.queryOne<{ maxOrder: number }>(
          'SELECT MAX(sort_order) as maxOrder FROM media_items WHERE album_id = ?',
          [albumId]
        );
        let sortCursor = Number(maxRow?.maxOrder || 0);
        const createdItems = [];
        let firstInsertedImageId: number | null = null;

        for (const file of files) {
          sortCursor += 1;
          const baseName = file.originalname.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
          const cleanTitle = baseName.slice(0, 180) || `${album.title} #${sortCursor}`;

          if (isAllowedAudioVideoMime(file.mimetype)) {
            const processedAv = await processUploadedVideoOrAudio(
              file.buffer,
              file.mimetype,
              file.originalname
            );

            const insertRes = await db.execute(
              `INSERT INTO media_items
                (album_id, type, original_filename, thumb_url, medium_url, large_url, video_embed_url, mime_type, file_size_bytes, alt_text, title, description, exif_json, is_watermarked, sort_order)
               VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, '', NULL, 0, ?)`,
              [
                albumId,
                processedAv.mediaType,
                file.originalname.slice(0, 250),
                processedAv.url,
                processedAv.url,
                processedAv.mediaType === 'video' ? processedAv.url : null,
                processedAv.mimeType,
                processedAv.sizeBytes,
                cleanTitle,
                cleanTitle,
                sortCursor,
              ]
            );

            const insertedId = Number(insertRes.insertId || 0);
            const row = await db.queryOne<Record<string, unknown>>(
              'SELECT * FROM media_items WHERE id = ?',
              [insertedId]
            );
            if (row) {
              createdItems.push({
                ...mapMediaRow(row),
                persistedToDb: processedAv.persistedToDb,
              });
            }
            continue;
          }

          if (file.buffer.length > 25 * 1024 * 1024) {
            throw new Error('Each image must be 25MB or smaller.');
          }

          const processed = await processUploadedImage(file.buffer, file.mimetype, {
            applyWatermark,
            watermark: watermarkConfig,
            originalFilename: file.originalname,
          });

          const insertRes = await db.execute(
            `INSERT INTO media_items
              (album_id, type, original_filename, thumb_url, medium_url, large_url, video_embed_url, mime_type, file_size_bytes, alt_text, title, description, exif_json, is_watermarked, sort_order)
             VALUES (?, 'image', ?, ?, ?, ?, NULL, 'image/webp', ?, ?, ?, '', NULL, ?, ?)`,
            [
              albumId,
              file.originalname.slice(0, 250),
              processed.thumbUrl,
              processed.mediumUrl,
              processed.largeUrl,
              file.buffer.length,
              cleanTitle,
              cleanTitle,
              processed.isWatermarked ? 1 : 0,
              sortCursor,
            ]
          );

          const insertedId = Number(insertRes.insertId || 0);
          if (!firstInsertedImageId) firstInsertedImageId = insertedId;

          const row = await db.queryOne<Record<string, unknown>>(
            'SELECT * FROM media_items WHERE id = ?',
            [insertedId]
          );
          if (row) {
            createdItems.push({
              ...mapMediaRow(row),
              usedFallback: processed.usedFallback,
            });
          }
        }

        // Automatically set cover if the album didn't have one yet
        if (!album.cover_image_id && firstInsertedImageId) {
          await db.execute('UPDATE albums SET cover_image_id = ? WHERE id = ?', [
            firstInsertedImageId,
            albumId,
          ]);
        }

        res.status(201).json({
          uploadedCount: createdItems.length,
          mediaItems: createdItems,
        });
      } catch (err) {
        console.error('POST /api/admin/albums/:id/upload error:', err);
        if (err instanceof MediaBlobPersistenceError) {
          res.status(500).json({
            error: err.message,
            filePath: `/uploads/${err.fileKey}`,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to process uploaded media.';
        const isClientErr =
          msg.includes('Unsupported') ||
          msg.includes('signature') ||
          msg.includes('Only ') ||
          msg.includes('limit') ||
          msg.includes('25MB');
        res.status(isClientErr ? 400 : 500).json({
          error: isClientErr ? msg : 'Failed to process uploaded media.',
        });
      }
    }
  );

  // Add a YouTube/Vimeo or external video URL item to an album (recommended for large videos)
  app.post('/api/admin/albums/:id/video', requireAuth, async (req, res) => {
    try {
      const albumId = Number(req.params.id);
      if (!Number.isInteger(albumId) || albumId <= 0) {
        res.status(400).json({ error: 'Invalid album ID.' });
        return;
      }

      const title = sanitizeString(req.body?.title, 200);
      const rawEmbed = sanitizeString(req.body?.videoEmbedUrl ?? req.body?.video_embed_url, 400);
      const posterUrl = sanitizeString(req.body?.posterUrl ?? req.body?.thumbUrl, 400);
      const description = sanitizeString(req.body?.description, 1000);
      const normalizedEmbed = normalizeVideoEmbedUrl(rawEmbed);

      if (!title || !normalizedEmbed) {
        res.status(400).json({
          error: 'Film title and a valid YouTube, Vimeo, or external HTTPS video URL are required.',
        });
        return;
      }
      if (posterUrl && !isSafeLinkUrl(posterUrl)) {
        res.status(400).json({ error: 'Invalid poster image URL.' });
        return;
      }

      const fallbackPoster = posterUrl || '/src/assets/images/hero_couple_mandap_1797575275356.jpg';
      const maxRow = await db.queryOne<{ maxOrder: number }>(
        'SELECT MAX(sort_order) as maxOrder FROM media_items WHERE album_id = ?',
        [albumId]
      );
      const nextSort = Number(maxRow?.maxOrder || 0) + 1;

      const insertRes = await db.execute(
        `INSERT INTO media_items
          (album_id, type, original_filename, thumb_url, medium_url, large_url, video_embed_url, alt_text, title, description, exif_json, is_watermarked, sort_order)
         VALUES (?, 'video', '', ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?)`,
        [
          albumId,
          fallbackPoster,
          fallbackPoster,
          fallbackPoster,
          normalizedEmbed,
          title,
          title,
          description,
          nextSort,
        ]
      );

      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE id = ?',
        [Number(insertRes.insertId)]
      );
      res.status(201).json({ mediaItem: created ? mapMediaRow(created) : null });
    } catch (err) {
      console.error('POST /api/admin/albums/:id/video error:', err);
      res.status(500).json({ error: 'Failed to add film item.' });
    }
  });

  app.put('/api/admin/media/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid media ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE id = ?',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Media item not found.' });
        return;
      }

      const title =
        req.body?.title !== undefined
          ? sanitizeString(req.body.title, 200)
          : String(existing.title || '');
      const altText =
        req.body?.alt_text !== undefined || req.body?.altText !== undefined
          ? sanitizeString(req.body?.alt_text ?? req.body?.altText, 260)
          : String(existing.alt_text || '');
      const description =
        req.body?.description !== undefined
          ? sanitizeString(req.body.description, 1500)
          : String(existing.description || '');

      let exifJson: string | null = existing.exif_json ? String(existing.exif_json) : null;
      if (req.body?.exif_json !== undefined || req.body?.exif !== undefined) {
        const parsed = safeParseExif(req.body?.exif_json ?? req.body?.exif);
        exifJson = parsed ? JSON.stringify(parsed) : null;
      }

      await db.execute(
        'UPDATE media_items SET title = ?, alt_text = ?, description = ?, exif_json = ? WHERE id = ?',
        [title, altText, description, exifJson, id]
      );

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE id = ?',
        [id]
      );
      res.json({ mediaItem: updated ? mapMediaRow(updated) : null });
    } catch (err) {
      console.error('PUT /api/admin/media/:id error:', err);
      res.status(500).json({ error: 'Failed to update media item.' });
    }
  });

  app.post('/api/admin/media/reorder', requireAuth, async (req, res) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      for (const entry of items) {
        const id = Number(entry?.id);
        const sortOrder = Number(entry?.sort_order ?? entry?.sortOrder);
        if (Number.isInteger(id) && id > 0 && Number.isFinite(sortOrder)) {
          await db.execute('UPDATE media_items SET sort_order = ? WHERE id = ?', [sortOrder, id]);
        }
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/admin/media/reorder error:', err);
      res.status(500).json({ error: 'Failed to reorder media items.' });
    }
  });

  app.post('/api/admin/media/bulk-delete', requireAuth, async (req, res) => {
    try {
      const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const ids = Array.from(
        new Set(
          rawIds
            .map((v: unknown) => Number(v))
            .filter((v: number) => Number.isInteger(v) && v > 0)
        )
      ) as number[];

      if (ids.length === 0) {
        res.status(400).json({ error: 'Please select at least one photo to delete.' });
        return;
      }

      const ph = makePlaceholders(ids.length);
      const rows = await db.query<Record<string, unknown>>(
        `SELECT id, album_id, thumb_url, medium_url, large_url FROM media_items WHERE id IN (${ph})`,
        ids
      );

      const affectedAlbumIds = new Set<number>();
      for (const row of rows) {
        if (row.album_id !== null && row.album_id !== undefined) {
          affectedAlbumIds.add(Number(row.album_id));
        }
        deleteMediaFiles({
          thumbUrl: String(row.thumb_url || ''),
          mediumUrl: String(row.medium_url || ''),
          largeUrl: String(row.large_url || ''),
        });
      }

      await db.execute(
        `UPDATE albums SET cover_image_id = NULL WHERE cover_image_id IN (${ph})`,
        ids
      );
      await db.execute(
        `UPDATE store_products SET media_item_id = NULL WHERE media_item_id IN (${ph})`,
        ids
      );
      await db.execute(
        `UPDATE hero_slides SET media_item_id = NULL WHERE media_item_id IN (${ph})`,
        ids
      );
      await db.execute(`DELETE FROM proofing_comments WHERE media_item_id IN (${ph})`, ids);
      await db.execute(`DELETE FROM proofing_selections WHERE media_item_id IN (${ph})`, ids);
      await db.execute(`DELETE FROM media_items WHERE id IN (${ph})`, ids);

      // Promote next remaining photo to cover if an album's cover was cleared
      for (const albumId of affectedAlbumIds) {
        const album = await db.queryOne<{ cover_image_id: number | null }>(
          'SELECT cover_image_id FROM albums WHERE id = ?',
          [albumId]
        );
        if (album && !album.cover_image_id) {
          const nextPhoto = await db.queryOne<{ id: number }>(
            'SELECT id FROM media_items WHERE album_id = ? ORDER BY sort_order ASC, id ASC LIMIT 1',
            [albumId]
          );
          if (nextPhoto) {
            await db.execute('UPDATE albums SET cover_image_id = ? WHERE id = ?', [
              Number(nextPhoto.id),
              albumId,
            ]);
          }
        }
      }

      res.json({ ok: true, deletedCount: rows.length, deletedIds: ids });
    } catch (err) {
      console.error('POST /api/admin/media/bulk-delete error:', err);
      res.status(500).json({ error: 'Failed to delete selected photos.' });
    }
  });

  app.delete('/api/admin/media/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid media ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM media_items WHERE id = ?',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Media item not found.' });
        return;
      }

      deleteMediaFiles({
        thumbUrl: String(existing.thumb_url || ''),
        mediumUrl: String(existing.medium_url || ''),
        largeUrl: String(existing.large_url || ''),
      });

      const albumId = existing.album_id ? Number(existing.album_id) : null;
      await db.execute('UPDATE albums SET cover_image_id = NULL WHERE cover_image_id = ?', [id]);
      await db.execute('UPDATE store_products SET media_item_id = NULL WHERE media_item_id = ?', [id]);
      await db.execute('UPDATE hero_slides SET media_item_id = NULL WHERE media_item_id = ?', [id]);
      await db.execute('DELETE FROM proofing_comments WHERE media_item_id = ?', [id]);
      await db.execute('DELETE FROM proofing_selections WHERE media_item_id = ?', [id]);
      await db.execute('DELETE FROM media_items WHERE id = ?', [id]);

      // Promote next remaining photo to cover if cover was cleared
      if (albumId) {
        const album = await db.queryOne<{ cover_image_id: number | null }>(
          'SELECT cover_image_id FROM albums WHERE id = ?',
          [albumId]
        );
        if (album && !album.cover_image_id) {
          const nextPhoto = await db.queryOne<{ id: number }>(
            'SELECT id FROM media_items WHERE album_id = ? ORDER BY sort_order ASC, id ASC LIMIT 1',
            [albumId]
          );
          if (nextPhoto) {
            await db.execute('UPDATE albums SET cover_image_id = ? WHERE id = ?', [
              Number(nextPhoto.id),
              albumId,
            ]);
          }
        }
      }

      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/media/:id error:', err);
      res.status(500).json({ error: 'Failed to delete media item.' });
    }
  });

  /* ---------------- HERO SLIDES ---------------- */
  app.get('/api/hero-slides', async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM hero_slides WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
      );
      res.json({ slides: rows.map(mapHeroRow) });
    } catch (err) {
      console.error('GET /api/hero-slides error:', err);
      res.status(500).json({ error: 'Failed to load hero slides.' });
    }
  });

  app.get('/api/admin/hero-slides', requireAuth, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM hero_slides ORDER BY sort_order ASC, id ASC'
      );
      res.json({ slides: rows.map(mapHeroRow) });
    } catch (err) {
      console.error('GET /api/admin/hero-slides error:', err);
      res.status(500).json({ error: 'Failed to load hero slides.' });
    }
  });

  app.post(
    '/api/admin/hero-slides',
    uploadRateLimiter,
    requireAuth,
    (req: Request, res: Response, next) => {
      if (req.is('multipart/form-data')) {
        uploadSingle.single('file')(req, res, (err) => {
          if (err) {
            res.status(400).json({ error: err.message || 'Image upload failed.' });
            return;
          }
          next();
        });
      } else {
        next();
      }
    },
    async (req, res) => {
      try {
        let imageUrl = sanitizeString(req.body?.imageUrl ?? req.body?.image_url, 400);

        if (req.file) {
          const watermarkConfig = await getWatermarkConfig(db);
          const processed = await processUploadedImage(req.file.buffer, req.file.mimetype, {
            applyWatermark: false,
            watermark: watermarkConfig,
            originalFilename: req.file.originalname,
          });
          imageUrl = processed.largeUrl;
        }

        const subtitle = sanitizeString(req.body?.subtitle, 240);
        const title = sanitizeString(req.body?.title, 240);
        const ctaText = sanitizeString(req.body?.ctaText ?? req.body?.cta_text, 160);
        const ctaLink = sanitizeString(req.body?.ctaLink ?? req.body?.cta_link, 300);
        const isActive =
          req.body?.isActive === false || req.body?.isActive === 'false' || req.body?.is_active === 0
            ? 0
            : 1;

        if (!imageUrl || !isSafeLinkUrl(imageUrl)) {
          res.status(400).json({ error: 'A valid slide image upload or URL is required.' });
          return;
        }
        if (ctaLink && !isSafeLinkUrl(ctaLink)) {
          res.status(400).json({ error: 'CTA link must be a safe URL, path, or tel: link.' });
          return;
        }

        const maxRow = await db.queryOne<{ maxOrder: number }>(
          'SELECT MAX(sort_order) as maxOrder FROM hero_slides'
        );
        const nextSort = Number(maxRow?.maxOrder || 0) + 1;

        const insertRes = await db.execute(
          `INSERT INTO hero_slides (media_item_id, image_url, subtitle, title, cta_text, cta_link, sort_order, is_active)
           VALUES (NULL, ?, ?, ?, ?, ?, ?, ?)`,
          [imageUrl, subtitle, title, ctaText, ctaLink, nextSort, isActive]
        );

        const created = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM hero_slides WHERE id = ?',
          [Number(insertRes.insertId)]
        );
        res.status(201).json({ slide: created ? mapHeroRow(created) : null });
      } catch (err) {
        console.error('POST /api/admin/hero-slides error:', err);
        res.status(500).json({ error: 'Failed to create hero slide.' });
      }
    }
  );

  app.put('/api/admin/hero-slides/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid slide ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM hero_slides WHERE id = ?',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Hero slide not found.' });
        return;
      }

      const imageUrl =
        req.body?.imageUrl !== undefined || req.body?.image_url !== undefined
          ? sanitizeString(req.body?.imageUrl ?? req.body?.image_url, 400)
          : String(existing.image_url);
      const subtitle =
        req.body?.subtitle !== undefined
          ? sanitizeString(req.body.subtitle, 240)
          : String(existing.subtitle || '');
      const title =
        req.body?.title !== undefined
          ? sanitizeString(req.body.title, 240)
          : String(existing.title || '');
      const ctaText =
        req.body?.ctaText !== undefined || req.body?.cta_text !== undefined
          ? sanitizeString(req.body?.ctaText ?? req.body?.cta_text, 160)
          : String(existing.cta_text || '');
      const ctaLink =
        req.body?.ctaLink !== undefined || req.body?.cta_link !== undefined
          ? sanitizeString(req.body?.ctaLink ?? req.body?.cta_link, 300)
          : String(existing.cta_link || '');
      const isActive =
        req.body?.isActive !== undefined || req.body?.is_active !== undefined
          ? req.body?.isActive === false || req.body?.is_active === 0
            ? 0
            : 1
          : Number(existing.is_active);

      if (!imageUrl || !isSafeLinkUrl(imageUrl) || (ctaLink && !isSafeLinkUrl(ctaLink))) {
        res.status(400).json({ error: 'Invalid image or CTA URL.' });
        return;
      }

      await db.execute(
        `UPDATE hero_slides
         SET image_url = ?, subtitle = ?, title = ?, cta_text = ?, cta_link = ?, is_active = ?
         WHERE id = ?`,
        [imageUrl, subtitle, title, ctaText, ctaLink, isActive, id]
      );

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM hero_slides WHERE id = ?',
        [id]
      );
      res.json({ slide: updated ? mapHeroRow(updated) : null });
    } catch (err) {
      console.error('PUT /api/admin/hero-slides/:id error:', err);
      res.status(500).json({ error: 'Failed to update hero slide.' });
    }
  });

  app.post('/api/admin/hero-slides/reorder', requireAuth, async (req, res) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      for (const entry of items) {
        const id = Number(entry?.id);
        const sortOrder = Number(entry?.sort_order ?? entry?.sortOrder);
        if (Number.isInteger(id) && id > 0 && Number.isFinite(sortOrder)) {
          await db.execute('UPDATE hero_slides SET sort_order = ? WHERE id = ?', [sortOrder, id]);
        }
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/admin/hero-slides/reorder error:', err);
      res.status(500).json({ error: 'Failed to reorder hero slides.' });
    }
  });

  app.delete('/api/admin/hero-slides/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid slide ID.' });
        return;
      }
      const existing = await db.queryOne<{ image_url: string }>(
        'SELECT image_url FROM hero_slides WHERE id = ?',
        [id]
      );
      if (existing?.image_url) {
        safeDeleteUploadUrl(existing.image_url);
      }
      await db.execute('DELETE FROM hero_slides WHERE id = ?', [id]);
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/hero-slides/:id error:', err);
      res.status(500).json({ error: 'Failed to delete hero slide.' });
    }
  });

  /* ---------------- WATERMARK SETTINGS ---------------- */
  app.get('/api/admin/watermark-settings', requireAuth, async (_req, res) => {
    try {
      const settings = await getWatermarkConfig(db);
      res.json({ settings });
    } catch (err) {
      console.error('GET /api/admin/watermark-settings error:', err);
      res.status(500).json({ error: 'Failed to load watermark settings.' });
    }
  });

  app.put('/api/admin/watermark-settings', requireAuth, async (req, res) => {
    try {
      const current = await getWatermarkConfig(db);
      const enabled =
        req.body?.enabled !== undefined ? (req.body.enabled ? 1 : 0) : current.enabled ? 1 : 0;
      const mode = req.body?.mode === 'logo' ? 'logo' : 'text';
      const text = sanitizeString(req.body?.text, 120) || current.text || 'PK Photography';
      const logoUrl =
        req.body?.logoUrl !== undefined || req.body?.logo_url !== undefined
          ? sanitizeString(req.body?.logoUrl ?? req.body?.logo_url, 400)
          : current.logoUrl;
      const posRaw = sanitizeString(req.body?.position, 30);
      const position: WatermarkPosition = ['bottom-right', 'bottom-left', 'center', 'top-right'].includes(
        posRaw
      )
        ? (posRaw as WatermarkPosition)
        : current.position;
      const opacity = Math.min(1, Math.max(0.1, Number(req.body?.opacity) || current.opacity));

      if (logoUrl && !isSafeLinkUrl(logoUrl)) {
        res.status(400).json({ error: 'Invalid watermark logo URL.' });
        return;
      }

      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM watermark_settings ORDER BY id ASC LIMIT 1'
      );
      if (existing) {
        await db.execute(
          `UPDATE watermark_settings
           SET enabled = ?, mode = ?, text = ?, logo_url = ?, position = ?, opacity = ?
           WHERE id = ?`,
          [enabled, mode, text, logoUrl, position, opacity, Number(existing.id)]
        );
      } else {
        await db.execute(
          `INSERT INTO watermark_settings (enabled, mode, text, logo_url, position, opacity)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [enabled, mode, text, logoUrl, position, opacity]
        );
      }

      const settings = await getWatermarkConfig(db);
      res.json({ settings });
    } catch (err) {
      console.error('PUT /api/admin/watermark-settings error:', err);
      res.status(500).json({ error: 'Failed to update watermark settings.' });
    }
  });

  app.post(
    '/api/admin/watermark-logo',
    uploadRateLimiter,
    requireAuth,
    (req: Request, res: Response, next) => {
      uploadSingle.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({ error: err.message || 'Logo upload failed.' });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      try {
        if (!req.file) {
          res.status(400).json({ error: 'Please upload a PNG or WebP logo file.' });
          return;
        }
        const current = await getWatermarkConfig(db);
        const logoUrl = await saveWatermarkLogo(
          req.file.buffer,
          req.file.mimetype,
          req.file.originalname
        );
        if (current.logoUrl) {
          safeDeleteUploadUrl(current.logoUrl);
        }
        const existing = await db.queryOne<{ id: number }>(
          'SELECT id FROM watermark_settings ORDER BY id ASC LIMIT 1'
        );
        if (existing) {
          await db.execute('UPDATE watermark_settings SET logo_url = ?, mode = ? WHERE id = ?', [
            logoUrl,
            'logo',
            Number(existing.id),
          ]);
        }
        const settings = await getWatermarkConfig(db);
        res.status(201).json({ logoUrl, settings });
      } catch (err) {
        console.error('POST /api/admin/watermark-logo error:', err);
        res.status(500).json({ error: 'Failed to upload watermark logo.' });
      }
    }
  );
}
