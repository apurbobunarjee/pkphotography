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

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
export const MEDIA_DIR = path.join(UPLOADS_ROOT, 'media');
export const WATERMARK_DIR = path.join(UPLOADS_ROOT, 'watermarks');
export const TEAM_DIR = path.join(UPLOADS_ROOT, 'team');
export const PACKAGES_DIR = path.join(UPLOADS_ROOT, 'packages');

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
}

const ALLOWED_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
};

const EXT_TO_MIME: Record<string, string> = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

export function isAllowedImageMime(mime: string): boolean {
  return Object.prototype.hasOwnProperty.call(ALLOWED_EXTENSIONS, mime.toLowerCase());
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

export async function saveMediaBlob(
  publicUrlOrKey: string,
  data: Buffer,
  mimeType?: string
): Promise<void> {
  if (!mediaBlobDb || !Buffer.isBuffer(data) || data.length === 0) return;
  const fileKey = normalizeUploadFileKey(publicUrlOrKey);
  if (!fileKey) return;

  const safeMime = (mimeType || inferMimeTypeFromKey(fileKey, 'image/webp')).slice(0, 80);
  const sizeBytes = data.length;

  try {
    const existing = await mediaBlobDb.queryOne<{ file_key: string }>(
      'SELECT file_key FROM media_blobs WHERE file_key = ? LIMIT 1',
      [fileKey]
    );
    if (existing) {
      await mediaBlobDb.execute(
        'UPDATE media_blobs SET mime_type = ?, data = ?, size_bytes = ? WHERE file_key = ?',
        [safeMime, data, sizeBytes, fileKey]
      );
    } else {
      await mediaBlobDb.execute(
        'INSERT INTO media_blobs (file_key, mime_type, data, size_bytes) VALUES (?, ?, ?, ?)',
        [fileKey, safeMime, data, sizeBytes]
      );
    }
  } catch (err) {
    console.warn(`[MediaProcessor] Failed to persist media_blob (${fileKey}):`, err);
  }
}

export async function loadMediaBlob(
  publicUrlOrKey: string
): Promise<{ fileKey: string; mimeType: string; data: Buffer; sizeBytes: number } | null> {
  if (!mediaBlobDb) return null;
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
      mimeType: String(row.mime_type || inferMimeTypeFromKey(fileKey, 'image/webp')),
      data: buf,
      sizeBytes: Number(row.size_bytes || buf.length),
    };
  } catch (err) {
    console.warn(`[MediaProcessor] Failed to read media_blob (${fileKey}):`, err);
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
    console.warn(`[MediaProcessor] Failed to delete media_blob (${fileKey}):`, err);
  }
}

/**
 * Ensures any local files already sitting under `uploads/` are mirrored into `media_blobs`
 * so pre-existing uploads also survive future Hostinger redeploys.
 */
export async function backfillLocalUploadsToMediaBlobs(): Promise<number> {
  if (!mediaBlobDb || !fs.existsSync(UPLOADS_ROOT)) return 0;

  let backedUp = 0;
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
        if (!safeKey) continue;

        try {
          const existing = await mediaBlobDb.queryOne<{ file_key: string }>(
            'SELECT file_key FROM media_blobs WHERE file_key = ? LIMIT 1',
            [safeKey]
          );
          if (!existing) {
            const buf = fs.readFileSync(fullPath);
            if (buf.length > 0) {
              await saveMediaBlob(safeKey, buf, inferMimeTypeFromKey(safeKey, 'image/webp'));
              backedUp += 1;
            }
          }
        } catch {
          /* skip unreadable file */
        }
      }
    }
  }

  return backedUp;
}

/**
 * Writes a processed image to BOTH local disk (`uploads/<subdir>/<filename>`) AND `media_blobs`.
 */
async function persistUploadAsset(
  targetDir: string,
  subDirName: string,
  filename: string,
  buffer: Buffer,
  mimeType: string
): Promise<string> {
  ensureUploadDirs();
  const fullPath = path.join(targetDir, filename);
  fs.writeFileSync(fullPath, buffer);
  const fileKey = `${subDirName}/${filename}`;
  await saveMediaBlob(fileKey, buffer, mimeType);
  return `/uploads/${fileKey}`;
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

        // Multiply alpha channel by configured opacity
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
  }
): Promise<ProcessedImageResult> {
  ensureUploadDirs();
  const fileId = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;

    // Validate & read metadata first
    const basePipeline = sharp(buffer).rotate();
    const meta = await basePipeline.metadata();
    const origWidth = meta.width || 1920;

    const thumbFile = `${fileId}-thumb.webp`;
    const mediumFile = `${fileId}-medium.webp`;
    const largeFile = `${fileId}-large.webp`;

    // 1. Thumbnail (400px, quality 75, no watermark for clean grid thumbnails)
    const thumbBuf = await sharp(buffer)
      .rotate()
      .resize({ width: 400, withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();
    const thumbUrl = await persistUploadAsset(MEDIA_DIR, 'media', thumbFile, thumbBuf, 'image/webp');

    const gravity = mapPositionToGravity(options.watermark.position);

    // 2. Medium (1000px, quality 82, optional watermark)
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
    const medBuf = await medPipeline.webp({ quality: 82 }).toBuffer();
    const mediumUrl = await persistUploadAsset(MEDIA_DIR, 'media', mediumFile, medBuf, 'image/webp');

    // 3. Large (1920px, quality 88, optional watermark)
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
    const largeBuf = await largePipeline.webp({ quality: 88 }).toBuffer();
    const largeUrl = await persistUploadAsset(MEDIA_DIR, 'media', largeFile, largeBuf, 'image/webp');

    return {
      thumbUrl,
      mediumUrl,
      largeUrl,
      isWatermarked: options.applyWatermark,
      usedFallback: false,
    };
  } catch (err) {
    console.warn('[MediaProcessor] sharp unavailable or failed, using raw storage fallback:', err);
    const ext = ALLOWED_EXTENSIONS[mimeType.toLowerCase()] || '.jpg';
    const rawFile = `${fileId}${ext}`;
    const safeMime = inferMimeTypeFromKey(rawFile, mimeType || 'image/jpeg');
    const url = await persistUploadAsset(MEDIA_DIR, 'media', rawFile, buffer, safeMime);
    return {
      thumbUrl: url,
      mediumUrl: url,
      largeUrl: url,
      isWatermarked: false,
      usedFallback: true,
    };
  }
}

export async function saveWatermarkLogo(buffer: Buffer, mimeType: string): Promise<string> {
  ensureUploadDirs();
  const fileId = `wm-${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;

  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;
    const filename = `${fileId}.png`;
    const pngBuf = await sharp(buffer)
      .resize({ width: 600, withoutEnlargement: true })
      .png()
      .toBuffer();
    return await persistUploadAsset(WATERMARK_DIR, 'watermarks', filename, pngBuf, 'image/png');
  } catch {
    const ext = ALLOWED_EXTENSIONS[mimeType.toLowerCase()] || '.png';
    const filename = `${fileId}${ext}`;
    const safeMime = inferMimeTypeFromKey(filename, mimeType || 'image/png');
    return await persistUploadAsset(WATERMARK_DIR, 'watermarks', filename, buffer, safeMime);
  }
}

function hasValidImageSignature(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 12) return false;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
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

export async function processTeamPortrait(buffer: Buffer, mimeType: string): Promise<string> {
  if (!isAllowedImageMime(mimeType) || !hasValidImageSignature(buffer)) {
    throw new Error('Unsupported or invalid image file. Please upload a valid JPEG, PNG, WebP, or AVIF photo.');
  }
  ensureUploadDirs();
  const fileId = `team-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;
    const meta = await sharp(buffer).metadata();
    if (!meta.width || !meta.height) {
      throw new Error('Could not decode uploaded image.');
    }

    const filename = `${fileId}.webp`;
    const webpBuf = await sharp(buffer)
      .rotate()
      .resize({
        width: 640,
        height: 640,
        fit: 'cover',
        position: 'top',
      })
      .webp({ quality: 86 })
      .toBuffer();

    return await persistUploadAsset(TEAM_DIR, 'team', filename, webpBuf, 'image/webp');
  } catch (err) {
    if (err instanceof Error && err.message.includes('Could not decode')) {
      throw err;
    }
    console.warn('[MediaProcessor] sharp unavailable for team portrait, storing verified raw image:', err);
    const ext = ALLOWED_EXTENSIONS[mimeType.toLowerCase()] || '.jpg';
    const filename = `${fileId}${ext}`;
    const safeMime = inferMimeTypeFromKey(filename, mimeType || 'image/jpeg');
    return await persistUploadAsset(TEAM_DIR, 'team', filename, buffer, safeMime);
  }
}

export async function processPackageCoverImage(
  buffer: Buffer,
  mimeType: string,
  coverKey: 'wedding' | 'outdoor'
): Promise<string> {
  if (!isAllowedImageMime(mimeType) || !hasValidImageSignature(buffer)) {
    throw new Error(
      'Unsupported or invalid image file. Please upload a valid JPEG, PNG, WebP, or AVIF photo.'
    );
  }
  ensureUploadDirs();
  const safePrefix = coverKey === 'outdoor' ? 'outdoor' : 'wedding';
  const fileId = `pkg-${safePrefix}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;

  try {
    const sharpModule = await import('sharp');
    const sharp = sharpModule.default;
    const meta = await sharp(buffer).metadata();
    if (!meta.width || !meta.height) {
      throw new Error('Could not decode uploaded image.');
    }

    const filename = `${fileId}.webp`;
    const webpBuf = await sharp(buffer)
      .rotate()
      .resize({
        width: 1200,
        withoutEnlargement: true,
      })
      .webp({ quality: 86 })
      .toBuffer();

    return await persistUploadAsset(PACKAGES_DIR, 'packages', filename, webpBuf, 'image/webp');
  } catch (err) {
    if (err instanceof Error && err.message.includes('Could not decode')) {
      throw err;
    }
    console.warn(
      '[MediaProcessor] sharp unavailable for package cover, storing verified raw image:',
      err
    );
    const ext = ALLOWED_EXTENSIONS[mimeType.toLowerCase()] || '.jpg';
    const filename = `${fileId}${ext}`;
    const safeMime = inferMimeTypeFromKey(filename, mimeType || 'image/jpeg');
    return await persistUploadAsset(PACKAGES_DIR, 'packages', filename, buffer, safeMime);
  }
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
  } catch {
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
