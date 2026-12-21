import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import type { Express, NextFunction, Request, Response } from 'express';
import multer from 'multer';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
  type UserRole,
} from './auth.ts';
import type { DbClient } from './db.ts';
import {
  backfillMediaBlobsBatch,
  DEFAULT_BACKFILL_BATCH_LIMIT,
  deleteMediaBlob,
  getMediaHealthStats,
  isAllowedImageFilename,
  isAllowedImageMime,
  MediaBlobPersistenceError,
  normalizeUploadFileKey,
  processUploadedImage,
  recordLastBackfillSummary,
  safeDeleteUploadUrl,
  UPLOADS_ROOT,
} from './mediaProcessor.ts';
import { uploadRateLimiter } from './security.ts';
import { getCanonicalSiteUrl } from './seoRenderer.ts';

const ALLOWED_ROLES: UserRole[] = ['super_admin', 'editor', 'client'];

const seoAssetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (isAllowedImageMime(file.mimetype, true) && isAllowedImageFilename(file.originalname, true)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, WebP, AVIF, and ICO images are supported.'));
    }
  },
});

const PUBLIC_SETTING_KEYS = [
  'brand_name',
  'brand_name_bn',
  'phone',
  'email',
  'address',
  'facebook_url',
  'instagram_url',
  'linkedin_url',
  'flickr_url',
  'whatsapp_url',
  'youtube_url',
  'tiktok_url',
  'whatsapp_number',
  'logo_url',
  'favicon_url',
  'admin_show_brand_text',
  'pkg_cover_wedding',
  'pkg_cover_outdoor',
  'right_click_protection',
  'download_protection',
  'ga4_measurement_id',
  'meta_pixel_id',
  'gsc_verification_code',
  'custom_header_scripts',
  'custom_footer_scripts',
];

const ALL_SETTING_KEYS = [
  ...PUBLIC_SETTING_KEYS,
  'robots_txt',
  'email_notifications_enabled',
  'whatsapp_alert_template',
];

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function slugify(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `journal-${Date.now().toString().slice(-6)}`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getBaseUrl(_req?: Request): string {
  return getCanonicalSiteUrl();
}

function formatIsoDateOnly(raw: unknown, fallback: string): string {
  if (!raw) return fallback;
  const s = String(raw).trim();
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toISOString().slice(0, 10);
}

function resolveAbsoluteUrl(baseUrl: string, rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) return baseUrl;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${baseUrl}${trimmed}`;
  return `${baseUrl}/${trimmed}`;
}

function isSafeLinkHref(href: string): boolean {
  const cleaned = href.replace(/[\u0000-\u0020]+/g, '').trim();
  if (!cleaned) return false;
  if (/^(javascript|vbscript|data):/i.test(cleaned)) return false;
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) return true;
  if (/^(https?:|mailto:|tel:)/i.test(cleaned)) return true;
  return false;
}

function isSafeImageSrc(src: string): boolean {
  const cleaned = src.replace(/[\u0000-\u0020]+/g, '').trim();
  if (!cleaned) return false;
  if (/^(javascript|vbscript|data):/i.test(cleaned)) return false;
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) return true;
  if (/^https?:\/\//i.test(cleaned)) return true;
  return false;
}

/**
 * Strict server-side HTML allowlist sanitizer for Journal rich text.
 * Strips scripts, styles, iframes, SVGs, event handlers, and unsafe URLs.
 */
export function sanitizeBlogHtml(rawHtml: string): string {
  if (typeof rawHtml !== 'string') return '';
  let html = rawHtml.slice(0, 60000);

  // Drop dangerous paired tags and their contents completely
  html = html.replace(
    /<\s*(script|style|iframe|object|embed|svg|form|noscript|template|textarea)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
    ''
  );
  // Drop any remaining standalone dangerous tags
  html = html.replace(
    /<\s*\/?\s*(script|style|iframe|object|embed|svg|form|input|button|select|meta|link|base)[^>]*>/gi,
    ''
  );

  const ALLOWED_TAGS = new Set([
    'p',
    'br',
    'h2',
    'h3',
    'h4',
    'strong',
    'b',
    'em',
    'i',
    'u',
    'ul',
    'ol',
    'li',
    'blockquote',
    'hr',
    'a',
    'img',
  ]);

  html = html.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?\/?>/g, (match, rawTag: string, rawAttrs = '') => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';

    const isClosing = match.startsWith('</');
    if (isClosing) {
      if (tag === 'br' || tag === 'hr' || tag === 'img') return '';
      return `</${tag}>`;
    }

    if (tag === 'br' || tag === 'hr') {
      return `<${tag} />`;
    }

    if (tag === 'a') {
      const hrefMatch = rawAttrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const hrefVal = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '').trim();
      if (!isSafeLinkHref(hrefVal)) {
        return '<a>';
      }
      const safeHref = hrefVal.replace(/"/g, '&quot;');
      const isExternal = /^https?:\/\//i.test(safeHref);
      return isExternal
        ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">`
        : `<a href="${safeHref}">`;
    }

    if (tag === 'img') {
      const srcMatch = rawAttrs.match(/src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const srcVal = (srcMatch?.[1] ?? srcMatch?.[2] ?? srcMatch?.[3] ?? '').trim();
      if (!isSafeImageSrc(srcVal)) return '';
      const altMatch = rawAttrs.match(/alt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const altVal = sanitizeString(altMatch?.[1] ?? altMatch?.[2] ?? '', 200).replace(/"/g, '&quot;');
      const safeSrc = srcVal.replace(/"/g, '&quot;');
      return `<img src="${safeSrc}" alt="${altVal}" loading="lazy" />`;
    }

    return `<${tag}>`;
  });

  return html.trim();
}

function parseTags(raw: unknown): string[] {
  let arr: unknown = raw;
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw);
    } catch {
      arr = raw.split(',').map((s) => s.trim());
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .map((t) => sanitizeString(t, 40))
    .filter(Boolean)
    .slice(0, 12);
}

function formatBlogPostRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    title: String(row.title || ''),
    titleBn: String(row.title_bn || ''),
    slug: String(row.slug || ''),
    excerpt: String(row.excerpt || ''),
    contentHtml: sanitizeBlogHtml(String(row.content_html || '')),
    coverImageUrl: String(row.cover_image_url || ''),
    authorName: String(row.author_name || 'PK Photography Editorial'),
    tags: parseTags(row.tags_json),
    metaTitle: String(row.meta_title || ''),
    metaDescription: String(row.meta_description || ''),
    ogImageUrl: String(row.og_image_url || ''),
    isPublished: Boolean(row.is_published),
    publishedAt: row.published_at ? String(row.published_at) : null,
    viewCount: Number(row.view_count || 0),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function formatSeoMetaRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    pagePath: String(row.page_path || '/'),
    metaTitle: String(row.meta_title || ''),
    metaDescription: String(row.meta_description || ''),
    ogTitle: String(row.og_title || ''),
    ogDescription: String(row.og_description || ''),
    ogImageUrl: String(row.og_image_url || ''),
    twitterCardType: String(row.twitter_card_type || 'summary_large_image'),
    updatedAt: String(row.updated_at || ''),
  };
}

function formatRedirectRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    fromPath: String(row.from_path || ''),
    toPath: String(row.to_path || ''),
    statusCode: Number(row.status_code || 301) === 302 ? 302 : 301,
    hitCount: Number(row.hit_count || 0),
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at || ''),
  };
}

async function getSettingsMap(db: DbClient): Promise<Record<string, string>> {
  const rows = await db.query<{ setting_key: string; setting_value: string }>(
    'SELECT setting_key, setting_value FROM site_settings'
  );
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[String(r.setting_key)] = String(r.setting_value ?? '');
  }
  return map;
}

function walkUploadsFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const fullPath = path.resolve(dir, entry.name);
    if (!fullPath.startsWith(UPLOADS_ROOT + path.sep)) continue;
    if (entry.isDirectory()) {
      walkUploadsFiles(fullPath, out);
    } else if (entry.isFile()) {
      out.push(fullPath);
    }
  }
  return out;
}

/**
 * 301 / 302 Redirect Middleware — mounted before SPA fallback in server.ts
 */
export function createRedirectMiddleware(db: DbClient) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    const reqPath = req.path || '/';
    if (
      reqPath.startsWith('/api/') ||
      reqPath.startsWith('/admin') ||
      reqPath.startsWith('/uploads/') ||
      reqPath.startsWith('/assets/') ||
      reqPath.startsWith('/src/') ||
      reqPath.startsWith('/@') ||
      reqPath === '/sitemap.xml' ||
      reqPath === '/image-sitemap.xml' ||
      reqPath === '/robots.txt'
    ) {
      next();
      return;
    }

    try {
      const normalized = reqPath.length > 1 ? reqPath.replace(/\/+$/, '') : '/';
      const rule = await db.queryOne<{
        id: number;
        to_path: string;
        status_code: number;
      }>(
        'SELECT id, to_path, status_code FROM redirects WHERE is_active = 1 AND from_path = ? LIMIT 1',
        [normalized]
      );
      if (rule && rule.to_path) {
        const dest = String(rule.to_path).trim();
        const isSafeDest =
          (dest.startsWith('/') && !dest.startsWith('//')) || /^https?:\/\//i.test(dest);
        if (isSafeDest) {
          await db.execute('UPDATE redirects SET hit_count = hit_count + 1 WHERE id = ?', [
            Number(rule.id),
          ]);
          const code = Number(rule.status_code) === 302 ? 302 : 301;
          res.redirect(code, dest);
          return;
        }
      }
    } catch (err) {
      console.warn('[Redirects] Middleware check error:', err);
    }
    next();
  };
}

export function registerSeoAndAdminRoutes(app: Express, db: DbClient): void {
  /* =========================================================
     1. DYNAMIC ROBOTS.TXT, SITEMAP.XML & IMAGE-SITEMAP.XML
     ========================================================= */

  app.get('/robots.txt', async (req, res) => {
    const baseUrl = getBaseUrl(req);
    const requiredDisallows = [
      '/admin',
      '/admin/',
      '/api/',
      '/client/',
      '/gallery/',
      '/order/',
      '/checkout',
      '/order-success',
    ];

    const buildDefaultRobots = () =>
      [
        'User-agent: *',
        'Allow: /',
        ...requiredDisallows.map((p) => `Disallow: ${p}`),
        '',
        `Sitemap: ${baseUrl}/sitemap.xml`,
        `Sitemap: ${baseUrl}/image-sitemap.xml`,
        '',
      ].join('\n');

    try {
      const settings = await getSettingsMap(db);
      const rawCustom = settings.robots_txt?.trim() || '';

      let lines: string[];
      if (!rawCustom) {
        lines = buildDefaultRobots().split('\n');
      } else {
        // Normalize existing custom directives while ensuring all private/admin routes are disallowed
        // and Sitemap points to the canonical production URL.
        const rawLines = rawCustom
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => !/^Sitemap:/i.test(l));

        const existingDisallows = new Set(
          rawLines
            .filter((l) => /^Disallow:/i.test(l))
            .map((l) => l.replace(/^Disallow:\s*/i, '').trim())
        );

        lines = [...rawLines];
        if (!lines.some((l) => /^User-agent:/i.test(l))) {
          lines.unshift('User-agent: *', 'Allow: /');
        }
        for (const pathRule of requiredDisallows) {
          if (!existingDisallows.has(pathRule)) {
            lines.push(`Disallow: ${pathRule}`);
          }
        }
        lines.push('', `Sitemap: ${baseUrl}/sitemap.xml`, `Sitemap: ${baseUrl}/image-sitemap.xml`, '');
      }

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(lines.join('\n'));
    } catch (err) {
      console.error('GET /robots.txt error:', err);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.send(buildDefaultRobots());
    }
  });

  app.get('/sitemap.xml', async (req, res) => {
    try {
      const baseUrl = getBaseUrl(req);
      const today = new Date().toISOString().slice(0, 10);

      const staticPages = [
        { loc: '/', priority: '1.0', freq: 'weekly' },
        { loc: '/packages', priority: '0.9', freq: 'weekly' },
        { loc: '/packages/wedding', priority: '0.9', freq: 'weekly' },
        { loc: '/packages/outdoor', priority: '0.85', freq: 'weekly' },
        { loc: '/portfolio', priority: '0.9', freq: 'weekly' },
        { loc: '/stories', priority: '0.9', freq: 'weekly' },
        { loc: '/journal', priority: '0.9', freq: 'weekly' },
        { loc: '/about', priority: '0.8', freq: 'monthly' },
        { loc: '/why-us', priority: '0.75', freq: 'monthly' },
        { loc: '/book', priority: '0.9', freq: 'weekly' },
        { loc: '/store', priority: '0.85', freq: 'weekly' },
        { loc: '/career', priority: '0.6', freq: 'monthly' },
      ];

      const [albums, mediaLatestRows, posts, seoRows] = await Promise.all([
        db.query<{
          id: number;
          slug: string;
          parent_album_id: number | null;
          created_at: string;
        }>(
          'SELECT id, slug, parent_album_id, created_at FROM albums WHERE is_published = 1 ORDER BY sort_order ASC, id DESC'
        ),
        db.query<{ album_id: number; latest_at: string }>(
          'SELECT album_id, MAX(created_at) AS latest_at FROM media_items WHERE album_id IS NOT NULL GROUP BY album_id'
        ),
        db.query<{
          slug: string;
          updated_at: string | null;
          published_at: string | null;
          created_at: string | null;
        }>(
          'SELECT slug, updated_at, published_at, created_at FROM blog_posts WHERE is_published = 1 ORDER BY published_at DESC, id DESC'
        ),
        db.query<{ page_path: string; updated_at: string | null }>(
          'SELECT page_path, updated_at FROM seo_meta'
        ),
      ]);

      const seoUpdatedMap = new Map<string, string>();
      for (const row of seoRows) {
        if (row.page_path && row.updated_at) {
          seoUpdatedMap.set(String(row.page_path), formatIsoDateOnly(row.updated_at, today));
        }
      }

      const mediaLatestByAlbum = new Map<number, string>();
      for (const row of mediaLatestRows) {
        if (row.album_id && row.latest_at) {
          mediaLatestByAlbum.set(Number(row.album_id), formatIsoDateOnly(row.latest_at, today));
        }
      }

      const publishedAlbumById = new Map<
        number,
        { id: number; slug: string; parent_album_id: number | null; created_at: string }
      >();
      for (const a of albums) {
        publishedAlbumById.set(Number(a.id), a);
      }

      const seenLocs = new Set<string>();
      const urlEntries: string[] = [];

      const pushUrl = (locPath: string, lastmod: string, freq: string, priority: string) => {
        const fullLoc = locPath === '/' ? `${baseUrl}/` : `${baseUrl}${locPath}`;
        if (seenLocs.has(fullLoc)) return;
        seenLocs.add(fullLoc);
        urlEntries.push(
          `  <url>\n    <loc>${escapeXml(fullLoc)}</loc>\n    <lastmod>${escapeXml(lastmod)}</lastmod>\n    <changefreq>${freq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`
        );
      };

      for (const page of staticPages) {
        const lastmod = seoUpdatedMap.get(page.loc) || today;
        pushUrl(page.loc, lastmod, page.freq, page.priority);
      }

      for (const album of albums) {
        const albumSlug = String(album.slug || '').trim();
        if (!albumSlug) continue;
        const albumDate = formatIsoDateOnly(album.created_at, today);
        const mediaDate = mediaLatestByAlbum.get(Number(album.id));
        const lastmod = mediaDate && mediaDate > albumDate ? mediaDate : albumDate;

        if (album.parent_album_id === null || album.parent_album_id === undefined) {
          pushUrl(`/story/${encodeURIComponent(albumSlug)}`, lastmod, 'monthly', '0.8');
        } else {
          const parent = publishedAlbumById.get(Number(album.parent_album_id));
          if (parent && parent.slug) {
            pushUrl(
              `/story/${encodeURIComponent(String(parent.slug))}/${encodeURIComponent(albumSlug)}`,
              lastmod,
              'monthly',
              '0.75'
            );
          }
        }
      }

      for (const post of posts) {
        const postSlug = String(post.slug || '').trim();
        if (!postSlug) continue;
        const lastmod = formatIsoDateOnly(
          post.updated_at || post.published_at || post.created_at,
          today
        );
        pushUrl(`/journal/${encodeURIComponent(postSlug)}`, lastmod, 'monthly', '0.85');
      }

      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries.join('\n')}\n</urlset>\n`;
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.send(xml);
    } catch (err) {
      console.error('GET /sitemap.xml error:', err);
      res.status(500).send('Failed to generate sitemap.');
    }
  });

  app.get('/image-sitemap.xml', async (req, res) => {
    try {
      const baseUrl = getBaseUrl(req);
      const albums = await db.query<{
        id: number;
        slug: string;
        title: string;
        parent_album_id: number | null;
      }>(
        'SELECT id, slug, title, parent_album_id FROM albums WHERE is_published = 1 ORDER BY sort_order ASC, id DESC'
      );
      const mediaRows = await db.query<{
        album_id: number;
        large_url: string;
        title: string;
        alt_text: string;
      }>(
        "SELECT album_id, large_url, title, alt_text FROM media_items WHERE type = 'image' ORDER BY sort_order ASC, id ASC"
      );

      const albumById = new Map(albums.map((a) => [Number(a.id), a]));
      const mediaByAlbum = new Map<number, typeof mediaRows>();
      for (const m of mediaRows) {
        const list = mediaByAlbum.get(Number(m.album_id)) || [];
        list.push(m);
        mediaByAlbum.set(Number(m.album_id), list);
      }

      const entries: string[] = [];
      for (const album of albums) {
        const images = mediaByAlbum.get(Number(album.id)) || [];
        if (images.length === 0) continue;

        let pageLoc = `${baseUrl}/story/${encodeURIComponent(album.slug)}`;
        if (album.parent_album_id !== null && album.parent_album_id !== undefined) {
          const parent = albumById.get(Number(album.parent_album_id));
          if (!parent) continue;
          pageLoc = `${baseUrl}/story/${encodeURIComponent(parent.slug)}/${encodeURIComponent(album.slug)}`;
        }

        const imageTags = images
          .map((img) => {
            const imgLoc = resolveAbsoluteUrl(baseUrl, String(img.large_url || ''));
            const imgTitle = String(img.title || album.title || 'PK Photography');
            const imgCaption = String(img.alt_text || imgTitle);
            return `    <image:image>\n      <image:loc>${escapeXml(imgLoc)}</image:loc>\n      <image:title>${escapeXml(imgTitle)}</image:title>\n      <image:caption>${escapeXml(imgCaption)}</image:caption>\n    </image:image>`;
          })
          .join('\n');
        entries.push(
          `  <url>\n    <loc>${escapeXml(pageLoc)}</loc>\n${imageTags}\n  </url>`
        );
      }

      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${entries.join('\n')}\n</urlset>\n`;
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.send(xml);
    } catch (err) {
      console.error('GET /image-sitemap.xml error:', err);
      res.status(500).send('Failed to generate image sitemap.');
    }
  });

  /* =========================================================
     2. PUBLIC SITE SETTINGS, SEO META & JOURNAL APIs
     ========================================================= */

  app.get('/api/public/site-settings', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const all = await getSettingsMap(db);
      const safe: Record<string, string> = {};
      for (const key of PUBLIC_SETTING_KEYS) {
        safe[key] = all[key] ?? '';
      }
      res.json({ settings: safe });
    } catch (err) {
      console.error('GET /api/public/site-settings error:', err);
      res.status(500).json({ error: 'Failed to load site settings.' });
    }
  });

  app.get('/api/seo/meta', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rawPath = sanitizeString(req.query.path, 160) || '/';
      const normalized = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : '/';
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM seo_meta WHERE page_path = ? LIMIT 1',
        [normalized]
      );
      if (row) {
        res.json({ meta: formatSeoMetaRow(row) });
        return;
      }
      const fallback = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM seo_meta WHERE page_path = ? LIMIT 1',
        ['/']
      );
      res.json({ meta: fallback ? formatSeoMetaRow(fallback) : null });
    } catch (err) {
      console.error('GET /api/seo/meta error:', err);
      res.status(500).json({ error: 'Failed to load SEO metadata.' });
    }
  });

  app.get('/api/journal', async (req, res) => {
    try {
      const tagFilter = sanitizeString(req.query.tag, 50).toLowerCase();
      const queryFilter = sanitizeString(req.query.q, 80).toLowerCase();
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM blog_posts WHERE is_published = 1 ORDER BY published_at DESC, id DESC'
      );
      let posts = rows.map(formatBlogPostRow);
      if (tagFilter) {
        posts = posts.filter((p) => p.tags.some((t) => t.toLowerCase() === tagFilter));
      }
      if (queryFilter) {
        posts = posts.filter(
          (p) =>
            p.title.toLowerCase().includes(queryFilter) ||
            p.titleBn.toLowerCase().includes(queryFilter) ||
            p.excerpt.toLowerCase().includes(queryFilter)
        );
      }
      res.json({ posts });
    } catch (err) {
      console.error('GET /api/journal error:', err);
      res.status(500).json({ error: 'Failed to load journal articles.' });
    }
  });

  app.get('/api/journal/:slug', async (req, res) => {
    try {
      const slug = sanitizeString(req.params.slug, 180);
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM blog_posts WHERE slug = ? AND is_published = 1 LIMIT 1',
        [slug]
      );
      if (!row) {
        res.status(404).json({ error: 'Journal article not found.' });
        return;
      }
      await db.execute('UPDATE blog_posts SET view_count = view_count + 1 WHERE id = ?', [
        Number(row.id),
      ]);
      const formatted = formatBlogPostRow(row);
      formatted.viewCount += 1;
      res.json({ post: formatted });
    } catch (err) {
      console.error('GET /api/journal/:slug error:', err);
      res.status(500).json({ error: 'Failed to load journal article.' });
    }
  });

  /* =========================================================
     3. ADMIN BLOG & SEO CMS (super_admin + editor)
     ========================================================= */

  const allowEditorial = [requireAuth, requireRole('super_admin', 'editor')] as const;
  const allowSuperAdminOnly = [requireAuth, requireRole('super_admin')] as const;

  app.post(
    '/api/admin/blog/upload-image',
    uploadRateLimiter,
    ...allowEditorial,
    (req: Request, res: Response, next: NextFunction) => {
      seoAssetUpload.single('file')(req, res, (err: unknown) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid image upload.' });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please select an image file.' });
          return;
        }
        const processed = await processUploadedImage(file.buffer, file.mimetype, {
          applyWatermark: false,
          originalFilename: file.originalname,
          watermark: {
            enabled: false,
            mode: 'text',
            text: '',
            logoUrl: '',
            position: 'bottom-right',
            opacity: 0.35,
          },
        });
        res.status(201).json({ imageUrl: processed.largeUrl, thumbUrl: processed.thumbUrl });
      } catch (err) {
        console.error('POST /api/admin/blog/upload-image error:', err);
        if (err instanceof MediaBlobPersistenceError) {
          res.status(500).json({
            error: err.message,
            filePath: `/uploads/${err.fileKey}`,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to upload image.';
        const status = msg.includes('Unsupported') || msg.includes('signature') ? 400 : 500;
        res.status(status).json({ error: status === 400 ? msg : 'Failed to upload image.' });
      }
    }
  );

  app.get('/api/admin/blog', ...allowEditorial, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM blog_posts ORDER BY id DESC'
      );
      res.json({ posts: rows.map(formatBlogPostRow) });
    } catch (err) {
      console.error('GET /api/admin/blog error:', err);
      res.status(500).json({ error: 'Failed to load blog posts.' });
    }
  });

  app.post('/api/admin/blog', ...allowEditorial, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body ?? {};
      const title = sanitizeString(body.title, 220);
      const titleBn = sanitizeString(body.titleBn, 240);
      const excerpt = sanitizeString(body.excerpt, 800);
      const contentHtml = sanitizeBlogHtml(typeof body.contentHtml === 'string' ? body.contentHtml : '');
      const coverImageUrl = sanitizeString(body.coverImageUrl, 400);
      const authorName =
        sanitizeString(body.authorName, 120) || req.user?.name || 'PK Photography Editorial';
      const tags = parseTags(body.tags);
      const metaTitle = sanitizeString(body.metaTitle, 200) || title;
      const metaDescription = sanitizeString(body.metaDescription, 320) || excerpt.slice(0, 160);
      const ogImageUrl = sanitizeString(body.ogImageUrl, 400) || coverImageUrl;
      const isPublished = body.isPublished === false ? 0 : 1;

      if (!title || title.length < 3) {
        res.status(400).json({ error: 'Article title must be at least 3 characters.' });
        return;
      }

      let slug = slugify(sanitizeString(body.slug, 180) || title);
      const conflict = await db.queryOne<{ id: number }>(
        'SELECT id FROM blog_posts WHERE slug = ? LIMIT 1',
        [slug]
      );
      if (conflict) slug = `${slug}-${Date.now().toString().slice(-4)}`;

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const publishedAt = isPublished ? nowStr : null;

      const ins = await db.execute(
        `INSERT INTO blog_posts
          (title, title_bn, slug, excerpt, content_html, cover_image_url, author_name, tags_json, meta_title, meta_description, og_image_url, is_published, published_at, view_count, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          title,
          titleBn,
          slug,
          excerpt,
          contentHtml,
          coverImageUrl,
          authorName,
          JSON.stringify(tags),
          metaTitle,
          metaDescription,
          ogImageUrl,
          isPublished,
          publishedAt,
          nowStr,
        ]
      );
      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM blog_posts WHERE id = ? LIMIT 1',
        [Number(ins.insertId)]
      );
      res.status(201).json({ post: created ? formatBlogPostRow(created) : { id: Number(ins.insertId) } });
    } catch (err) {
      console.error('POST /api/admin/blog error:', err);
      res.status(500).json({ error: 'Failed to create blog post.' });
    }
  });

  app.put('/api/admin/blog/:id', ...allowEditorial, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM blog_posts WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Blog post not found.' });
        return;
      }

      const body = req.body ?? {};
      const title =
        body.title !== undefined ? sanitizeString(body.title, 220) || String(existing.title) : String(existing.title);
      const titleBn =
        body.titleBn !== undefined ? sanitizeString(body.titleBn, 240) : String(existing.title_bn || '');
      const excerpt =
        body.excerpt !== undefined ? sanitizeString(body.excerpt, 800) : String(existing.excerpt || '');
      const contentHtml =
        body.contentHtml !== undefined
          ? sanitizeBlogHtml(typeof body.contentHtml === 'string' ? body.contentHtml : '')
          : String(existing.content_html || '');
      const coverImageUrl =
        body.coverImageUrl !== undefined
          ? sanitizeString(body.coverImageUrl, 400)
          : String(existing.cover_image_url || '');
      const authorName =
        body.authorName !== undefined
          ? sanitizeString(body.authorName, 120) || String(existing.author_name)
          : String(existing.author_name || 'PK Photography Editorial');
      const tags =
        body.tags !== undefined ? parseTags(body.tags) : parseTags(existing.tags_json);
      const metaTitle =
        body.metaTitle !== undefined ? sanitizeString(body.metaTitle, 200) : String(existing.meta_title || '');
      const metaDescription =
        body.metaDescription !== undefined
          ? sanitizeString(body.metaDescription, 320)
          : String(existing.meta_description || '');
      const ogImageUrl =
        body.ogImageUrl !== undefined ? sanitizeString(body.ogImageUrl, 400) : String(existing.og_image_url || '');
      const isPublished =
        body.isPublished !== undefined ? (body.isPublished ? 1 : 0) : Number(existing.is_published ?? 1);
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const publishedAt =
        isPublished && !existing.published_at ? nowStr : existing.published_at ? String(existing.published_at) : null;

      await db.execute(
        `UPDATE blog_posts
         SET title = ?, title_bn = ?, excerpt = ?, content_html = ?, cover_image_url = ?,
             author_name = ?, tags_json = ?, meta_title = ?, meta_description = ?, og_image_url = ?,
             is_published = ?, published_at = ?, updated_at = ?
         WHERE id = ?`,
        [
          title,
          titleBn,
          excerpt,
          contentHtml,
          coverImageUrl,
          authorName,
          JSON.stringify(tags),
          metaTitle,
          metaDescription,
          ogImageUrl,
          isPublished,
          publishedAt,
          nowStr,
          id,
        ]
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM blog_posts WHERE id = ? LIMIT 1',
        [id]
      );
      res.json({ post: updated ? formatBlogPostRow(updated) : { id } });
    } catch (err) {
      console.error('PUT /api/admin/blog/:id error:', err);
      res.status(500).json({ error: 'Failed to update blog post.' });
    }
  });

  app.delete('/api/admin/blog/:id', ...allowEditorial, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid post ID.' });
        return;
      }
      await db.execute('DELETE FROM blog_posts WHERE id = ?', [id]);
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/blog/:id error:', err);
      res.status(500).json({ error: 'Failed to delete blog post.' });
    }
  });

  // SEO Meta CRUD (super_admin + editor)
  app.get('/api/admin/seo', ...allowEditorial, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM seo_meta ORDER BY page_path ASC'
      );
      res.json({ pages: rows.map(formatSeoMetaRow) });
    } catch (err) {
      console.error('GET /api/admin/seo error:', err);
      res.status(500).json({ error: 'Failed to load SEO metadata.' });
    }
  });

  app.put('/api/admin/seo', ...allowEditorial, async (req, res) => {
    try {
      const body = req.body ?? {};
      let pagePath = sanitizeString(body.pagePath, 160);
      if (!pagePath.startsWith('/')) pagePath = `/${pagePath}`;
      if (pagePath.length > 1) pagePath = pagePath.replace(/\/+$/, '');

      const metaTitle = sanitizeString(body.metaTitle, 200);
      const metaDescription = sanitizeString(body.metaDescription, 320);
      const ogTitle = sanitizeString(body.ogTitle, 200) || metaTitle;
      const ogDescription = sanitizeString(body.ogDescription, 320) || metaDescription;
      const ogImageUrl = sanitizeString(body.ogImageUrl, 400);
      const twitterCardType =
        body.twitterCardType === 'summary' ? 'summary' : 'summary_large_image';
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM seo_meta WHERE page_path = ? LIMIT 1',
        [pagePath]
      );
      if (existing) {
        await db.execute(
          `UPDATE seo_meta
           SET meta_title = ?, meta_description = ?, og_title = ?, og_description = ?, og_image_url = ?, twitter_card_type = ?, updated_at = ?
           WHERE id = ?`,
          [metaTitle, metaDescription, ogTitle, ogDescription, ogImageUrl, twitterCardType, nowStr, Number(existing.id)]
        );
      } else {
        await db.execute(
          `INSERT INTO seo_meta
            (page_path, meta_title, meta_description, og_title, og_description, og_image_url, twitter_card_type, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [pagePath, metaTitle, metaDescription, ogTitle, ogDescription, ogImageUrl, twitterCardType, nowStr]
        );
      }
      const saved = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM seo_meta WHERE page_path = ? LIMIT 1',
        [pagePath]
      );
      res.json({ page: saved ? formatSeoMetaRow(saved) : null });
    } catch (err) {
      console.error('PUT /api/admin/seo error:', err);
      res.status(500).json({ error: 'Failed to save SEO metadata.' });
    }
  });

  // Redirects CRUD (super_admin + editor)
  app.get('/api/admin/redirects', ...allowEditorial, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM redirects ORDER BY id DESC'
      );
      res.json({ redirects: rows.map(formatRedirectRow) });
    } catch (err) {
      console.error('GET /api/admin/redirects error:', err);
      res.status(500).json({ error: 'Failed to load redirects.' });
    }
  });

  app.post('/api/admin/redirects', ...allowEditorial, async (req, res) => {
    try {
      const body = req.body ?? {};
      let fromPath = sanitizeString(body.fromPath, 220);
      const toPath = sanitizeString(body.toPath, 400);
      const statusCode = Number(body.statusCode) === 302 ? 302 : 301;
      const isActive = body.isActive === false ? 0 : 1;

      if (!fromPath.startsWith('/')) fromPath = `/${fromPath}`;
      if (fromPath.length > 1) fromPath = fromPath.replace(/\/+$/, '');

      if (
        fromPath === '/' ||
        fromPath.startsWith('/api') ||
        fromPath.startsWith('/admin') ||
        fromPath.startsWith('/uploads')
      ) {
        res.status(400).json({
          error: 'Source path cannot be /, /api/*, /admin/*, or /uploads/*.',
        });
        return;
      }

      const safeDest =
        (toPath.startsWith('/') && !toPath.startsWith('//')) || /^https?:\/\//i.test(toPath);
      if (!safeDest || toPath === fromPath) {
        res.status(400).json({
          error: 'Destination must be a valid relative path (/...) or https:// URL.',
        });
        return;
      }

      const dup = await db.queryOne<{ id: number }>(
        'SELECT id FROM redirects WHERE from_path = ? LIMIT 1',
        [fromPath]
      );
      if (dup) {
        res.status(409).json({ error: `A redirect for "${fromPath}" already exists.` });
        return;
      }

      const ins = await db.execute(
        'INSERT INTO redirects (from_path, to_path, status_code, hit_count, is_active) VALUES (?, ?, ?, 0, ?)',
        [fromPath, toPath, statusCode, isActive]
      );
      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM redirects WHERE id = ? LIMIT 1',
        [Number(ins.insertId)]
      );
      res.status(201).json({ redirect: created ? formatRedirectRow(created) : { id: Number(ins.insertId) } });
    } catch (err) {
      console.error('POST /api/admin/redirects error:', err);
      res.status(500).json({ error: 'Failed to create redirect.' });
    }
  });

  app.put('/api/admin/redirects/:id', ...allowEditorial, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid redirect ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM redirects WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Redirect not found.' });
        return;
      }
      const isActive =
        req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : Number(existing.is_active);
      const statusCode =
        req.body?.statusCode !== undefined
          ? Number(req.body.statusCode) === 302
            ? 302
            : 301
          : Number(existing.status_code || 301);

      await db.execute('UPDATE redirects SET is_active = ?, status_code = ? WHERE id = ?', [
        isActive,
        statusCode,
        id,
      ]);
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM redirects WHERE id = ? LIMIT 1',
        [id]
      );
      res.json({ redirect: updated ? formatRedirectRow(updated) : { id } });
    } catch (err) {
      console.error('PUT /api/admin/redirects/:id error:', err);
      res.status(500).json({ error: 'Failed to update redirect.' });
    }
  });

  app.delete('/api/admin/redirects/:id', ...allowEditorial, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid redirect ID.' });
        return;
      }
      await db.execute('DELETE FROM redirects WHERE id = ?', [id]);
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/redirects/:id error:', err);
      res.status(500).json({ error: 'Failed to delete redirect.' });
    }
  });

  /* =========================================================
     4. RBAC USER MANAGEMENT (super_admin ONLY)
     ========================================================= */

  app.get('/api/admin/users', ...allowSuperAdminOnly, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT id, name, email, role, is_active, last_login_at, created_at FROM users ORDER BY id ASC'
      );
      res.json({
        users: rows.map((u) => ({
          id: Number(u.id),
          name: String(u.name || ''),
          email: String(u.email || ''),
          role: String(u.role || 'editor'),
          isActive: u.is_active === undefined ? true : Boolean(u.is_active),
          lastLoginAt: u.last_login_at ? String(u.last_login_at) : null,
          createdAt: String(u.created_at || ''),
        })),
      });
    } catch (err) {
      console.error('GET /api/admin/users error:', err);
      res.status(500).json({ error: 'Failed to load users.' });
    }
  });

  app.post('/api/admin/users', ...allowSuperAdminOnly, async (req, res) => {
    try {
      const body = req.body ?? {};
      const name = sanitizeString(body.name, 120);
      const email = sanitizeString(body.email, 190).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      const role = ALLOWED_ROLES.includes(body.role as UserRole)
        ? (body.role as UserRole)
        : 'editor';
      const isActive = body.isActive === false ? 0 : 1;

      if (!name || name.length < 2) {
        res.status(400).json({ error: 'Full name is required.' });
        return;
      }
      if (!email || !isValidEmail(email)) {
        res.status(400).json({ error: 'A valid email address is required.' });
        return;
      }
      if (password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }

      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM users WHERE email = ? LIMIT 1',
        [email]
      );
      if (existing) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const hash = await bcrypt.hash(password, 10);
      const ins = await db.execute(
        'INSERT INTO users (name, email, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?)',
        [name, email, hash, role, isActive]
      );
      res.status(201).json({
        user: {
          id: Number(ins.insertId),
          name,
          email,
          role,
          isActive: Boolean(isActive),
          lastLoginAt: null,
        },
      });
    } catch (err) {
      console.error('POST /api/admin/users error:', err);
      res.status(500).json({ error: 'Failed to create user.' });
    }
  });

  app.put('/api/admin/users/:id', ...allowSuperAdminOnly, async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }

      const body = req.body ?? {};
      const nextName =
        body.name !== undefined ? sanitizeString(body.name, 120) || String(existing.name) : String(existing.name);
      const nextRole = ALLOWED_ROLES.includes(body.role as UserRole)
        ? (body.role as UserRole)
        : (String(existing.role) as UserRole);
      const nextActive =
        body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active ?? 1);

      // Protect against locking out the current super_admin or removing last active super_admin
      if (req.user?.userId === id && (nextRole !== 'super_admin' || nextActive === 0)) {
        res.status(400).json({
          error: 'You cannot demote or deactivate your own Super Admin account.',
        });
        return;
      }

      await db.execute('UPDATE users SET name = ?, role = ?, is_active = ? WHERE id = ?', [
        nextName,
        nextRole,
        nextActive,
        id,
      ]);

      if (typeof body.password === 'string' && body.password.length >= 8) {
        const hash = await bcrypt.hash(body.password, 10);
        await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id]);
      }

      res.json({
        user: {
          id,
          name: nextName,
          email: String(existing.email),
          role: nextRole,
          isActive: Boolean(nextActive),
        },
      });
    } catch (err) {
      console.error('PUT /api/admin/users/:id error:', err);
      res.status(500).json({ error: 'Failed to update user.' });
    }
  });

  app.delete('/api/admin/users/:id', ...allowSuperAdminOnly, async (req: AuthenticatedRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      if (req.user?.userId === id) {
        res.status(400).json({ error: 'You cannot delete your own active account.' });
        return;
      }
      const target = await db.queryOne<{ role: string }>(
        'SELECT role FROM users WHERE id = ? LIMIT 1',
        [id]
      );
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (target.role === 'super_admin') {
        const countRow = await db.queryOne<{ cnt: number }>(
          "SELECT COUNT(*) AS cnt FROM users WHERE role = 'super_admin' AND is_active = 1"
        );
        if (Number(countRow?.cnt || 0) <= 1) {
          res.status(400).json({ error: 'At least one active Super Admin must remain.' });
          return;
        }
      }
      await db.execute('DELETE FROM users WHERE id = ?', [id]);
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/users/:id error:', err);
      res.status(500).json({ error: 'Failed to delete user.' });
    }
  });

  /* =========================================================
     5. SITE SETTINGS & ASSET UPLOAD (super_admin ONLY)
     ========================================================= */

  app.get('/api/admin/settings', ...allowSuperAdminOnly, async (_req, res) => {
    try {
      const settings = await getSettingsMap(db);
      res.json({ settings });
    } catch (err) {
      console.error('GET /api/admin/settings error:', err);
      res.status(500).json({ error: 'Failed to load site settings.' });
    }
  });

  app.put('/api/admin/settings', ...allowSuperAdminOnly, async (req, res) => {
    try {
      const incoming = req.body?.settings && typeof req.body.settings === 'object' ? req.body.settings : req.body;
      if (!incoming || typeof incoming !== 'object') {
        res.status(400).json({ error: 'Invalid settings payload.' });
        return;
      }

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const validatedUpdates: Array<[string, string]> = [];

      for (const key of ALL_SETTING_KEYS) {
        if (!(key in incoming)) continue;
        let val = String(incoming[key] ?? '').trim();

        // Validate social URLs strictly (http:// or https:// only; normalize WhatsApp phone numbers to https://wa.me/<digits>)
        const standardSocialUrlLabels: Record<string, string> = {
          facebook_url: 'Facebook URL',
          instagram_url: 'Instagram URL',
          linkedin_url: 'LinkedIn URL',
          flickr_url: 'Flickr URL',
          youtube_url: 'YouTube URL',
          tiktok_url: 'TikTok URL',
        };
        if (key in standardSocialUrlLabels) {
          if (val) {
            try {
              const parsed = new URL(val);
              if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                res.status(400).json({
                  error: `${standardSocialUrlLabels[key]} must start with https:// or http://.`,
                });
                return;
              }
              val = parsed.toString();
            } catch {
              res.status(400).json({
                error: `${standardSocialUrlLabels[key]} must be a valid https:// or http:// URL.`,
              });
              return;
            }
          }
        }
        if (key === 'whatsapp_url' && val) {
          if (/^https?:\/\//i.test(val)) {
            try {
              const parsed = new URL(val);
              if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                res.status(400).json({ error: 'WhatsApp URL must start with https:// or http://.' });
                return;
              }
              val = parsed.toString();
            } catch {
              res.status(400).json({ error: 'WhatsApp URL must be a valid URL or phone number.' });
              return;
            }
          } else if (/^[+\d\s().-]+$/.test(val)) {
            const digits = val.replace(/[^\d]/g, '');
            if (digits.length < 7 || digits.length > 15) {
              res.status(400).json({
                error: 'WhatsApp phone number must have between 7 and 15 digits.',
              });
              return;
            }
            const normalizedDigits =
              digits.length === 11 && digits.startsWith('01') ? `88${digits}` : digits;
            val = `https://wa.me/${normalizedDigits}`;
          } else {
            res.status(400).json({
              error: 'WhatsApp URL must be a valid https://wa.me/... link or phone number.',
            });
            return;
          }
        }

        // Validate tracking identifiers cleanly
        if (key === 'ga4_measurement_id' && val && !/^G-[A-Z0-9]{4,20}$/i.test(val)) {
          res.status(400).json({ error: 'Google Analytics 4 ID must look like G-XXXXXXXXXX.' });
          return;
        }
        if (key === 'meta_pixel_id' && val && !/^\d{5,20}$/.test(val)) {
          res.status(400).json({ error: 'Meta Pixel ID must contain only digits.' });
          return;
        }
        if (key === 'gsc_verification_code' && val && !/^[a-zA-Z0-9_-]{8,120}$/.test(val)) {
          res.status(400).json({ error: 'Invalid Google Search Console verification code.' });
          return;
        }
        if (
          key === 'right_click_protection' ||
          key === 'download_protection' ||
          key === 'email_notifications_enabled'
        ) {
          val = val === 'true' || val === '1' ? 'true' : 'false';
        } else if (key === 'custom_header_scripts' || key === 'custom_footer_scripts') {
          val = val.slice(0, 8000);
        } else if (key === 'robots_txt') {
          val = val.slice(0, 4000);
        } else {
          val = val.slice(0, 500);
        }

        validatedUpdates.push([key, val]);
      }

      for (const [key, val] of validatedUpdates) {
        const exists = await db.queryOne<{ id: number; setting_value: string }>(
          'SELECT id, setting_value FROM site_settings WHERE setting_key = ? LIMIT 1',
          [key]
        );
        if (exists) {
          const prevVal = String(exists.setting_value || '');
          await db.execute(
            'UPDATE site_settings SET setting_value = ?, updated_at = ? WHERE setting_key = ?',
            [val, nowStr, key]
          );
          if (
            (key === 'logo_url' || key === 'favicon_url') &&
            prevVal.startsWith('/uploads/') &&
            prevVal !== val
          ) {
            safeDeleteUploadUrl(prevVal);
          }
        } else {
          await db.execute(
            'INSERT INTO site_settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)',
            [key, val, nowStr]
          );
        }
      }

      const settings = await getSettingsMap(db);
      res.json({ ok: true, settings });
    } catch (err) {
      console.error('PUT /api/admin/settings error:', err);
      res.status(500).json({ error: 'Failed to save site settings.' });
    }
  });

  app.post(
    '/api/admin/settings/upload-asset',
    uploadRateLimiter,
    ...allowSuperAdminOnly,
    (req: Request, res: Response, next: NextFunction) => {
      seoAssetUpload.single('file')(req, res, (err: unknown) => {
        if (err) {
          res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid brand asset.' });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please select an image file.' });
          return;
        }
        const processed = await processUploadedImage(file.buffer, file.mimetype, {
          applyWatermark: false,
          originalFilename: file.originalname,
          allowIco: true,
          watermark: {
            enabled: false,
            mode: 'text',
            text: '',
            logoUrl: '',
            position: 'bottom-right',
            opacity: 0.35,
          },
        });
        res.status(201).json({ url: processed.mediumUrl, thumbUrl: processed.thumbUrl });
      } catch (err) {
        console.error('POST /api/admin/settings/upload-asset error:', err);
        if (err instanceof MediaBlobPersistenceError) {
          res.status(500).json({
            error: err.message,
            filePath: `/uploads/${err.fileKey}`,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to upload brand asset.';
        const status = msg.includes('Unsupported') || msg.includes('signature') ? 400 : 500;
        res.status(status).json({ error: status === 400 ? msg : 'Failed to upload brand asset.' });
      }
    }
  );

  // Super-admin Media Health indicator (media_blobs count vs expected referenced files & last backfill)
  app.get('/api/admin/media/health', ...allowSuperAdminOnly, async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const health = await getMediaHealthStats(db);
      res.json({ ok: true, health });
    } catch (err) {
      console.error('GET /api/admin/media/health error:', err);
      res.status(500).json({ error: 'Failed to inspect media storage health.' });
    }
  });

  // Super-admin chunked, idempotent backfill of existing disk files into media_blobs (default <= 40, max 50 per request)
  app.post('/api/admin/media/backfill-blobs', ...allowSuperAdminOnly, async (req, res) => {
    try {
      const rawCursor = req.body?.cursor ?? req.body?.offset ?? req.query?.cursor ?? req.query?.offset ?? 0;
      const rawLimit = req.body?.limit ?? req.query?.limit ?? DEFAULT_BACKFILL_BATCH_LIMIT;
      const cursor = Number.isFinite(Number(rawCursor)) ? Math.max(0, Math.floor(Number(rawCursor))) : 0;
      const limit = Number.isFinite(Number(rawLimit))
        ? Math.max(1, Math.min(50, Math.floor(Number(rawLimit))))
        : DEFAULT_BACKFILL_BATCH_LIMIT;

      const report = await backfillMediaBlobsBatch(db, { cursor, limit });

      let lastBackfillAt: string | null = null;
      if (report.done) {
        const cumulative = req.body?.cumulativeSummary;
        const summaryToStore =
          cumulative && typeof cumulative === 'object'
            ? {
                totalCandidates: report.totalCandidates,
                imported: Number(cumulative.imported || 0) + report.imported,
                skipped: Number(cumulative.skipped || 0) + report.skipped,
                missing: Number(cumulative.missing || 0) + report.missing,
                failed: Number(cumulative.failed || 0) + report.failed,
              }
            : {
                totalCandidates: report.totalCandidates,
                imported: report.imported,
                skipped: report.skipped,
                missing: report.missing,
                failed: report.failed,
              };
        try {
          lastBackfillAt = await recordLastBackfillSummary(db, summaryToStore);
        } catch (metaErr) {
          console.error('[MediaBackfill] Failed to persist backfill summary timestamp:', metaErr);
        }
      }

      res.json({ ok: true, ...report, lastBackfillAt });
    } catch (err) {
      console.error('POST /api/admin/media/backfill-blobs error:', err);
      const msg = err instanceof Error ? err.message : 'Failed to backfill media blobs into database.';
      res.status(500).json({ error: msg });
    }
  });

  /* =========================================================
     6. DATABASE BACKUP EXPORT & ORPHAN CLEANUP (super_admin ONLY)
     ========================================================= */

  app.get('/api/admin/backup/export', ...allowSuperAdminOnly, async (_req, res) => {
    try {
      const tables = [
        'categories',
        'albums',
        'media_items',
        'hero_slides',
        'watermark_settings',
        'stories',
        'packages',
        'package_addons',
        'bookings',
        'blocked_dates',
        'invoices',
        'careers',
        'private_galleries',
        'proofing_selections',
        'proofing_comments',
        'store_products',
        'coupons',
        'orders',
        'order_items',
        'payment_gateway_settings',
        'blog_posts',
        'seo_meta',
        'redirects',
        'site_settings',
        'notifications_log',
        'team_members',
        'package_tabs',
        'content_blocks',
        'faq_items',
      ];

      const dump: Record<string, unknown> = {
        meta: {
          application: 'PK Photography CMS',
          exportedAt: new Date().toISOString(),
          dbMode: db.mode,
          version: '6.0',
        },
        tables: {},
      };

      const tableMap = dump.tables as Record<string, unknown[]>;

      // Export users without raw password hashes for safety
      tableMap.users = await db.query<Record<string, unknown>>(
        'SELECT id, name, email, role, is_active, last_login_at, created_at FROM users ORDER BY id ASC'
      );

      for (const tbl of tables) {
        const rows = await db.query<Record<string, unknown>>(`SELECT * FROM ${tbl}`);
        if (tbl === 'private_galleries') {
          tableMap[tbl] = rows.map((r) => ({ ...r, password_hash: '[REDACTED]' }));
        } else {
          tableMap[tbl] = rows;
        }
      }

      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="pk-photography-backup-${stamp}.json"`
      );
      res.send(JSON.stringify(dump, null, 2));
    } catch (err) {
      console.error('GET /api/admin/backup/export error:', err);
      res.status(500).json({ error: 'Failed to export database backup.' });
    }
  });

  app.post('/api/admin/backup/cleanup-orphans', ...allowSuperAdminOnly, async (req, res) => {
    try {
      const dryRun = req.body?.dryRun !== false;
      const referenced = new Set<string>();

      const addRef = (url: unknown) => {
        if (typeof url !== 'string') return;
        const clean = url.trim().split('?')[0];
        if (clean.startsWith('/uploads/')) {
          const rel = clean.replace(/^\/uploads\//, '');
          const resolved = path.resolve(UPLOADS_ROOT, rel);
          if (resolved.startsWith(UPLOADS_ROOT + path.sep)) {
            referenced.add(resolved);
          }
        }
      };

      const [media, slides, wm, posts, products, settings, teamPhotos, packageCovers, contentBlocks, seoImages] =
        await Promise.all([
          db.query<{ thumb_url: string; medium_url: string; large_url: string }>(
            'SELECT thumb_url, medium_url, large_url FROM media_items'
          ),
          db.query<{ image_url: string }>('SELECT image_url FROM hero_slides'),
          db.query<{ logo_url: string }>('SELECT logo_url FROM watermark_settings'),
          db.query<{ cover_image_url: string; og_image_url: string; content_html: string }>(
            'SELECT cover_image_url, og_image_url, content_html FROM blog_posts'
          ),
          db.query<{ image_url: string }>('SELECT image_url FROM store_products'),
          db.query<{ setting_value: string }>(
            "SELECT setting_value FROM site_settings WHERE setting_key IN ('logo_url', 'favicon_url', 'pkg_cover_wedding', 'pkg_cover_outdoor')"
          ),
          db.query<{ photo_url: string | null }>(
            'SELECT photo_url FROM team_members WHERE photo_url IS NOT NULL'
          ),
          db
            .query<{ cover_image_url: string | null }>(
              'SELECT cover_image_url FROM packages WHERE cover_image_url IS NOT NULL'
            )
            .catch(() => [] as Array<{ cover_image_url: string | null }>),
          db
            .query<{ value_en: string; value_bn: string }>(
              "SELECT value_en, value_bn FROM content_blocks WHERE block_type IN ('image', 'video', 'audio', 'url')"
            )
            .catch(() => [] as Array<{ value_en: string; value_bn: string }>),
          db
            .query<{ og_image_url: string }>('SELECT og_image_url FROM seo_meta')
            .catch(() => [] as Array<{ og_image_url: string }>),
        ]);

      for (const m of media) {
        addRef(m.thumb_url);
        addRef(m.medium_url);
        addRef(m.large_url);
      }
      for (const s of slides) addRef(s.image_url);
      for (const w of wm) addRef(w.logo_url);
      for (const p of posts) {
        addRef(p.cover_image_url);
        addRef(p.og_image_url);
        const matches = String(p.content_html || '').match(/\/uploads\/[^\s"'<>]+/g);
        if (matches) matches.forEach(addRef);
      }
      for (const sp of products) addRef(sp.image_url);
      for (const st of settings) addRef(st.setting_value);
      for (const tm of teamPhotos) addRef(tm.photo_url);
      for (const pc of packageCovers) addRef(pc.cover_image_url);
      for (const cb of contentBlocks) {
        addRef(cb.value_en);
        addRef(cb.value_bn);
      }
      for (const sm of seoImages) addRef(sm.og_image_url);

      const allFiles = walkUploadsFiles(UPLOADS_ROOT);
      const orphans: Array<{ relativePath: string; sizeBytes: number }> = [];
      let reclaimedBytes = 0;

      for (const filePath of allFiles) {
        if (!referenced.has(filePath)) {
          const stat = fs.statSync(filePath);
          const rel = '/' + path.relative(process.cwd(), filePath).replace(/\\/g, '/');
          orphans.push({ relativePath: rel, sizeBytes: stat.size });
          reclaimedBytes += stat.size;
          if (!dryRun) {
            try {
              fs.unlinkSync(filePath);
            } catch (unlinkErr) {
              console.warn('[OrphanCleanup] Could not remove:', filePath, unlinkErr);
            }
            await deleteMediaBlob(rel);
          }
        }
      }

      // Also scan media_blobs for DB-only orphan entries (e.g., after redeploy)
      const referencedKeys = new Set<string>();
      for (const absPath of referenced) {
        const relKey = path.relative(UPLOADS_ROOT, absPath).split(path.sep).join('/');
        const norm = normalizeUploadFileKey(relKey);
        if (norm) referencedKeys.add(norm);
      }
      const diskSeenKeys = new Set<string>(
        orphans
          .map((o) => normalizeUploadFileKey(o.relativePath))
          .filter((k): k is string => Boolean(k))
      );

      const blobRows = await db.query<{ file_key: string; size_bytes: number }>(
        'SELECT file_key, size_bytes FROM media_blobs'
      );
      for (const row of blobRows) {
        const key = String(row.file_key || '');
        if (!key || referencedKeys.has(key) || diskSeenKeys.has(key)) continue;
        const sizeBytes = Number(row.size_bytes || 0);
        orphans.push({ relativePath: `/uploads/${key}`, sizeBytes });
        reclaimedBytes += sizeBytes;
        if (!dryRun) {
          await deleteMediaBlob(key);
        }
      }

      res.json({
        ok: true,
        dryRun,
        totalScannedFiles: allFiles.length + blobRows.length,
        orphanCount: orphans.length,
        reclaimedBytes,
        orphans: orphans.slice(0, 100),
      });
    } catch (err) {
      console.error('POST /api/admin/backup/cleanup-orphans error:', err);
      res.status(500).json({ error: 'Failed to scan uploads directory.' });
    }
  });

  /* =========================================================
     7. ANALYTICS & REAL-TIME NOTIFICATIONS (super_admin + editor)
     ========================================================= */

  app.get('/api/admin/analytics', ...allowEditorial, async (_req, res) => {
    try {
      const [
        albumsCountRow,
        pendingBookingsRow,
        galleriesCountRow,
        unreadNotifRow,
        totalOrdersRow,
        blogCountRow,
        bookingRows,
        orderRows,
        topAlbumRows,
      ] = await Promise.all([
        db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM albums WHERE is_published = 1'),
        db.queryOne<{ cnt: number }>(
          "SELECT COUNT(*) AS cnt FROM bookings WHERE status IN ('Pending', 'new', 'contacted')"
        ),
        db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM private_galleries'),
        db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM notifications_log WHERE is_read = 0'),
        db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM orders'),
        db.queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM blog_posts WHERE is_published = 1'),
        db.query<{
          status: string;
          total_amount_bdt: number;
          advance_amount_bdt: number;
          created_at: string;
        }>('SELECT status, total_amount_bdt, advance_amount_bdt, created_at FROM bookings'),
        db.query<{ payment_status: string; total_bdt: number; created_at: string }>(
          'SELECT payment_status, total_bdt, created_at FROM orders'
        ),
        db.query<{ id: number; title: string; slug: string; view_count: number; location: string }>(
          'SELECT id, title, slug, view_count, location FROM albums WHERE is_published = 1 ORDER BY view_count DESC, id ASC LIMIT 6'
        ),
      ]);

      const now = new Date();
      const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

      // Build last 6 months keys
      const months: Array<{
        key: string;
        label: string;
        bookingRevenueBdt: number;
        storeRevenueBdt: number;
        totalRevenueBdt: number;
        bookingsCount: number;
        ordersCount: number;
      }> = [];
      for (let offset = 5; offset >= 0; offset--) {
        const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const label = d.toLocaleString('en-US', { month: 'short', year: '2-digit' });
        months.push({
          key,
          label,
          bookingRevenueBdt: 0,
          storeRevenueBdt: 0,
          totalRevenueBdt: 0,
          bookingsCount: 0,
          ordersCount: 0,
        });
      }
      const monthMap = new Map(months.map((m) => [m.key, m]));

      let thisMonthRevenueBdt = 0;

      for (const b of bookingRows) {
        const mk = String(b.created_at || '').slice(0, 7);
        const bucket = monthMap.get(mk);
        const isConfirmed =
          b.status === 'Confirmed' ||
          b.status === 'Completed' ||
          b.status === 'confirmed' ||
          b.status === 'completed';
        const rev = isConfirmed
          ? Number(b.advance_amount_bdt || 0) > 0
            ? Number(b.advance_amount_bdt)
            : Number(b.total_amount_bdt || 0)
          : 0;
        if (bucket) {
          bucket.bookingsCount += 1;
          bucket.bookingRevenueBdt += rev;
          bucket.totalRevenueBdt += rev;
        }
        if (mk === thisMonthKey) {
          thisMonthRevenueBdt += rev;
        }
      }

      for (const o of orderRows) {
        const mk = String(o.created_at || '').slice(0, 7);
        const bucket = monthMap.get(mk);
        const isPaid = o.payment_status === 'paid';
        const rev = isPaid ? Number(o.total_bdt || 0) : 0;
        if (bucket) {
          bucket.ordersCount += 1;
          bucket.storeRevenueBdt += rev;
          bucket.totalRevenueBdt += rev;
        }
        if (mk === thisMonthKey) {
          thisMonthRevenueBdt += rev;
        }
      }

      res.json({
        dbMode: db.mode,
        kpis: {
          publishedAlbums: Number(albumsCountRow?.cnt || 0),
          pendingBookings: Number(pendingBookingsRow?.cnt || 0),
          thisMonthRevenueBdt,
          totalClientGalleries: Number(galleriesCountRow?.cnt || 0),
          unreadNotifications: Number(unreadNotifRow?.cnt || 0),
          totalOrders: Number(totalOrdersRow?.cnt || 0),
          publishedJournalPosts: Number(blogCountRow?.cnt || 0),
        },
        monthlySeries: months,
        topAlbums: topAlbumRows.map((a) => ({
          id: Number(a.id),
          title: String(a.title || ''),
          shortTitle:
            String(a.title || '').length > 22
              ? `${String(a.title).slice(0, 20)}…`
              : String(a.title || ''),
          slug: String(a.slug || ''),
          views: Number(a.view_count || 0),
          location: String(a.location || ''),
        })),
      });
    } catch (err) {
      console.error('GET /api/admin/analytics error:', err);
      res.status(500).json({ error: 'Failed to load analytics.' });
    }
  });

  app.get('/api/admin/notifications', ...allowEditorial, async (_req, res) => {
    try {
      const [rows, settings] = await Promise.all([
        db.query<Record<string, unknown>>(
          'SELECT * FROM notifications_log ORDER BY id DESC LIMIT 40'
        ),
        getSettingsMap(db),
      ]);
      const notifications = rows.map((r) => ({
        id: Number(r.id),
        eventType: String(r.event_type || 'new_booking'),
        title: String(r.title || ''),
        message: String(r.message || ''),
        channel: String(r.channel || 'email'),
        status: String(r.status || 'logged_preview'),
        isRead: Boolean(r.is_read),
        createdAt: String(r.created_at || ''),
      }));
      res.json({
        notifications,
        unreadCount: notifications.filter((n) => !n.isRead).length,
        whatsappNumber: (settings.whatsapp_number || '8801617666229').replace(/\D/g, ''),
        whatsappTemplate:
          settings.whatsapp_alert_template ||
          'Hello from PK Photography (পিকে ফটোগ্রাফি)! Regarding: {{title}} — {{message}}',
      });
    } catch (err) {
      console.error('GET /api/admin/notifications error:', err);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  app.post('/api/admin/notifications/mark-read', ...allowEditorial, async (req, res) => {
    try {
      if (req.body?.all) {
        await db.execute('UPDATE notifications_log SET is_read = 1 WHERE is_read = 0');
      } else {
        const id = Number(req.body?.id);
        if (Number.isInteger(id) && id > 0) {
          await db.execute('UPDATE notifications_log SET is_read = 1 WHERE id = ?', [id]);
        }
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/admin/notifications/mark-read error:', err);
      res.status(500).json({ error: 'Failed to mark notifications as read.' });
    }
  });
}
