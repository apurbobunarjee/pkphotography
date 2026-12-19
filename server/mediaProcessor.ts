import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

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

export function isAllowedImageMime(mime: string): boolean {
  return Object.prototype.hasOwnProperty.call(ALLOWED_EXTENSIONS, mime.toLowerCase());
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
  if (!publicUrl || !publicUrl.startsWith('/uploads/')) {
    return null;
  }
  const relativePart = publicUrl.replace(/^\/uploads\//, '');
  const resolved = path.resolve(UPLOADS_ROOT, relativePart);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
    return null;
  }
  return resolved;
}

export function safeDeleteUploadUrl(publicUrl: string | null | undefined): void {
  if (!publicUrl) return;
  const resolved = resolveConfinedUploadPath(publicUrl);
  if (!resolved) return;
  try {
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      fs.unlinkSync(resolved);
    }
  } catch (err) {
    console.warn('[MediaProcessor] Could not delete upload file:', err);
  }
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
    if (logoPath && fs.existsSync(logoPath)) {
      try {
        const logoWidth = Math.max(90, Math.round(targetWidth * 0.22));
        const { data, info } = await sharpLib(logoPath)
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
    await sharp(buffer)
      .rotate()
      .resize({ width: 400, withoutEnlargement: true })
      .webp({ quality: 75 })
      .toFile(path.join(MEDIA_DIR, thumbFile));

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
    await medPipeline.webp({ quality: 82 }).toFile(path.join(MEDIA_DIR, mediumFile));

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
    await largePipeline.webp({ quality: 88 }).toFile(path.join(MEDIA_DIR, largeFile));

    return {
      thumbUrl: `/uploads/media/${thumbFile}`,
      mediumUrl: `/uploads/media/${mediumFile}`,
      largeUrl: `/uploads/media/${largeFile}`,
      isWatermarked: options.applyWatermark,
      usedFallback: false,
    };
  } catch (err) {
    console.warn('[MediaProcessor] sharp unavailable or failed, using raw storage fallback:', err);
    const ext = ALLOWED_EXTENSIONS[mimeType.toLowerCase()] || '.jpg';
    const rawFile = `${fileId}${ext}`;
    fs.writeFileSync(path.join(MEDIA_DIR, rawFile), buffer);
    const url = `/uploads/media/${rawFile}`;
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
    await sharp(buffer)
      .resize({ width: 600, withoutEnlargement: true })
      .png()
      .toFile(path.join(WATERMARK_DIR, filename));
    return `/uploads/watermarks/${filename}`;
  } catch {
    const ext = ALLOWED_EXTENSIONS[mimeType.toLowerCase()] || '.png';
    const filename = `${fileId}${ext}`;
    fs.writeFileSync(path.join(WATERMARK_DIR, filename), buffer);
    return `/uploads/watermarks/${filename}`;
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
    await sharp(buffer)
      .rotate()
      .resize({
        width: 640,
        height: 640,
        fit: 'cover',
        position: 'top',
      })
      .webp({ quality: 86 })
      .toFile(path.join(TEAM_DIR, filename));

    return `/uploads/team/${filename}`;
  } catch (err) {
    if (err instanceof Error && err.message.includes('Could not decode')) {
      throw err;
    }
    console.warn('[MediaProcessor] sharp unavailable for team portrait, storing verified raw image:', err);
    const ext = ALLOWED_EXTENSIONS[mimeType.toLowerCase()] || '.jpg';
    const filename = `${fileId}${ext}`;
    fs.writeFileSync(path.join(TEAM_DIR, filename), buffer);
    return `/uploads/team/${filename}`;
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
    await sharp(buffer)
      .rotate()
      .resize({
        width: 1200,
        withoutEnlargement: true,
      })
      .webp({ quality: 86 })
      .toFile(path.join(PACKAGES_DIR, filename));

    return `/uploads/packages/${filename}`;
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
    fs.writeFileSync(path.join(PACKAGES_DIR, filename), buffer);
    return `/uploads/packages/${filename}`;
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
    const rel = publicUrl.replace(/^\/uploads\//, '');
    const resolved = path.resolve(UPLOADS_ROOT, rel);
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

