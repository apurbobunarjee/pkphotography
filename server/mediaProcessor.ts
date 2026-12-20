import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DbClient } from './db.ts';

export type WatermarkPosition = 'bottom-right' | 'bottom-left' | 'center' | 'top-right';

export interface WatermarkConfig {
  enabled: boolean;
  mode: 'text' | 'logo';
  text: string;
  logoUrl: string;
  position: WatermarkPosition;
  opacity: number;
}

export interface ProcessedImageResult {
  thumbUrl: string;
  mediumUrl: string;
  largeUrl: string;
  isWatermarked: boolean;
  usedFallback: boolean;
}

export interface ProcessedAudioVideoResult {
  mediaType: 'video' | 'audio';
  url: string;
  mimeType: string;
  sizeBytes: number;
  persistedToDb: boolean;
}

export interface BackfillBatchError {
  filePath: string;
  error: string;
}

export interface BackfillMediaBlobsReport {
  totalChecked: number;
  imported: number;
  skipped: number;
  missing: number;
  failed: number;
  missingSamples: string[];
  errorSamples: string[];
  errors?: BackfillBatchError[];
}

export interface BackfillMediaBlobsBatchReport extends BackfillMediaBlobsReport {
  cursor: number;
  limit: number;
  totalCandidates: number;
  processedInBatch: number;
  processedSoFar: number;
  nextCursor: number | null;
  done: boolean;
  errors: BackfillBatchError[];
}

export interface MediaHealthReport {
  mediaBlobsCount: number;
  expectedReferencedCount: number;
  storedReferencedCount: number;
  missingInDbCount: number;
  recoverableOnDiskCount: number;
  missingOnDiskCount: number;
  diskUploadCount: number;
  missingSamples: string[];
  lastBackfillAt: string | null;
  lastBackfillSummary: {
    totalCandidates: number;
    imported: number;
    skipped: number;
    missing: number;
    failed: number;
  } | null;
}

export class MediaBlobPersistenceError extends Error {
  fileKey: string;
  causeMessage: string;

  constructor(fileKey: string, causeMessage: string) {
    super(`Failed to persist /uploads/${fileKey} to media_blobs: ${causeMessage}`);
    this.name = 'MediaBlobPersistenceError';
    this.fileKey = fileKey;
    this.causeMessage = causeMessage;
  }
}

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
export const MEDIA_DIR = path.join(UPLOADS_ROOT, 'media');
export const WATERMARK_DIR = path.join(UPLOADS_ROOT, 'watermarks');
export const TEAM_DIR = path.join(UPLOADS_ROOT, 'team');
export const PACKAGES_DIR = path.join(UPLOADS_ROOT, 'packages');
export const VIDEO_DIR = path.join(UPLOADS_ROOT, 'video');
export const AUDIO_DIR = path.join(UPLOADS_ROOT, 'audio');

// Maximum single blob persisted inside MySQL LONGBLOB (safe under default 16MB max_allowed_packet)
export const MAX_DB_BLOB_BYTES = 12 * 1024 * 1024;
export const MAX_AV_UPLOAD_BYTES = 50 * 1024 * 1024;

let mediaBlobDb: DbClient | null = null;

/**
 * Attaches the active dual-DB client (MySQL or SQLite) so all uploaded media files
 * are persistently mirrored into `media_blobs` and survive ephemeral disk redeploys.
 */
export function attachMediaBlobDb(db: DbClient): void {
  mediaBlobDb = db;
}

export function ensureUploadDirs(): void {
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  fs.mkdirSync(WATERMARK_DIR, { recursive: true });
  fs.mkdirSync(TEAM_DIR, { recursive: true });
  fs.mkdirSync(PACKAGES_DIR, { recursive: true });
  fs.mkdirSync(VIDEO_DIR, { recursive: true });
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
}

const ALLOWED_IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
};

const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);

const ALLOWED_FAVICON_MIME_TO_EXT: Record<string, string> = {
  ...ALLOWED_IMAGE_MIME_TO_EXT,
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
};

const ALLOWED_VIDEO_MIME_TO_EXT: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

const ALLOWED_AUDIO_MIME_TO_EXT: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/wave': '.wav',
  'audio/x-wav': '.wav',
};

const EXT_TO_MIME: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

export const SAFE_SERVABLE_UPLOAD_MIMES = new Set<string>([
  'image/webp',
  'image/png',
  'image/jpeg',
  'image/avif',
  'image/gif',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/wav',
]);

export function isAllowedImageMime(mime: string, allowIco = false): boolean {
  const lower = String(mime || '').toLowerCase().trim();
  const table = allowIco ? ALLOWED_FAVICON_MIME_TO_EXT : ALLOWED_IMAGE_MIME_TO_EXT;
  return Object.prototype.hasOwnProperty.call(table, lower);
}

export function isAllowedImageFilename(filename: string, allowIco = false): boolean {
  const ext = path.extname(String(filename || '')).toLowerCase();
  if (!ext) return true; // allow blobs without extension if MIME + magic bytes pass
  if (allowIco && ext === '.ico') return true;
  return ALLOWED_IMAGE_EXTS.has(ext);
}

export function isAllowedVideoMime(mime: string): boolean {
  const lower = String(mime || '').toLowerCase().trim();
  return Object.prototype.hasOwnProperty.call(ALLOWED_VIDEO_MIME_TO_EXT, lower);
}

export function isAllowedAudioMime(mime: string): boolean {
  const lower = String(mime || '').toLowerCase().trim();
  return Object.prototype.hasOwnProperty.call(ALLOWED_AUDIO_MIME_TO_EXT, lower);
}

export function isAllowedAudioVideoMime(mime: string): boolean {
  return isAllowedVideoMime(mime) || isAllowedAudioMime(mime);
}

export function isAllowedAudioVideoFilename(filename: string): boolean {
  const ext = path.extname(String(filename || '')).toLowerCase();
  if (!ext) return true;
  return ext === '.mp4' || ext === '.webm' || ext === '.mp3' || ext === '.wav';
}

export function inferMimeTypeFromKey(
  fileKey: string,
  fallback = 'application/octet-stream'
): string {
  const ext = path.extname(fileKey).toLowerCase();
  return EXT_TO_MIME[ext] || fallback;
}

/**
 * Normalizes a `/uploads/...` URL or relative path into a strictly confined POSIX `file_key`
 * (e.g. `media/123-large.webp`). Rejects path traversal, null bytes, or paths outside UPLOADS_ROOT.
 */
export function normalizeUploadFileKey(input: string | null | undefined): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.includes('\0') || trimmed.includes('\\')) return null;

  let stripped = trimmed;
  if (stripped.startsWith('/uploads/')) {
    stripped = stripped.slice('/uploads/'.length);
  } else if (stripped.startsWith('/')) {
    stripped = stripped.replace(/^\/+/, '');
  }

  // Strip query string or fragment if present
  stripped = stripped.split('?')[0].split('#')[0];
  if (!stripped || stripped.length > 250) return null;

  // Reject hidden dotfiles or path traversal segments explicitly
  const segments = stripped.split('/');
  if (segments.some((seg) => !seg || seg === '.' || seg === '..' || seg.startsWith('.'))) {
    return null;
  }

  const resolved = path.resolve(UPLOADS_ROOT, stripped);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
    return null;
  }

  const relPosix = path.relative(UPLOADS_ROOT, resolved).split(path.sep).join('/');
  if (!relPosix || relPosix.startsWith('..') || relPosix.includes('..')) {
    return null;
  }
  return relPosix;
}

/**
 * Atomically persists a file buffer into `media_blobs` (MySQL LONGBLOB or SQLite BLOB).
 * Never fails silently: logs detailed diagnostics and throws on DB write failure.
 */
export async function saveMediaBlob(
  publicUrlOrKey: string,
  data: Buffer,
  mimeType?: string
): Promise<void> {
  if (!mediaBlobDb) {
    const err = new Error(
      `[MediaProcessor] mediaBlobDb is not attached — cannot persist ${publicUrlOrKey}`
    );
    console.error(err.message);
    throw err;
  }
  if (!Buffer.isBuffer(data) || data.length === 0) {
    const err = new Error(`[MediaProcessor] Refusing to persist empty buffer for ${publicUrlOrKey}`);
    console.error(err.message);
    throw err;
  }

  const fileKey = normalizeUploadFileKey(publicUrlOrKey);
  if (!fileKey) {
    const err = new Error(`[MediaProcessor] Invalid upload file key: ${publicUrlOrKey}`);
    console.error(err.message);
    throw err;
  }

  const safeMime = (mimeType || inferMimeTypeFromKey(fileKey, 'image/webp')).slice(0, 80);
  const sizeBytes = data.length;

  try {
    if (mediaBlobDb.mode === 'mysql') {
      await mediaBlobDb.execute(
        `INSERT INTO media_blobs (file_key, mime_type, data, size_bytes)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           mime_type = VALUES(mime_type),
           data = VALUES(data),
           size_bytes = VALUES(size_bytes)`,
        [fileKey, safeMime, data, sizeBytes]
      );
    } else {
      await mediaBlobDb.execute(
        `INSERT INTO media_blobs (file_key, mime_type, data, size_bytes)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(file_key) DO UPDATE SET
           mime_type = excluded.mime_type,
           data = excluded.data,
           size_bytes = excluded.size_bytes`,
        [fileKey, safeMime, data, sizeBytes]
      );
    }
  } catch (err) {
    const causeMessage = err instanceof Error ? err.message : String(err);
    console.error(
      `[MediaProcessor] Failed to persist media_blob (${fileKey}, ${sizeBytes} bytes, mode=${mediaBlobDb.mode}):`,
      err
    );
    throw new MediaBlobPersistenceError(fileKey, causeMessage);
  }
}

export async function loadMediaBlob(
  publicUrlOrKey: string
): Promise<{ fileKey: string; mimeType: string; data: Buffer; sizeBytes: number } | null> {
  if (!mediaBlobDb) {
    console.error('[MediaProcessor] loadMediaBlob called before mediaBlobDb was attached.');
    return null;
  }
  const fileKey = normalizeUploadFileKey(publicUrlOrKey);
  if (!fileKey) return null;

  try {
    const row = await mediaBlobDb.queryOne<{
      file_key: string;
      mime_type: string;
      data: Buffer | Uint8Array;
      size_bytes: number;
    }>('SELECT file_key, mime_type, data, size_bytes FROM media_blobs WHERE file_key = ? LIMIT 1', [
      fileKey,
    ]);
    if (!row || !row.data) return null;
    const buf = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
    if (buf.length === 0) return null;
    return {
      fileKey: String(row.file_key || fileKey),
      mimeType: String(row.mime_type || inferMimeTypeFromKey(fileKey, 'application/octet-stream')),
      data: buf,
      sizeBytes: Number(row.size_bytes || buf.length),
    };
  } catch (err) {
    console.error(`[MediaProcessor] Failed to read media_blob (${fileKey}):`, err);
    return null;
  }
}

export async function deleteMediaBlob(publicUrlOrKey: string | null | undefined): Promise<void> {
  if (!mediaBlobDb || !publicUrlOrKey) return;
  const fileKey = normalizeUploadFileKey(publicUrlOrKey);
  if (!fileKey) return;
  try {
    await mediaBlobDb.execute('DELETE FROM media_blobs WHERE file_key = ?', [fileKey]);
  } catch (err) {
    console.error(`[MediaProcessor] Failed to delete media_blob (${fileKey}):`, err);
  }
}

function collectLocalUploadKeys(): Set<string> {
  const keys = new Set<string>();
  if (!fs.existsSync(UPLOADS_ROOT)) return keys;

  const stack: string[] = [UPLOADS_ROOT];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      if (!fullPath.startsWith(UPLOADS_ROOT + path.sep)) continue;
      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        const relKey = path.relative(UPLOADS_ROOT, fullPath).split(path.sep).join('/');
        const safeKey = normalizeUploadFileKey(relKey);
        if (safeKey) keys.add(safeKey);
      }
    }
  }
  return keys;
}

export const DEFAULT_BACKFILL_BATCH_LIMIT = 40;
export const MAX_BACKFILL_BATCH_LIMIT = 50;

/**
 * Collects all unique `/uploads/...` file keys referenced across database tables,
 * returned in deterministic sorted order.
 */
export async function collectReferencedUploadKeys(db: DbClient): Promise<string[]> {
  const referencedKeys = new Set<string>();
  const addUploadRef = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim().split('?')[0];
    if (!trimmed) return;
    if (trimmed.startsWith('/uploads/')) {
      const key = normalizeUploadFileKey(trimmed);
      if (key) referencedKeys.add(key);
    }
  };

  const [
    mediaRows,
    slideRows,
    wmRows,
    postRows,
    productRows,
    settingRows,
    teamRows,
    storyRows,
    packageCoverRows,
  ] = await Promise.all([
    db.query<{
      thumb_url: string;
      medium_url: string;
      large_url: string;
      video_embed_url: string | null;
    }>('SELECT thumb_url, medium_url, large_url, video_embed_url FROM media_items'),
    db.query<{ image_url: string }>('SELECT image_url FROM hero_slides'),
    db.query<{ logo_url: string }>('SELECT logo_url FROM watermark_settings'),
    db.query<{ cover_image_url: string; og_image_url: string; content_html: string }>(
      'SELECT cover_image_url, og_image_url, content_html FROM blog_posts'
    ),
    db.query<{ image_url: string }>('SELECT image_url FROM store_products'),
    db.query<{ setting_value: string }>('SELECT setting_value FROM site_settings'),
    db.query<{ photo_url: string | null }>(
      'SELECT photo_url FROM team_members WHERE photo_url IS NOT NULL'
    ),
    db.query<{ cover_image: string; gallery_json: string }>(
      'SELECT cover_image, gallery_json FROM stories'
    ),
    db
      .query<{ cover_image_url: string | null }>(
        'SELECT cover_image_url FROM packages WHERE cover_image_url IS NOT NULL'
      )
      .catch(() => [] as Array<{ cover_image_url: string | null }>),
  ]);

  for (const m of mediaRows) {
    addUploadRef(m.thumb_url);
    addUploadRef(m.medium_url);
    addUploadRef(m.large_url);
    addUploadRef(m.video_embed_url);
  }
  for (const s of slideRows) addUploadRef(s.image_url);
  for (const w of wmRows) addUploadRef(w.logo_url);
  for (const p of postRows) {
    addUploadRef(p.cover_image_url);
    addUploadRef(p.og_image_url);
    const matches = String(p.content_html || '').match(/\/uploads\/[^\s"'<>]+/g);
    if (matches) matches.forEach(addUploadRef);
  }
  for (const sp of productRows) addUploadRef(sp.image_url);
  for (const st of settingRows) addUploadRef(st.setting_value);
  for (const tm of teamRows) addUploadRef(tm.photo_url);
  for (const st of storyRows) {
    addUploadRef(st.cover_image);
    try {
      const parsed = JSON.parse(String(st.gallery_json || '[]'));
      if (Array.isArray(parsed)) parsed.forEach(addUploadRef);
    } catch {
      /* ignore non-JSON gallery */
    }
  }
  for (const pkg of packageCoverRows) addUploadRef(pkg.cover_image_url);

  return Array.from(referencedKeys).sort();
}

/**
 * Chunked, idempotent backfill: processes at most `limit` (default 40, max 50) candidate
 * upload keys per call starting from `cursor`, reading and persisting one file at a time
 * so large recoveries never time out or exhaust memory.
 */
export async function backfillMediaBlobsBatch(
  dbClient?: DbClient,
  options: { cursor?: number; limit?: number } = {}
): Promise<BackfillMediaBlobsBatchReport> {
  const db = dbClient || mediaBlobDb;
  if (!db) {
    throw new Error('Database client is not attached for media_blobs backfill.');
  }
  if (!mediaBlobDb) {
    mediaBlobDb = db;
  }

  const rawLimit = Number(options.limit);
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(MAX_BACKFILL_BATCH_LIMIT, Math.floor(rawLimit)))
    : DEFAULT_BACKFILL_BATCH_LIMIT;
  const rawCursor = Number(options.cursor);
  const cursor = Number.isFinite(rawCursor) && rawCursor >= 0 ? Math.floor(rawCursor) : 0;

  const candidateSet = new Set<string>(await collectReferencedUploadKeys(db));
  for (const diskKey of collectLocalUploadKeys()) {
    candidateSet.add(diskKey);
  }
  const allCandidateKeys = Array.from(candidateSet).sort();
  const totalCandidates = allCandidateKeys.length;
  const batchKeys = allCandidateKeys.slice(cursor, cursor + limit);

  // Check only this batch's keys against media_blobs for low memory overhead
  const existingKeys = new Set<string>();
  if (batchKeys.length > 0) {
    const placeholders = batchKeys.map(() => '?').join(', ');
    const existingRows = await db.query<{ file_key: string }>(
      `SELECT file_key FROM media_blobs WHERE file_key IN (${placeholders})`,
      batchKeys
    );
    for (const r of existingRows) {
      if (r.file_key) existingKeys.add(String(r.file_key));
    }
  }

  let imported = 0;
  let skipped = 0;
  let missing = 0;
  let failed = 0;
  const missingSamples: string[] = [];
  const errors: BackfillBatchError[] = [];
  const errorSamples: string[] = [];

  for (const key of batchKeys) {
    if (existingKeys.has(key)) {
      skipped += 1;
      continue;
    }

    const diskPath = path.resolve(UPLOADS_ROOT, key);
    if (
      !diskPath.startsWith(UPLOADS_ROOT + path.sep) ||
      !fs.existsSync(diskPath) ||
      !fs.statSync(diskPath).isFile()
    ) {
      missing += 1;
      if (missingSamples.length < 50) missingSamples.push(`/uploads/${key}`);
      continue;
    }

    try {
      const stat = fs.statSync(diskPath);
      if (stat.size <= 0) {
        missing += 1;
        if (missingSamples.length < 50) missingSamples.push(`/uploads/${key}`);
        continue;
      }
      if (stat.size > MAX_DB_BLOB_BYTES) {
        skipped += 1;
        continue;
      }
      const buf = fs.readFileSync(diskPath);
      const mimeType = inferMimeTypeFromKey(key, 'image/webp');
      await saveMediaBlob(key, buf, mimeType);
      existingKeys.add(key);
      imported += 1;
    } catch (err) {
      failed += 1;
      const msg = err instanceof Error ? err.message : String(err);
      const filePath = `/uploads/${key}`;
      console.error(`[MediaBackfill] Failed to import ${filePath}:`, err);
      if (errors.length < 25) errors.push({ filePath, error: msg });
      if (errorSamples.length < 25) errorSamples.push(`${filePath}: ${msg}`);
    }
  }

  const processedInBatch = batchKeys.length;
  const processedSoFar = Math.min(totalCandidates, cursor + processedInBatch);
  const done = processedSoFar >= totalCandidates || processedInBatch === 0;
  const nextCursor = done ? null : processedSoFar;

  return {
    cursor,
    limit,
    totalCandidates,
    totalChecked: processedInBatch,
    processedInBatch,
    processedSoFar,
    nextCursor,
    done,
    imported,
    skipped,
    missing,
    failed,
    missingSamples,
    errorSamples,
    errors,
  };
}

/**
 * Persists the last backfill timestamp & summary in site_settings (no destructive migrations).
 */
export async function recordLastBackfillSummary(
  db: DbClient,
  summary: {
    totalCandidates: number;
    imported: number;
    skipped: number;
    missing: number;
    failed: number;
  }
): Promise<string> {
  const nowIso = new Date().toISOString();
  const entries: Array<[string, string]> = [
    ['media_last_backfill_at', nowIso],
    ['media_last_backfill_summary', JSON.stringify(summary)],
  ];
  for (const [k, v] of entries) {
    if (db.mode === 'mysql') {
      await db.execute(
        'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
        [k, v]
      );
    } else {
      await db.execute(
        'INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value',
        [k, v]
      );
    }
  }
  return nowIso;
}

/**
 * Returns live Media Health metrics for Admin Settings -> Backups:
 * total blobs stored in DB, expected referenced uploads, how many are missing from DB,
 * how many missing items can be recovered from local uploads/ right now, and last backfill info.
 */
export async function getMediaHealthStats(dbClient?: DbClient): Promise<MediaHealthReport> {
  const db = dbClient || mediaBlobDb;
  if (!db) {
    throw new Error('Database client is not attached for media health check.');
  }

  const [referencedKeys, blobKeyRows, metaRows] = await Promise.all([
    collectReferencedUploadKeys(db),
    db.query<{ file_key: string }>('SELECT file_key FROM media_blobs'),
    db.query<{ setting_key: string; setting_value: string }>(
      "SELECT setting_key, setting_value FROM site_settings WHERE setting_key IN ('media_last_backfill_at', 'media_last_backfill_summary')"
    ),
  ]);

  const diskKeys = collectLocalUploadKeys();
  const storedKeySet = new Set<string>(blobKeyRows.map((r) => String(r.file_key || '')));

  let storedReferencedCount = 0;
  let missingInDbCount = 0;
  let recoverableOnDiskCount = 0;
  let missingOnDiskCount = 0;
  const missingSamples: string[] = [];

  for (const key of referencedKeys) {
    if (storedKeySet.has(key)) {
      storedReferencedCount += 1;
    } else {
      missingInDbCount += 1;
      if (diskKeys.has(key)) {
        recoverableOnDiskCount += 1;
      } else {
        missingOnDiskCount += 1;
      }
      if (missingSamples.length < 25) {
        missingSamples.push(`/uploads/${key}`);
      }
    }
  }

  const metaMap = new Map(metaRows.map((r) => [String(r.setting_key), String(r.setting_value || '')]));
  const lastBackfillAt = metaMap.get('media_last_backfill_at') || null;
  let lastBackfillSummary: MediaHealthReport['lastBackfillSummary'] = null;
  const rawSummary = metaMap.get('media_last_backfill_summary');
  if (rawSummary) {
    try {
      const parsed = JSON.parse(rawSummary) as Record<string, unknown>;
      lastBackfillSummary = {
        totalCandidates: Number(parsed.totalCandidates || 0),
        imported: Number(parsed.imported || 0),
        skipped: Number(parsed.skipped || 0),
        missing: Number(parsed.missing || 0),
        failed: Number(parsed.failed || 0),
      };
    } catch {
      lastBackfillSummary = null;
    }
  }

  return {
    mediaBlobsCount: storedKeySet.size,
    expectedReferencedCount: referencedKeys.length,
    storedReferencedCount,
    missingInDbCount,
    recoverableOnDiskCount,
    missingOnDiskCount,
    diskUploadCount: diskKeys.size,
    missingSamples,
    lastBackfillAt,
    lastBackfillSummary,
  };
}

/**
 * Full backfill helper that delegates to sequential 50-file batches so memory stays flat.
 */
export async function backfillReferencedUploadsToMediaBlobs(
  dbClient?: DbClient
): Promise<BackfillMediaBlobsReport> {
  const db = dbClient || mediaBlobDb;
  if (!db) {
    throw new Error('Database client is not attached for media_blobs backfill.');
  }
  let cursor = 0;
  let totalChecked = 0;
  let imported = 0;
  let skipped = 0;
  let missing = 0;
  let failed = 0;
  const missingSamples: string[] = [];
  const errorSamples: string[] = [];
  const errors: BackfillBatchError[] = [];

  for (;;) {
    const batch = await backfillMediaBlobsBatch(db, { cursor, limit: MAX_BACKFILL_BATCH_LIMIT });
    totalChecked += batch.processedInBatch;
    imported += batch.imported;
    skipped += batch.skipped;
    missing += batch.missing;
    failed += batch.failed;
    for (const s of batch.missingSamples) {
      if (missingSamples.length < 100) missingSamples.push(s);
    }
    for (const e of batch.errorSamples) {
      if (errorSamples.length < 25) errorSamples.push(e);
    }
    for (const errObj of batch.errors) {
      if (errors.length < 25) errors.push(errObj);
    }
    if (batch.done || batch.nextCursor === null) break;
    cursor = batch.nextCursor;
  }

  return {
    totalChecked,
    imported,
    skipped,
    missing,
    failed,
    missingSamples,
    errorSamples,
    errors,
  };
}

/**
 * Startup convenience wrapper to mirror any local files under `uploads/` into `media_blobs`.
 */
export async function backfillLocalUploadsToMediaBlobs(): Promise<number> {
  if (!mediaBlobDb || !fs.existsSync(UPLOADS_ROOT)) return 0;
  const report = await backfillReferencedUploadsToMediaBlobs(mediaBlobDb);
  if (report.imported > 0 || report.failed > 0) {
    console.log(
      `[PK Photography] Startup media_blobs backfill: imported=${report.imported}, skipped=${report.skipped}, missing=${report.missing}, failed=${report.failed}`
    );
  }
  return report.imported;
}

/**
 * Writes a processed asset to BOTH local disk (`uploads/<subdir>/<filename>`) AND `media_blobs`.
 * Throws if either disk or database persistence fails (never silent).
 */
async function persistUploadAsset(
  targetDir: string,
  subDirName: string,
  filename: string,
  buffer: Buffer,
  mimeType: string,
  options: { persistToDb?: boolean } = {}
): Promise<{ url: string; persistedToDb: boolean }> {
  ensureUploadDirs();
  const fullPath = path.join(targetDir, filename);
  if (!fullPath.startsWith(UPLOADS_ROOT + path.sep)) {
    throw new Error('Refusing to write upload outside UPLOADS_ROOT.');
  }
  fs.writeFileSync(fullPath, buffer);
  const fileKey = `${subDirName}/${filename}`;
  const shouldPersist = options.persistToDb !== false && buffer.length <= MAX_DB_BLOB_BYTES;
  if (shouldPersist) {
    await saveMediaBlob(fileKey, buffer, mimeType);
    return { url: `/uploads/${fileKey}`, persistedToDb: true };
  }
  return { url: `/uploads/${fileKey}`, persistedToDb: false };
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function mapPositionToGravity(position: WatermarkPosition): string {
  switch (position) {
    case 'bottom-left':
      return 'southwest';
    case 'center':
      return 'center';
    case 'top-right':
      return 'northeast';
    case 'bottom-right':
    default:
      return 'southeast';
  }
}

function resolveConfinedUploadPath(publicUrl: string): string | null {
  const fileKey = normalizeUploadFileKey(publicUrl);
  if (!fileKey || !publicUrl.startsWith('/uploads/')) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_ROOT, fileKey);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

export function safeDeleteUploadUrl(publicUrl: string | null | undefined): void {
  if (!publicUrl) return;
  const resolved = resolveConfinedUploadPath(publicUrl);
  if (resolved) {
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        fs.unlinkSync(resolved);
      }
    } catch (err) {
      console.warn('[MediaProcessor] Could not delete upload file:', err);
    }
  }
  // Also purge from persistent `media_blobs` so DB stays lean
  void deleteMediaBlob(publicUrl);
}

export function deleteMediaFiles(urls: {
  thumbUrl?: string | null;
  mediumUrl?: string | null;
  largeUrl?: string | null;
}): void {
  const unique = new Set(
    [urls.thumbUrl, urls.mediumUrl, urls.largeUrl].filter((u): u is string => Boolean(u))
  );
  for (const url of unique) {
    safeDeleteUploadUrl(url);
  }
}

export function hasValidImageSignature(buffer: Buffer, allowIco = false): boolean {
  if (!buffer || buffer.length < 4) return false;
  // ICO: 00 00 01 00
  if (
    allowIco &&
    buffer[0] === 0x00 &&
    buffer[1] === 0x00 &&
    buffer[2] === 0x01 &&
    buffer[3] === 0x00
  ) {
    return true;
  }
  if (buffer.length < 12) return false;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG: 89 50 4E 47
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return true;
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  // AVIF/HEIF: ....ftyp
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') return true;
  return false;
}

export function hasValidVideoSignature(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  const lower = mimeType.toLowerCase().trim();
  if (lower === 'video/mp4') {
    return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (lower === 'video/webm') {
    // EBML header: 1A 45 DF A3
    return (
      buffer[0] === 0x1a &&
      buffer[1] === 0x45 &&
      buffer[2] === 0xdf &&
      buffer[3] === 0xa3
    );
  }
  return false;
}

export function hasValidAudioSignature(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  const lower = mimeType.toLowerCase().trim();
  if (lower === 'audio/mpeg' || lower === 'audio/mp3') {
    // ID3 tag header ("ID3") or MPEG audio frame sync (0xFF followed by 0xE0 mask)
    const hasId3 =
      buffer[0] === 0x49 && buffer[1] === 0x44 && buffer[2] === 0x33;
    const hasFrameSync = buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
    return hasId3 || hasFrameSync;
  }
  if (lower === 'audio/wav' || lower === 'audio/wave' || lower === 'audio/x-wav') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WAVE'
    );
  }
  return false;
}

export function assertValidImageFile(
  buffer: Buffer,
  mimeType: string,
  originalFilename?: string,
  allowIco = false
): void {
  if (!isAllowedImageMime(mimeType, allowIco)) {
    throw new Error('Unsupported image MIME type. Only JPEG, PNG, WebP, and AVIF are allowed.');
  }
  if (originalFilename && !isAllowedImageFilename(originalFilename, allowIco)) {
    throw new Error('Unsupported image file extension.');
  }
  if (!hasValidImageSignature(buffer, allowIco)) {
    throw new Error('Uploaded file content does not match a valid image signature.');
  }
}

async function buildWatermarkOverlay(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sharpLib: any,
  targetWidth: number,
  config: WatermarkConfig
): Promise<Buffer | null> {
  const clampedOpacity = Math.min(1, Math.max(0.1, Number(config.opacity) || 0.45));

  if (config.mode === 'logo' && config.logoUrl) {
    const logoPath = resolveConfinedUploadPath(config.logoUrl);
    let logoInput: string | Buffer | null = null;
    if (logoPath && fs.existsSync(logoPath)) {
      logoInput = logoPath;
    } else if (config.logoUrl.startsWith('/uploads/')) {
      const blob = await loadMediaBlob(config.logoUrl);
      if (blob) {
        logoInput = blob.data;
      }
    }

    if (logoInput) {
      try {
        const logoWidth = Math.max(90, Math.round(targetWidth * 0.22));
        const { data, info } = await sharpLib(logoInput)
          .resize({ width: logoWidth, withoutEnlargement: true })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });

        for (let i = 3; i < data.length; i += 4) {
          data[i] = Math.round(data[i] * clampedOpacity);
        }

        const pad = Math.max(16, Math.round(targetWidth * 0.025));
        return await sharpLib(data, {
          raw: {
            width: info.width,
            height: info.height,
            channels: 4,
          },
        })
          .extend({
            top: pad,
            bottom: pad,
            left: pad,
            right: pad,
            background: { r: 0, g: 0, b: 0, alpha: 0 },
          })
          .png()
          .toBuffer();
      } catch (err) {
        console.warn('[MediaProcessor] Logo watermark fallback to text:', err);
      }
    }
  }

  const label = escapeXml((config.text || 'PK Photography').trim().slice(0, 60));
  const fontSize = Math.max(18, Math.round(targetWidth * 0.032));
  const paddingX = Math.max(20, Math.round(targetWidth * 0.03));
  const paddingY = Math.max(16, Math.round(targetWidth * 0.025));
  const svgWidth = Math.min(targetWidth, Math.round(label.length * fontSize * 0.68 + paddingX * 2));
  const svgHeight = Math.round(fontSize * 1.7 + paddingY * 2);

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}">
      <defs>
        <filter id="shadow" x="-10%" y="-10%" width="130%" height="130%">
          <feDropShadow dx="0" dy="1" stdDeviation="2" flood-color="#000000" flood-opacity="0.7" />
        </filter>
      </defs>
      <text
        x="50%"
        y="55%"
        dominant-baseline="middle"
        text-anchor="middle"
        font-family="Georgia, 'Times New Roman', serif"
        font-size="${fontSize}"
        letter-spacing="2"
        fill="#FFFFFF"
        fill-opacity="${clampedOpacity.toFixed(2)}"
        filter="url(#shadow)"
      >${label}</text>
    </svg>
  `;

  return Buffer.from(svg);
}

export async function processUploadedImage(
  buffer: Buffer,
  mimeType: string,
  options: {
    applyWatermark: boolean;
    watermark: WatermarkConfig;
    originalFilename?: string;
    allowIco?: boolean;
  }
): Promise<ProcessedImageResult> {
  assertValidImageFile(buffer, mimeType, options.originalFilename, Boolean(options.allowIco));
  ensureUploadDirs();
  const fileId = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;

  // ICO favicons should be persisted directly without sharp conversion
  const lowerMime = mimeType.toLowerCase().trim();
  if (options.allowIco && (lowerMime === 'image/x-icon' || lowerMime === 'image/vnd.microsoft.icon')) {
    const filename = `${fileId}.ico`;
    const persisted = await persistUploadAsset(MEDIA_DIR, 'media', filename, buffer, 'image/x-icon');
    return {
      thumbUrl: persisted.url,
      mediumUrl: persisted.url,
      largeUrl: persisted.url,
      isWatermarked: false,
      usedFallback: false,
    };
  }

  let thumbBuf: Buffer;
  let medBuf: Buffer;
  let largeBuf: Buffer;
  let usedSharp = false;

  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;

    const basePipeline = sharp(buffer).rotate();
    const meta = await basePipeline.metadata();
    const origWidth = meta.width || 1920;

    thumbBuf = await sharp(buffer)
      .rotate()
      .resize({ width: 400, withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();

    const gravity = mapPositionToGravity(options.watermark.position);

    const medWidth = Math.min(origWidth, 1000);
    let medPipeline = sharp(buffer)
      .rotate()
      .resize({ width: 1000, withoutEnlargement: true });

    if (options.applyWatermark) {
      const medOverlay = await buildWatermarkOverlay(sharp, medWidth, options.watermark);
      if (medOverlay) {
        medPipeline = medPipeline.composite([{ input: medOverlay, gravity }]);
      }
    }
    medBuf = await medPipeline.webp({ quality: 82 }).toBuffer();

    const largeWidth = Math.min(origWidth, 1920);
    let largePipeline = sharp(buffer)
      .rotate()
      .resize({ width: 1920, withoutEnlargement: true });

    if (options.applyWatermark) {
      const largeOverlay = await buildWatermarkOverlay(sharp, largeWidth, options.watermark);
      if (largeOverlay) {
        largePipeline = largePipeline.composite([{ input: largeOverlay, gravity }]);
      }
    }
    largeBuf = await largePipeline.webp({ quality: 88 }).toBuffer();
    usedSharp = true;
  } catch (err) {
    console.warn('[MediaProcessor] sharp unavailable or failed, using verified raw image fallback:', err);
    const ext = ALLOWED_IMAGE_MIME_TO_EXT[lowerMime] || '.jpg';
    const rawFile = `${fileId}${ext}`;
    const safeMime = inferMimeTypeFromKey(rawFile, 'image/jpeg');
    const persisted = await persistUploadAsset(MEDIA_DIR, 'media', rawFile, buffer, safeMime);
    return {
      thumbUrl: persisted.url,
      mediumUrl: persisted.url,
      largeUrl: persisted.url,
      isWatermarked: false,
      usedFallback: true,
    };
  }

  if (usedSharp) {
    const thumbFile = `${fileId}-thumb.webp`;
    const mediumFile = `${fileId}-medium.webp`;
    const largeFile = `${fileId}-large.webp`;
    const [thumbSaved, medSaved, largeSaved] = await Promise.all([
      persistUploadAsset(MEDIA_DIR, 'media', thumbFile, thumbBuf!, 'image/webp'),
      persistUploadAsset(MEDIA_DIR, 'media', mediumFile, medBuf!, 'image/webp'),
      persistUploadAsset(MEDIA_DIR, 'media', largeFile, largeBuf!, 'image/webp'),
    ]);
    return {
      thumbUrl: thumbSaved.url,
      mediumUrl: medSaved.url,
      largeUrl: largeSaved.url,
      isWatermarked: options.applyWatermark,
      usedFallback: false,
    };
  }

  throw new Error('Failed to process uploaded image.');
}

/**
 * Validates and persists uploaded MP4/WebM video or MP3/WAV audio with random filenames.
 * Files <= 12MB are stored on BOTH local disk and `media_blobs` for redeploy safety.
 */
export async function processUploadedVideoOrAudio(
  buffer: Buffer,
  mimeType: string,
  originalFilename?: string
): Promise<ProcessedAudioVideoResult> {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Uploaded media file is empty.');
  }
  if (buffer.length > MAX_AV_UPLOAD_BYTES) {
    throw new Error(
      'Uploaded video/audio exceeds the 50MB direct upload limit. Use an external URL for larger videos.'
    );
  }
  if (originalFilename && !isAllowedAudioVideoFilename(originalFilename)) {
    throw new Error('Only MP4, WebM, MP3, and WAV files are allowed.');
  }

  const lowerMime = String(mimeType || '').toLowerCase().trim();
  const isVideo = isAllowedVideoMime(lowerMime);
  const isAudio = isAllowedAudioMime(lowerMime);

  if (!isVideo && !isAudio) {
    throw new Error('Unsupported media type. Allowed: MP4, WebM video and MP3, WAV audio.');
  }

  if (isVideo && !hasValidVideoSignature(buffer, lowerMime)) {
    throw new Error('File contents do not match a valid MP4 or WebM video signature.');
  }
  if (isAudio && !hasValidAudioSignature(buffer, lowerMime)) {
    throw new Error('File contents do not match a valid MP3 or WAV audio signature.');
  }

  ensureUploadDirs();
  const rand = crypto.randomBytes(8).toString('hex');
  if (isVideo) {
    const ext = ALLOWED_VIDEO_MIME_TO_EXT[lowerMime];
    const safeMime = ext === '.webm' ? 'video/webm' : 'video/mp4';
    const filename = `vid-${Date.now()}-${rand}${ext}`;
    const saved = await persistUploadAsset(VIDEO_DIR, 'video', filename, buffer, safeMime, {
      persistToDb: buffer.length <= MAX_DB_BLOB_BYTES,
    });
    return {
      mediaType: 'video',
      url: saved.url,
      mimeType: safeMime,
      sizeBytes: buffer.length,
      persistedToDb: saved.persistedToDb,
    };
  }

  const ext = ALLOWED_AUDIO_MIME_TO_EXT[lowerMime];
  const safeMime = ext === '.wav' ? 'audio/wav' : 'audio/mpeg';
  const filename = `aud-${Date.now()}-${rand}${ext}`;
  const saved = await persistUploadAsset(AUDIO_DIR, 'audio', filename, buffer, safeMime, {
    persistToDb: buffer.length <= MAX_DB_BLOB_BYTES,
  });
  return {
    mediaType: 'audio',
    url: saved.url,
    mimeType: safeMime,
    sizeBytes: buffer.length,
    persistedToDb: saved.persistedToDb,
  };
}

export async function saveWatermarkLogo(
  buffer: Buffer,
  mimeType: string,
  originalFilename?: string
): Promise<string> {
  assertValidImageFile(buffer, mimeType, originalFilename);
  ensureUploadDirs();
  const fileId = `wm-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

  let outputBuf: Buffer;
  let filename: string;
  let outputMime: string;

  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;
    filename = `${fileId}.png`;
    outputBuf = await sharp(buffer)
      .resize({ width: 600, withoutEnlargement: true })
      .png()
      .toBuffer();
    outputMime = 'image/png';
  } catch (err) {
    console.warn('[MediaProcessor] sharp unavailable for watermark logo, using raw image:', err);
    const ext = ALLOWED_IMAGE_MIME_TO_EXT[mimeType.toLowerCase()] || '.png';
    filename = `${fileId}${ext}`;
    outputBuf = buffer;
    outputMime = inferMimeTypeFromKey(filename, 'image/png');
  }

  const saved = await persistUploadAsset(WATERMARK_DIR, 'watermarks', filename, outputBuf, outputMime);
  return saved.url;
}

export async function processTeamPortrait(
  buffer: Buffer,
  mimeType: string,
  originalFilename?: string
): Promise<string> {
  assertValidImageFile(buffer, mimeType, originalFilename);
  ensureUploadDirs();
  const fileId = `team-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

  let outputBuf: Buffer;
  let filename: string;
  let outputMime: string;

  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;
    const meta = await sharp(buffer).metadata();
    if (!meta.width || !meta.height) {
      throw new Error('Could not decode uploaded image.');
    }

    filename = `${fileId}.webp`;
    outputBuf = await sharp(buffer)
      .rotate()
      .resize({
        width: 640,
        height: 640,
        fit: 'cover',
        position: 'top',
      })
      .webp({ quality: 86 })
      .toBuffer();
    outputMime = 'image/webp';
  } catch (err) {
    if (err instanceof Error && err.message.includes('Could not decode')) {
      throw err;
    }
    console.warn('[MediaProcessor] sharp unavailable for team portrait, storing verified raw image:', err);
    const ext = ALLOWED_IMAGE_MIME_TO_EXT[mimeType.toLowerCase()] || '.jpg';
    filename = `${fileId}${ext}`;
    outputBuf = buffer;
    outputMime = inferMimeTypeFromKey(filename, 'image/jpeg');
  }

  const saved = await persistUploadAsset(TEAM_DIR, 'team', filename, outputBuf, outputMime);
  return saved.url;
}

export async function processPackageCoverImage(
  buffer: Buffer,
  mimeType: string,
  coverKey: 'wedding' | 'outdoor' | 'item',
  originalFilename?: string
): Promise<string> {
  assertValidImageFile(buffer, mimeType, originalFilename);
  ensureUploadDirs();
  const safePrefix =
    coverKey === 'outdoor' ? 'outdoor' : coverKey === 'item' ? 'item' : 'wedding';
  const fileId = `pkg-${safePrefix}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

  let outputBuf: Buffer;
  let filename: string;
  let outputMime: string;

  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;
    const meta = await sharp(buffer).metadata();
    if (!meta.width || !meta.height) {
      throw new Error('Could not decode uploaded image.');
    }

    filename = `${fileId}.webp`;
    outputBuf = await sharp(buffer)
      .rotate()
      .resize({
        width: 1200,
        withoutEnlargement: true,
      })
      .webp({ quality: 86 })
      .toBuffer();
    outputMime = 'image/webp';
  } catch (err) {
    if (err instanceof Error && err.message.includes('Could not decode')) {
      throw err;
    }
    console.warn(
      '[MediaProcessor] sharp unavailable for package cover, storing verified raw image:',
      err
    );
    const ext = ALLOWED_IMAGE_MIME_TO_EXT[mimeType.toLowerCase()] || '.jpg';
    filename = `${fileId}${ext}`;
    outputBuf = buffer;
    outputMime = inferMimeTypeFromKey(filename, 'image/jpeg');
  }

  const saved = await persistUploadAsset(PACKAGES_DIR, 'packages', filename, outputBuf, outputMime);
  return saved.url;
}

const SEEDED_IMAGES_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

/**
 * Strictly confines readable media paths to either `/uploads/` or bundled `/src/assets/images/`.
 */
export function resolveReadableMediaPath(
  publicUrl: string,
  options: { uploadsOnly?: boolean } = {}
): string | null {
  if (!publicUrl || typeof publicUrl !== 'string') return null;

  if (publicUrl.startsWith('/uploads/')) {
    const fileKey = normalizeUploadFileKey(publicUrl);
    if (!fileKey) return null;
    const resolved = path.resolve(UPLOADS_ROOT, fileKey);
    if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) return null;
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return resolved;
    return null;
  }

  if (!options.uploadsOnly && publicUrl.startsWith('/src/assets/images/')) {
    const rel = publicUrl.replace(/^\/src\/assets\/images\//, '');
    const resolved = path.resolve(SEEDED_IMAGES_DIR, rel);
    if (!resolved.startsWith(SEEDED_IMAGES_DIR + path.sep)) return null;
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return resolved;
    return null;
  }

  return null;
}

/**
 * Restores a missing `/uploads/...` file from `media_blobs` back onto local disk if present,
 * returning the resolved local file path (or null if not found anywhere).
 */
export async function ensureLocalUploadFromBlob(publicUrl: string): Promise<string | null> {
  const existing = resolveReadableMediaPath(publicUrl, { uploadsOnly: true });
  if (existing) return existing;

  const blob = await loadMediaBlob(publicUrl);
  if (!blob) return null;

  const targetPath = path.resolve(UPLOADS_ROOT, blob.fileKey);
  if (!targetPath.startsWith(UPLOADS_ROOT + path.sep)) return null;

  try {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, blob.data);
    return targetPath;
  } catch (err) {
    console.error(`[MediaProcessor] Could not restore ${blob.fileKey} to disk:`, err);
    return null;
  }
}

/**
 * Renders a medium-resolution (1000px) watermarked JPEG/WebP buffer on the fly
 * when serving `low_res_watermarked` client proofing downloads.
 */
export async function renderWatermarkedDownloadBuffer(
  filePath: string,
  config: WatermarkConfig
): Promise<{ buffer: Buffer; contentType: string; extension: string }> {
  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;
    const rawBuffer = fs.readFileSync(filePath);
    const meta = await sharp(rawBuffer).metadata();
    const targetWidth = Math.min(meta.width || 1000, 1000);
    const overlay = await buildWatermarkOverlay(sharp, targetWidth, {
      ...config,
      text: config.text || 'PK Photography',
      opacity: Math.max(0.25, config.opacity || 0.45),
    });
    const gravity = mapPositionToGravity(config.position);

    let pipeline = sharp(rawBuffer).rotate().resize({ width: 1000, withoutEnlargement: true });
    if (overlay) {
      pipeline = pipeline.composite([{ input: overlay, gravity }]);
    }
    const output = await pipeline.jpeg({ quality: 84 }).toBuffer();
    return { buffer: output, contentType: 'image/jpeg', extension: '.jpg' };
  } catch {
    const fallback = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase() || '.jpg';
    const contentType =
      ext === '.webp' ? 'image/webp' : ext === '.png' ? 'image/png' : 'image/jpeg';
    return { buffer: fallback, contentType, extension: ext };
  }
}
