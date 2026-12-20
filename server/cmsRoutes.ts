import type { Express, NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { requireAuth, requireRole } from './auth.ts';
import type { DbClient } from './db.ts';
import {
  isAllowedAudioVideoMime,
  isAllowedImageMime,
  MediaBlobPersistenceError,
  processUploadedImage,
  processUploadedVideoOrAudio,
} from './mediaProcessor.ts';
import { uploadRateLimiter } from './security.ts';

const ALLOWED_BLOCK_TYPES = new Set(['text', 'textarea', 'image', 'video', 'audio', 'url']);

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeMultiline(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function isSafeBlockUrl(raw: string): boolean {
  const cleaned = raw.trim();
  if (!cleaned) return true;
  if (/^(javascript|vbscript|data):/i.test(cleaned)) return false;
  if (cleaned.startsWith('/') && !cleaned.startsWith('//')) return true;
  try {
    const parsed = new URL(cleaned);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatBdtPrice(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'Contact for price';
  const rounded = Math.round(amount);
  const formatted = new Intl.NumberFormat('en-IN').format(rounded);
  return `${formatted} BDT`;
}

interface PackagePriceRow {
  slug: string;
  title: string;
  category: string;
  price_numeric: number;
  price_display: string;
}

interface PlaceholderContext {
  packagesBySlug: Map<string, PackagePriceRow>;
  minByCategory: Map<string, number>;
  maxByCategory: Map<string, number>;
  allMin: number | null;
  allMax: number | null;
  sitePhone: string;
  packageTokens: Array<{ token: string; label: string; currentValue: string }>;
}

async function buildPlaceholderContext(db: DbClient): Promise<PlaceholderContext> {
  const [pkgRows, phoneRow] = await Promise.all([
    db.query<PackagePriceRow>(
      'SELECT slug, title, category, price_numeric, price_display FROM packages WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
    ),
    db.queryOne<{ setting_value: string }>(
      'SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1',
      ['phone']
    ),
  ]);

  const packagesBySlug = new Map<string, PackagePriceRow>();
  const minByCategory = new Map<string, number>();
  const maxByCategory = new Map<string, number>();
  let allMin: number | null = null;
  let allMax: number | null = null;

  for (const pkg of pkgRows) {
    const slug = String(pkg.slug || '').trim().toLowerCase();
    const cat = String(pkg.category || '').trim().toLowerCase();
    const price = Number(pkg.price_numeric || 0);
    if (slug) {
      packagesBySlug.set(slug, {
        slug,
        title: String(pkg.title || ''),
        category: cat,
        price_numeric: price,
        price_display: String(pkg.price_display || ''),
      });
    }
    if (price > 0) {
      if (allMin === null || price < allMin) allMin = price;
      if (allMax === null || price > allMax) allMax = price;
      const prevMin = minByCategory.get(cat);
      if (prevMin === undefined || price < prevMin) minByCategory.set(cat, price);
      const prevMax = maxByCategory.get(cat);
      if (prevMax === undefined || price > prevMax) maxByCategory.set(cat, price);
    }
  }

  const sitePhone = String(phoneRow?.setting_value || '01617-666229').trim() || '01617-666229';

  const packageTokens: Array<{ token: string; label: string; currentValue: string }> = [
    {
      token: '{{packages:wedding:min_price}}',
      label: 'Wedding Minimum Price',
      currentValue: formatBdtPrice(minByCategory.get('wedding') ?? 0),
    },
    {
      token: '{{packages:wedding:max_price}}',
      label: 'Wedding Maximum Price',
      currentValue: formatBdtPrice(maxByCategory.get('wedding') ?? 0),
    },
    {
      token: '{{packages:outdoor:min_price}}',
      label: 'Outdoor Minimum Price',
      currentValue: formatBdtPrice(minByCategory.get('outdoor') ?? 0),
    },
    {
      token: '{{packages:outdoor:max_price}}',
      label: 'Outdoor Maximum Price',
      currentValue: formatBdtPrice(maxByCategory.get('outdoor') ?? 0),
    },
    {
      token: '{{site:phone}}',
      label: 'Studio Phone',
      currentValue: sitePhone,
    },
  ];

  for (const pkg of packagesBySlug.values()) {
    packageTokens.push({
      token: `{{package:${pkg.slug}:price}}`,
      label: `${pkg.title} Price`,
      currentValue:
        pkg.price_numeric > 0
          ? formatBdtPrice(pkg.price_numeric)
          : pkg.price_display || 'Contact for price',
    });
  }

  return {
    packagesBySlug,
    minByCategory,
    maxByCategory,
    allMin,
    allMax,
    sitePhone,
    packageTokens,
  };
}

export function resolveFaqPlaceholders(text: string, ctx: PlaceholderContext): string {
  if (!text || !text.includes('{{')) return text;
  return text.replace(/\{\{\s*([a-zA-Z0-9_:-]+)\s*\}\}/g, (match, rawExpr: string) => {
    const expr = rawExpr.toLowerCase();
    if (expr === 'site:phone') {
      return ctx.sitePhone;
    }

    const pkgMatch = expr.match(/^package:([a-z0-9_-]+):(price|title)$/);
    if (pkgMatch) {
      const slug = pkgMatch[1];
      const field = pkgMatch[2];
      const pkg = ctx.packagesBySlug.get(slug);
      if (!pkg) return match;
      if (field === 'title') return pkg.title;
      return pkg.price_numeric > 0
        ? formatBdtPrice(pkg.price_numeric)
        : pkg.price_display || 'Contact for price';
    }

    const rangeMatch = expr.match(/^packages:(wedding|outdoor|all):(min_price|max_price)$/);
    if (rangeMatch) {
      const cat = rangeMatch[1];
      const bound = rangeMatch[2];
      const val =
        cat === 'all'
          ? bound === 'min_price'
            ? ctx.allMin
            : ctx.allMax
          : bound === 'min_price'
            ? ctx.minByCategory.get(cat) ?? null
            : ctx.maxByCategory.get(cat) ?? null;
      return val && val > 0 ? formatBdtPrice(val) : 'Contact for price';
    }

    return match;
  });
}

function formatContentBlockRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    key: String(row.block_key || ''),
    page: String(row.page || 'general'),
    section: String(row.section || 'general'),
    label: String(row.label || ''),
    valueEn: String(row.value_en ?? ''),
    valueBn: String(row.value_bn ?? ''),
    type: String(row.block_type || 'text') as 'text' | 'textarea' | 'image' | 'video' | 'audio' | 'url',
    sortOrder: Number(row.sort_order || 0),
    updatedAt: String(row.updated_at || ''),
  };
}

function formatFaqRow(row: Record<string, unknown>, ctx: PlaceholderContext, includeTemplates: boolean) {
  const rawAnswerEn = String(row.answer_en || '');
  const rawAnswerBn = String(row.answer_bn || '');
  const resolvedAnswerEn = resolveFaqPlaceholders(rawAnswerEn, ctx);
  const resolvedAnswerBn = resolveFaqPlaceholders(rawAnswerBn, ctx);

  if (includeTemplates) {
    return {
      id: Number(row.id),
      questionEn: String(row.question_en || ''),
      questionBn: String(row.question_bn || ''),
      answerEn: rawAnswerEn,
      answerBn: rawAnswerBn,
      resolvedAnswerEn,
      resolvedAnswerBn,
      sortOrder: Number(row.sort_order || 0),
      isActive: Boolean(row.is_active),
      createdAt: String(row.created_at || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  return {
    id: Number(row.id),
    questionEn: String(row.question_en || ''),
    questionBn: String(row.question_bn || ''),
    answerEn: resolvedAnswerEn,
    answerBn: resolvedAnswerBn || resolvedAnswerEn,
    sortOrder: Number(row.sort_order || 0),
  };
}

const cmsMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    if (isAllowedImageMime(mime) || isAllowedAudioVideoMime(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WebP images, MP4/WebM videos, or MP3/WAV audio are allowed.'));
    }
  },
});

export function registerCmsRoutes(app: Express, db: DbClient): void {
  const allowEditorial = [requireAuth, requireRole('super_admin', 'editor')] as const;

  /* =========================================================
     1. PUBLIC CONTENT BLOCKS & FAQS (Always no-store)
     ========================================================= */

  app.get('/api/content-blocks', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const pageFilter = sanitizeString(req.query.page, 60).toLowerCase();
      const rows = pageFilter
        ? await db.query<Record<string, unknown>>(
            'SELECT * FROM content_blocks WHERE page = ? ORDER BY sort_order ASC, id ASC',
            [pageFilter]
          )
        : await db.query<Record<string, unknown>>(
            'SELECT * FROM content_blocks ORDER BY sort_order ASC, id ASC'
          );

      const blocks = rows.map(formatContentBlockRow);
      const map: Record<string, { valueEn: string; valueBn: string; type: string }> = {};
      for (const b of blocks) {
        map[b.key] = { valueEn: b.valueEn, valueBn: b.valueBn, type: b.type };
      }
      res.json({ blocks, map });
    } catch (err) {
      console.error('GET /api/content-blocks error:', err);
      res.status(500).json({ error: 'Failed to load site content blocks.' });
    }
  });

  app.get('/api/faqs', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const [rows, ctx] = await Promise.all([
        db.query<Record<string, unknown>>(
          'SELECT * FROM faq_items WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
        ),
        buildPlaceholderContext(db),
      ]);
      res.json({
        faqs: rows.map((row) => formatFaqRow(row, ctx, false)),
      });
    } catch (err) {
      console.error('GET /api/faqs error:', err);
      res.status(500).json({ error: 'Failed to load FAQs.' });
    }
  });

  /* =========================================================
     2. ADMIN CONTENT BLOCKS CRUD & MEDIA UPLOAD
     ========================================================= */

  app.get('/api/admin/content-blocks', ...allowEditorial, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const pageFilter = sanitizeString(req.query.page, 60).toLowerCase();
      const rows = pageFilter
        ? await db.query<Record<string, unknown>>(
            'SELECT * FROM content_blocks WHERE page = ? ORDER BY sort_order ASC, id ASC',
            [pageFilter]
          )
        : await db.query<Record<string, unknown>>(
            'SELECT * FROM content_blocks ORDER BY sort_order ASC, id ASC'
          );
      res.json({ blocks: rows.map(formatContentBlockRow) });
    } catch (err) {
      console.error('GET /api/admin/content-blocks error:', err);
      res.status(500).json({ error: 'Failed to load content blocks.' });
    }
  });

  app.put('/api/admin/content-blocks/:idOrKey', ...allowEditorial, async (req, res) => {
    try {
      const rawParam = sanitizeString(req.params.idOrKey, 120);
      if (!rawParam) {
        res.status(400).json({ error: 'Invalid content block identifier.' });
        return;
      }

      const isNumericId = /^\d+$/.test(rawParam);
      const existing = isNumericId
        ? await db.queryOne<Record<string, unknown>>(
            'SELECT * FROM content_blocks WHERE id = ? LIMIT 1',
            [Number(rawParam)]
          )
        : await db.queryOne<Record<string, unknown>>(
            'SELECT * FROM content_blocks WHERE block_key = ? LIMIT 1',
            [rawParam]
          );

      if (!existing) {
        res.status(404).json({ error: 'Content block not found.' });
        return;
      }

      const blockType = String(existing.block_type || 'text');
      const body = req.body ?? {};
      const maxLen = blockType === 'textarea' ? 12000 : 1200;

      const valueEn =
        body.valueEn !== undefined
          ? sanitizeMultiline(body.valueEn, maxLen)
          : String(existing.value_en ?? '');
      const valueBn =
        body.valueBn !== undefined
          ? sanitizeMultiline(body.valueBn, maxLen)
          : String(existing.value_bn ?? '');
      const label =
        body.label !== undefined
          ? sanitizeString(body.label, 180) || String(existing.label)
          : String(existing.label);
      const sortOrder =
        body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
          ? Math.floor(Number(body.sortOrder))
          : Number(existing.sort_order || 0);

      if (blockType === 'url' || blockType === 'image' || blockType === 'video' || blockType === 'audio') {
        if (!isSafeBlockUrl(valueEn) || !isSafeBlockUrl(valueBn)) {
          res.status(400).json({
            error: 'URLs must be relative (/...) or start with http:// or https://.',
          });
          return;
        }
      }

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      await db.execute(
        `UPDATE content_blocks
         SET label = ?, value_en = ?, value_bn = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`,
        [label, valueEn, valueBn, sortOrder, nowStr, Number(existing.id)]
      );

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM content_blocks WHERE id = ? LIMIT 1',
        [Number(existing.id)]
      );
      res.json({ block: updated ? formatContentBlockRow(updated) : null });
    } catch (err) {
      console.error('PUT /api/admin/content-blocks/:idOrKey error:', err);
      res.status(500).json({ error: 'Failed to update content block.' });
    }
  });

  app.post(
    '/api/admin/content-blocks/upload',
    uploadRateLimiter,
    ...allowEditorial,
    (req: Request, res: Response, next: NextFunction) => {
      cmsMediaUpload.single('file')(req, res, (err: unknown) => {
        if (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Invalid file upload.',
          });
          return;
        }
        next();
      });
    },
    async (req, res) => {
      try {
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Please select a file to upload.' });
          return;
        }

        const expectedType = sanitizeString(req.body?.blockType, 20).toLowerCase();
        const mime = String(file.mimetype || '').toLowerCase();

        if (isAllowedImageMime(mime)) {
          if (expectedType && expectedType !== 'image' && ALLOWED_BLOCK_TYPES.has(expectedType)) {
            res.status(400).json({ error: `Expected a ${expectedType} file, not an image.` });
            return;
          }
          const processed = await processUploadedImage(file.buffer, mime, {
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
          res.status(201).json({
            url: processed.largeUrl,
            thumbUrl: processed.thumbUrl,
            mediaType: 'image',
          });
          return;
        }

        if (isAllowedAudioVideoMime(mime)) {
          const processed = await processUploadedVideoOrAudio(
            file.buffer,
            mime,
            file.originalname
          );
          if (expectedType && expectedType !== processed.mediaType) {
            res.status(400).json({
              error: `Expected a ${expectedType} file, but received ${processed.mediaType}.`,
            });
            return;
          }
          res.status(201).json({
            url: processed.url,
            thumbUrl: null,
            mediaType: processed.mediaType,
          });
          return;
        }

        res.status(400).json({
          error: 'Unsupported file type. Upload JPG, PNG, WebP, MP4, WebM, MP3, or WAV.',
        });
      } catch (err) {
        console.error('POST /api/admin/content-blocks/upload error:', err);
        if (err instanceof MediaBlobPersistenceError) {
          res.status(500).json({
            error: err.message,
            filePath: `/uploads/${err.fileKey}`,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to upload media.';
        const status =
          msg.includes('Unsupported') ||
          msg.includes('signature') ||
          msg.includes('Only ') ||
          msg.includes('exceeds')
            ? 400
            : 500;
        res.status(status).json({ error: status === 400 ? msg : 'Failed to upload media.' });
      }
    }
  );

  /* =========================================================
     3. ADMIN FAQS CRUD (Dynamic Package Price Tokens)
     ========================================================= */

  app.get('/api/admin/faqs', ...allowEditorial, async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const [rows, ctx] = await Promise.all([
        db.query<Record<string, unknown>>(
          'SELECT * FROM faq_items ORDER BY sort_order ASC, id ASC'
        ),
        buildPlaceholderContext(db),
      ]);
      res.json({
        faqs: rows.map((row) => formatFaqRow(row, ctx, true)),
        packageTokens: ctx.packageTokens,
      });
    } catch (err) {
      console.error('GET /api/admin/faqs error:', err);
      res.status(500).json({ error: 'Failed to load FAQs.' });
    }
  });

  app.post('/api/admin/faqs', ...allowEditorial, async (req, res) => {
    try {
      const body = req.body ?? {};
      const questionEn = sanitizeString(body.questionEn, 300);
      const questionBn = sanitizeString(body.questionBn, 340);
      const answerEn = sanitizeMultiline(body.answerEn, 5000);
      const answerBn = sanitizeMultiline(body.answerBn, 5000);
      const isActive = body.isActive === false ? 0 : 1;

      if (questionEn.length < 3) {
        res.status(400).json({ error: 'FAQ question (English) must be at least 3 characters.' });
        return;
      }
      if (answerEn.length < 3) {
        res.status(400).json({ error: 'FAQ answer (English) must be at least 3 characters.' });
        return;
      }

      const maxRow = await db.queryOne<{ max_order: number | null }>(
        'SELECT MAX(sort_order) AS max_order FROM faq_items'
      );
      const sortOrder =
        body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
          ? Math.floor(Number(body.sortOrder))
          : Number(maxRow?.max_order || 0) + 1;

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const ins = await db.execute(
        `INSERT INTO faq_items (question_en, question_bn, answer_en, answer_bn, sort_order, is_active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [questionEn, questionBn, answerEn, answerBn, sortOrder, isActive, nowStr]
      );

      const [created, ctx] = await Promise.all([
        db.queryOne<Record<string, unknown>>('SELECT * FROM faq_items WHERE id = ? LIMIT 1', [
          Number(ins.insertId),
        ]),
        buildPlaceholderContext(db),
      ]);
      res.status(201).json({
        faq: created ? formatFaqRow(created, ctx, true) : null,
      });
    } catch (err) {
      console.error('POST /api/admin/faqs error:', err);
      res.status(500).json({ error: 'Failed to create FAQ.' });
    }
  });

  app.put('/api/admin/faqs/:id', ...allowEditorial, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid FAQ ID.' });
        return;
      }

      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM faq_items WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'FAQ not found.' });
        return;
      }

      const body = req.body ?? {};
      const questionEn =
        body.questionEn !== undefined
          ? sanitizeString(body.questionEn, 300)
          : String(existing.question_en || '');
      const questionBn =
        body.questionBn !== undefined
          ? sanitizeString(body.questionBn, 340)
          : String(existing.question_bn || '');
      const answerEn =
        body.answerEn !== undefined
          ? sanitizeMultiline(body.answerEn, 5000)
          : String(existing.answer_en || '');
      const answerBn =
        body.answerBn !== undefined
          ? sanitizeMultiline(body.answerBn, 5000)
          : String(existing.answer_bn || '');
      const sortOrder =
        body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
          ? Math.floor(Number(body.sortOrder))
          : Number(existing.sort_order || 0);
      const isActive =
        body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active ?? 1);

      if (questionEn.length < 3 || answerEn.length < 3) {
        res.status(400).json({ error: 'FAQ question and answer must each be at least 3 characters.' });
        return;
      }

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      await db.execute(
        `UPDATE faq_items
         SET question_en = ?, question_bn = ?, answer_en = ?, answer_bn = ?, sort_order = ?, is_active = ?, updated_at = ?
         WHERE id = ?`,
        [questionEn, questionBn, answerEn, answerBn, sortOrder, isActive, nowStr, id]
      );

      const [updated, ctx] = await Promise.all([
        db.queryOne<Record<string, unknown>>('SELECT * FROM faq_items WHERE id = ? LIMIT 1', [id]),
        buildPlaceholderContext(db),
      ]);
      res.json({ faq: updated ? formatFaqRow(updated, ctx, true) : null });
    } catch (err) {
      console.error('PUT /api/admin/faqs/:id error:', err);
      res.status(500).json({ error: 'Failed to update FAQ.' });
    }
  });

  app.delete('/api/admin/faqs/:id', ...allowEditorial, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid FAQ ID.' });
        return;
      }
      await db.execute('DELETE FROM faq_items WHERE id = ?', [id]);
      res.json({ ok: true });
    } catch (err) {
      console.error('DELETE /api/admin/faqs/:id error:', err);
      res.status(500).json({ error: 'Failed to delete FAQ.' });
    }
  });
}
