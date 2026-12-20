import crypto from 'node:crypto';
import path from 'node:path';
import type { Express } from 'express';
import multer from 'multer';
import { requireAuth } from './auth.ts';
import type { DbClient } from './db.ts';
import {
  ensureLocalUploadFromBlob,
  isAllowedImageFilename,
  isAllowedImageMime,
  processUploadedImage,
  resolveReadableMediaPath,
} from './mediaProcessor.ts';
import {
  getGatewayEnvStatus,
  PAYMENT_GATEWAYS,
  resolveEffectiveMode,
} from './payments/gateways.ts';
import type { GatewayKey } from './payments/types.ts';
import { createStudioNotification } from './notifications.ts';
import { validateAndNormalizeBdPhone } from './phoneValidation.ts';
import { orderRateLimiter, uploadRateLimiter } from './security.ts';

const ALLOWED_PRODUCT_TYPES = [
  'framed_print',
  'canvas',
  'digital_download',
  'album_box',
] as const;
type ProductType = (typeof ALLOWED_PRODUCT_TYPES)[number];

const ALLOWED_ORDER_STATUSES = [
  'New',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
] as const;
const ALLOWED_PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'] as const;
const ALLOWED_GATEWAYS: GatewayKey[] = ['sslcommerz', 'bkash', 'nagad', 'stripe', 'paypal'];

const FLAT_SHIPPING_BDT = 250;
const FREE_SHIPPING_THRESHOLD_BDT = 10000;

const productImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (isAllowedImageMime(file.mimetype) && isAllowedImageFilename(file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, and WebP images are supported.'));
    }
  },
});

const DOWNLOAD_SIGNING_SECRET =
  process.env.JWT_SECRET?.trim() ||
  `pk-store-download-${crypto.createHash('sha256').update(process.cwd()).digest('hex')}`;

export interface ProductVariant {
  label: string;
  priceDeltaBdt: number;
}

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
  return cleaned || `product-${Date.now().toString().slice(-6)}`;
}

function parseVariants(raw: unknown): ProductVariant[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      list = [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .map((v) => ({
      label: sanitizeString((v as Record<string, unknown>)?.label, 100),
      priceDeltaBdt: Math.max(
        0,
        Math.round(Number((v as Record<string, unknown>)?.priceDeltaBdt ?? 0))
      ),
    }))
    .filter((v) => v.label.length > 0);
}

function parseStoredDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const str = String(raw).trim();
  if (!str) return null;
  const normalized = str.includes('T') ? str : `${str.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (!Number.isNaN(d.getTime())) return d;
  const fallback = new Date(str);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function normalizeDateTime(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 19).replace('T', ' ');
}

function formatProductRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    mediaItemId: row.media_item_id ? Number(row.media_item_id) : null,
    title: String(row.title || ''),
    titleBn: String(row.title_bn || ''),
    slug: String(row.slug || ''),
    description: String(row.description || ''),
    productType: String(row.product_type || 'framed_print') as ProductType,
    priceBdt: Number(row.price_bdt || 0),
    priceUsd:
      row.price_usd !== null && row.price_usd !== undefined ? Number(row.price_usd) : null,
    variants: parseVariants(row.variants_json),
    stockQty:
      row.stock_qty !== null && row.stock_qty !== undefined ? Number(row.stock_qty) : null,
    imageUrl: String(row.image_url || ''),
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order || 0),
    createdAt: String(row.created_at || ''),
  };
}

function formatCouponRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    code: String(row.code || ''),
    description: String(row.description || ''),
    discountType: row.discount_type === 'fixed_bdt' ? 'fixed_bdt' : 'percent',
    discountValue: Number(row.discount_value || 0),
    minOrderBdt: Number(row.min_order_bdt || 0),
    maxUses: row.max_uses !== null && row.max_uses !== undefined ? Number(row.max_uses) : null,
    usedCount: Number(row.used_count || 0),
    startsAt: row.starts_at ? String(row.starts_at) : null,
    expiresAt: row.expires_at ? String(row.expires_at) : null,
    isActive: Boolean(row.is_active),
    createdAt: String(row.created_at || ''),
  };
}

function signDigitalDownload(orderCode: string, itemId: number, expUnixSec: number): string {
  return crypto
    .createHmac('sha256', DOWNLOAD_SIGNING_SECRET)
    .update(`${orderCode}:${itemId}:${expUnixSec}`)
    .digest('hex');
}

function verifyDigitalDownloadSig(
  orderCode: string,
  itemId: number,
  expUnixSec: number,
  sig: string
): boolean {
  if (!sig || !Number.isFinite(expUnixSec)) return false;
  if (Math.floor(Date.now() / 1000) > expUnixSec) return false;
  const expected = signDigitalDownload(orderCode, itemId, expUnixSec);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyOrderAccessToken(storedToken: unknown, providedToken: unknown): boolean {
  const stored = typeof storedToken === 'string' ? storedToken.trim() : '';
  const provided = typeof providedToken === 'string' ? providedToken.trim() : '';
  if (!stored || !provided || stored.length < 16) return false;
  const a = Buffer.from(stored, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractOrderTokenFromRequest(req: {
  query?: Record<string, unknown>;
  headers?: Record<string, unknown>;
  body?: Record<string, unknown>;
}): string {
  const q = typeof req.query?.token === 'string' ? req.query.token : '';
  const h = typeof req.headers?.['x-order-token'] === 'string' ? req.headers['x-order-token'] : '';
  const b = typeof req.body?.token === 'string' ? req.body.token : '';
  return sanitizeString(q || h || b, 160);
}

async function validateCouponServerSide(
  db: DbClient,
  rawCode: string,
  subtotalBdt: number
): Promise<
  | {
      valid: true;
      couponId: number;
      code: string;
      description: string;
      discountType: 'percent' | 'fixed_bdt';
      discountValue: number;
      discountBdt: number;
    }
  | { valid: false; error: string }
> {
  const code = sanitizeString(rawCode, 60).toUpperCase();
  if (!code) return { valid: false, error: 'Please enter a coupon code.' };

  const row = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM coupons WHERE UPPER(code) = ? LIMIT 1',
    [code]
  );
  if (!row || !Boolean(row.is_active)) {
    return { valid: false, error: 'Invalid or inactive coupon code.' };
  }

  const now = Date.now();
  const startsAt = parseStoredDate(row.starts_at);
  if (startsAt && now < startsAt.getTime()) {
    return { valid: false, error: 'This coupon is not active yet.' };
  }

  const expiresAt = parseStoredDate(row.expires_at);
  if (expiresAt && now > expiresAt.getTime()) {
    return { valid: false, error: 'This coupon code has expired.' };
  }

  const maxUses =
    row.max_uses !== null && row.max_uses !== undefined ? Number(row.max_uses) : null;
  const usedCount = Number(row.used_count || 0);
  if (maxUses !== null && usedCount >= maxUses) {
    return { valid: false, error: 'This coupon has reached its maximum usage limit.' };
  }

  const minOrderBdt = Number(row.min_order_bdt || 0);
  if (subtotalBdt < minOrderBdt) {
    return {
      valid: false,
      error: `Minimum order of ${minOrderBdt.toLocaleString('en-IN')} BDT is required for ${code}.`,
    };
  }

  const discountType = row.discount_type === 'fixed_bdt' ? 'fixed_bdt' : 'percent';
  const discountValue = Math.max(0, Number(row.discount_value || 0));
  let discountBdt = 0;
  if (discountType === 'percent') {
    const pct = Math.min(100, discountValue);
    discountBdt = Math.round((subtotalBdt * pct) / 100);
  } else {
    discountBdt = Math.min(subtotalBdt, Math.round(discountValue));
  }

  return {
    valid: true,
    couponId: Number(row.id),
    code: String(row.code).toUpperCase(),
    description: String(row.description || ''),
    discountType,
    discountValue,
    discountBdt,
  };
}

async function getNextOrderCode(db: DbClient): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `ORD-${year}-`;
  const rows = await db.query<{ order_code: string }>(
    'SELECT order_code FROM orders WHERE order_code LIKE ? ORDER BY id DESC LIMIT 50',
    [`${prefix}%`]
  );
  let maxSeq = 0;
  for (const r of rows) {
    const tail = Number(String(r.order_code || '').slice(prefix.length));
    if (Number.isFinite(tail) && tail > maxSeq) maxSeq = tail;
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

async function buildSafeOrderResponse(
  db: DbClient,
  orderRow: Record<string, unknown>,
  options?: { includeAccessToken?: boolean }
) {
  const orderId = Number(orderRow.id);
  const orderCode = String(orderRow.order_code);
  const paymentStatus = String(orderRow.payment_status);
  const isPaid = paymentStatus === 'paid';
  const paymentMethod = String(orderRow.payment_method);

  const gwRow = await db.queryOne<{ is_sandbox: number }>(
    'SELECT is_sandbox FROM payment_gateway_settings WHERE gateway_key = ? LIMIT 1',
    [paymentMethod]
  );
  const isSandboxMode =
    paymentMethod === 'demo_sandbox' ||
    (ALLOWED_GATEWAYS.includes(paymentMethod as GatewayKey) &&
      resolveEffectiveMode(paymentMethod as GatewayKey, Boolean(gwRow?.is_sandbox ?? 1)) ===
        'sandbox_preview');

  const itemRows = await db.query<Record<string, unknown>>(
    `SELECT oi.*, sp.image_url AS product_image_url
     FROM order_items oi
     LEFT JOIN store_products sp ON sp.id = oi.product_id
     WHERE oi.order_id = ?
     ORDER BY oi.id ASC`,
    [orderId]
  );

  const expSec = Math.floor(Date.now() / 1000) + 60 * 60 * 12; // 12-hour signed link

  const items = itemRows.map((it) => {
    const itemId = Number(it.id);
    const isDigital = String(it.product_type) === 'digital_download';
    let downloadUrl: string | null = null;
    if (isPaid && isDigital) {
      const sig = signDigitalDownload(orderCode, itemId, expSec);
      downloadUrl = `/api/orders/${encodeURIComponent(orderCode)}/download/${itemId}?exp=${expSec}&sig=${sig}`;
    }

    return {
      id: itemId,
      productId: it.product_id ? Number(it.product_id) : null,
      title: String(it.title || ''),
      productType: String(it.product_type || 'framed_print'),
      variantLabel: String(it.variant_label || ''),
      unitPriceBdt: Number(it.unit_price_bdt || 0),
      quantity: Number(it.quantity || 1),
      lineTotalBdt: Number(it.line_total_bdt || 0),
      imageUrl: String(it.product_image_url || ''),
      downloadUrl,
    };
  });

  return {
    id: orderId,
    orderCode,
    customerName: String(orderRow.customer_name || ''),
    customerEmail: String(orderRow.customer_email || ''),
    customerPhone: String(orderRow.customer_phone || ''),
    shippingAddress: String(orderRow.shipping_address || ''),
    subtotalBdt: Number(orderRow.subtotal_bdt || 0),
    discountBdt: Number(orderRow.discount_bdt || 0),
    shippingBdt: Number(orderRow.shipping_bdt || 0),
    totalBdt: Number(orderRow.total_bdt || 0),
    couponCode: orderRow.coupon_code ? String(orderRow.coupon_code) : null,
    currency: String(orderRow.currency || 'BDT'),
    paymentMethod,
    paymentStatus,
    orderStatus: String(orderRow.order_status || 'New'),
    gatewayTxId: orderRow.gateway_tx_id ? String(orderRow.gateway_tx_id) : null,
    ...(options?.includeAccessToken
      ? { accessToken: orderRow.access_token ? String(orderRow.access_token) : '' }
      : {}),
    canSandboxPay: !isPaid && isSandboxMode,
    createdAt: String(orderRow.created_at || ''),
    items,
  };
}

export function registerStoreRoutes(app: Express, db: DbClient): void {
  /* =========================================================
     PUBLIC STORE, COUPONS, PAYMENT METHODS & ORDERS
     ========================================================= */

  app.get('/api/store/products', async (req, res) => {
    try {
      const typeFilter = sanitizeString(req.query.type, 40);
      const validType = ALLOWED_PRODUCT_TYPES.includes(typeFilter as ProductType)
        ? typeFilter
        : null;

      const rows = validType
        ? await db.query<Record<string, unknown>>(
            'SELECT * FROM store_products WHERE is_active = 1 AND product_type = ? ORDER BY sort_order ASC, id ASC',
            [validType]
          )
        : await db.query<Record<string, unknown>>(
            'SELECT * FROM store_products WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
          );

      res.json({ products: rows.map(formatProductRow) });
    } catch (err) {
      console.error('GET /api/store/products error:', err);
      res.status(500).json({ error: 'Failed to load store products.' });
    }
  });

  app.get('/api/store/products/:slug', async (req, res) => {
    try {
      const slug = sanitizeString(req.params.slug, 160);
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM store_products WHERE slug = ? AND is_active = 1 LIMIT 1',
        [slug]
      );
      if (!row) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      res.json({ product: formatProductRow(row) });
    } catch (err) {
      console.error('GET /api/store/products/:slug error:', err);
      res.status(500).json({ error: 'Failed to load product.' });
    }
  });

  app.post('/api/store/coupons/validate', orderRateLimiter, async (req, res) => {
    try {
      const code = sanitizeString(req.body?.code, 60);
      const subtotalBdt = Math.max(0, Math.round(Number(req.body?.subtotalBdt ?? 0)));
      const result = await validateCouponServerSide(db, code, subtotalBdt);
      if (!result.valid) {
        res.status(400).json({ valid: false, error: result.error });
        return;
      }
      res.json({
        valid: true,
        code: result.code,
        description: result.description,
        discountType: result.discountType,
        discountValue: result.discountValue,
        discountBdt: result.discountBdt,
      });
    } catch (err) {
      console.error('POST /api/store/coupons/validate error:', err);
      res.status(500).json({ error: 'Failed to validate coupon.' });
    }
  });

  app.get('/api/store/payment-methods', async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT gateway_key, display_name, is_enabled, is_sandbox FROM payment_gateway_settings WHERE is_enabled = 1 ORDER BY id ASC'
      );
      const methods = rows
        .filter((r) => ALLOWED_GATEWAYS.includes(String(r.gateway_key) as GatewayKey))
        .map((r) => {
          const key = String(r.gateway_key) as GatewayKey;
          const envStatus = getGatewayEnvStatus(key);
          const effectiveMode = resolveEffectiveMode(key, Boolean(r.is_sandbox));
          return {
            gatewayKey: key,
            displayName: String(r.display_name),
            region: envStatus.region,
            mode: effectiveMode,
          };
        });
      res.json({ methods });
    } catch (err) {
      console.error('GET /api/store/payment-methods error:', err);
      res.status(500).json({ error: 'Failed to load payment methods.' });
    }
  });

  // Create Order (Strict Server-Side Totals + Atomic Coupon Usage Increment)
  app.post('/api/orders', orderRateLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const customerName = sanitizeString(body.customerName, 160);
      const customerEmail = sanitizeString(body.customerEmail, 190);
      const rawCustomerPhone = sanitizeString(body.customerPhone, 40);
      const shippingAddress = sanitizeString(body.shippingAddress, 600);
      const currency = body.currency === 'USD' ? 'USD' : 'BDT';
      const couponCodeRaw = sanitizeString(body.couponCode, 60);
      const paymentMethodRaw = sanitizeString(body.paymentMethod, 40) as GatewayKey;
      const rawItems = Array.isArray(body.items) ? body.items : [];

      if (!customerName || customerName.length < 2) {
        res.status(400).json({ error: 'Please provide your full name.', field: 'customerName' });
        return;
      }
      const phoneCheck = validateAndNormalizeBdPhone(rawCustomerPhone);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: phoneCheck.error, field: 'customerPhone' });
        return;
      }
      const customerPhone = phoneCheck.normalized;
      if (customerEmail && !isValidEmail(customerEmail)) {
        res.status(400).json({ error: 'Please enter a valid email address.', field: 'customerEmail' });
        return;
      }
      if (rawItems.length === 0) {
        res.status(400).json({ error: 'Your shopping cart is empty.' });
        return;
      }

      if (!ALLOWED_GATEWAYS.includes(paymentMethodRaw)) {
        res.status(400).json({ error: 'Please select a valid payment method.' });
        return;
      }

      const gwSetting = await db.queryOne<{ is_enabled: number; is_sandbox: number }>(
        'SELECT is_enabled, is_sandbox FROM payment_gateway_settings WHERE gateway_key = ? LIMIT 1',
        [paymentMethodRaw]
      );
      if (!gwSetting || !Boolean(gwSetting.is_enabled)) {
        res.status(400).json({ error: 'Selected payment gateway is currently unavailable.' });
        return;
      }

      // Compute every line item price STRICTLY from store_products DB records
      const resolvedItems: Array<{
        productId: number;
        title: string;
        productType: ProductType;
        variantLabel: string;
        unitPriceBdt: number;
        quantity: number;
        lineTotalBdt: number;
        stockQty: number | null;
      }> = [];

      let hasPhysicalItem = false;
      for (const reqItem of rawItems.slice(0, 30)) {
        const productId = Number(reqItem?.productId ?? reqItem?.id);
        const qty = Math.max(1, Math.min(50, Math.round(Number(reqItem?.quantity || 1))));
        const requestedVariant = sanitizeString(reqItem?.variantLabel, 120);

        if (!Number.isInteger(productId) || productId <= 0) {
          res.status(400).json({ error: 'Invalid product in cart.' });
          return;
        }

        const prod = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM store_products WHERE id = ? AND is_active = 1 LIMIT 1',
          [productId]
        );
        if (!prod) {
          res.status(404).json({ error: 'One of the products in your cart is no longer available.' });
          return;
        }

        const stockQty =
          prod.stock_qty !== null && prod.stock_qty !== undefined ? Number(prod.stock_qty) : null;
        if (stockQty !== null && stockQty < qty) {
          res.status(400).json({
            error: `Insufficient stock for "${String(prod.title)}" (${stockQty} remaining).`,
          });
          return;
        }

        const variants = parseVariants(prod.variants_json);
        let chosenVariant = variants[0] || { label: 'Standard', priceDeltaBdt: 0 };
        if (requestedVariant) {
          const found = variants.find((v) => v.label === requestedVariant);
          if (found) chosenVariant = found;
        }

        const basePrice = Math.max(0, Math.round(Number(prod.price_bdt || 0)));
        const unitPriceBdt = basePrice + chosenVariant.priceDeltaBdt;
        const lineTotalBdt = unitPriceBdt * qty;
        const pType = String(prod.product_type || 'framed_print') as ProductType;
        if (pType !== 'digital_download') hasPhysicalItem = true;

        resolvedItems.push({
          productId,
          title: String(prod.title),
          productType: pType,
          variantLabel: chosenVariant.label,
          unitPriceBdt,
          quantity: qty,
          lineTotalBdt,
          stockQty,
        });
      }

      if (hasPhysicalItem && shippingAddress.length < 5) {
        res.status(400).json({
          error: 'Please enter a shipping address for framed prints, canvas, or album deliveries.',
        });
        return;
      }

      const subtotalBdt = resolvedItems.reduce((sum, i) => sum + i.lineTotalBdt, 0);

      // Server-side coupon validation + atomic increment
      let appliedCouponCode: string | null = null;
      let discountBdt = 0;

      if (couponCodeRaw) {
        const couponCheck = await validateCouponServerSide(db, couponCodeRaw, subtotalBdt);
        if (!couponCheck.valid) {
          res.status(400).json({ error: couponCheck.error });
          return;
        }

        const upd = await db.execute(
          `UPDATE coupons
           SET used_count = used_count + 1
           WHERE id = ? AND is_active = 1 AND (max_uses IS NULL OR used_count < max_uses)`,
          [couponCheck.couponId]
        );
        if (!upd.affectedRows || upd.affectedRows < 1) {
          res.status(400).json({ error: 'This coupon has reached its maximum usage limit.' });
          return;
        }

        appliedCouponCode = couponCheck.code;
        discountBdt = couponCheck.discountBdt;
      }

      const afterDiscount = Math.max(0, subtotalBdt - discountBdt);
      const shippingBdt =
        !hasPhysicalItem || afterDiscount >= FREE_SHIPPING_THRESHOLD_BDT ? 0 : FLAT_SHIPPING_BDT;
      const totalBdt = afterDiscount + shippingBdt;

      const orderCode = await getNextOrderCode(db);
      const accessToken = crypto.randomBytes(32).toString('hex');
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

      const adapter = PAYMENT_GATEWAYS[paymentMethodRaw];
      const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
      const paymentSession = await adapter.createSession({
        orderCode,
        accessToken,
        amountBdt: totalBdt,
        currency,
        customerName,
        customerEmail,
        customerPhone,
        appUrl,
        isSandboxSetting: Boolean(gwSetting.is_sandbox),
      });

      const ins = await db.execute(
        `INSERT INTO orders
          (order_code, access_token, customer_name, customer_email, customer_phone, shipping_address, subtotal_bdt, discount_bdt, shipping_bdt, total_bdt, coupon_code, currency, payment_method, payment_status, order_status, gateway_tx_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'New', ?, ?)`,
        [
          orderCode,
          accessToken,
          customerName,
          customerEmail,
          customerPhone,
          hasPhysicalItem ? shippingAddress : 'Digital Delivery (No physical shipping required)',
          subtotalBdt,
          discountBdt,
          shippingBdt,
          totalBdt,
          appliedCouponCode,
          currency,
          paymentMethodRaw,
          paymentSession.gatewayTxId,
          nowStr,
        ]
      );

      const orderId = Number(ins.insertId);
      for (const item of resolvedItems) {
        await db.execute(
          `INSERT INTO order_items
            (order_id, product_id, title, product_type, variant_label, unit_price_bdt, quantity, line_total_bdt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderId,
            item.productId,
            item.title,
            item.productType,
            item.variantLabel,
            item.unitPriceBdt,
            item.quantity,
            item.lineTotalBdt,
          ]
        );
        if (item.stockQty !== null) {
          await db.execute(
            'UPDATE store_products SET stock_qty = CASE WHEN stock_qty >= ? THEN stock_qty - ? ELSE 0 END WHERE id = ?',
            [item.quantity, item.quantity, item.productId]
          );
        }
      }

      const orderRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM orders WHERE id = ? LIMIT 1',
        [orderId]
      );
      const order = orderRow
        ? await buildSafeOrderResponse(db, orderRow, { includeAccessToken: true })
        : { orderCode, accessToken };

      res.status(201).json({ order, paymentSession });
    } catch (err) {
      console.error('POST /api/orders error:', err);
      res.status(500).json({ error: 'Unable to create order right now.' });
    }
  });

  // Safe Sandbox Payment Confirmation (Requires matching order access token + Sandbox mode)
  app.post('/api/orders/:orderCode/sandbox-pay', orderRateLimiter, async (req, res) => {
    try {
      const orderCode = sanitizeString(req.params.orderCode, 60);
      const providedToken = extractOrderTokenFromRequest(req);
      if (!orderCode || !providedToken) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const orderRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM orders WHERE order_code = ? LIMIT 1',
        [orderCode]
      );
      if (!orderRow || !verifyOrderAccessToken(orderRow.access_token, providedToken)) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const method = String(orderRow.payment_method);
      const gwSetting = await db.queryOne<{ is_sandbox: number }>(
        'SELECT is_sandbox FROM payment_gateway_settings WHERE gateway_key = ? LIMIT 1',
        [method]
      );
      const isSandboxAllowed =
        method === 'demo_sandbox' ||
        (ALLOWED_GATEWAYS.includes(method as GatewayKey) &&
          resolveEffectiveMode(method as GatewayKey, Boolean(gwSetting?.is_sandbox ?? 1)) ===
            'sandbox_preview');

      if (!isSandboxAllowed) {
        res.status(403).json({
          error: 'Sandbox confirmation is disabled while this payment gateway is in Live mode.',
        });
        return;
      }

      const items = await db.query<{ product_type: string }>(
        'SELECT product_type FROM order_items WHERE order_id = ?',
        [Number(orderRow.id)]
      );
      const allDigital =
        items.length > 0 && items.every((i) => String(i.product_type) === 'digital_download');

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const txId =
        String(orderRow.gateway_tx_id || '') ||
        `SANDBOX-PAID-${orderCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      await db.execute(
        `UPDATE orders
         SET payment_status = 'paid', order_status = ?, gateway_tx_id = ?, updated_at = ?
         WHERE id = ?`,
        [allDigital ? 'Delivered' : 'Processing', txId, nowStr, Number(orderRow.id)]
      );

      await createStudioNotification(db, {
        eventType: 'new_order',
        title: `Paid Store Order ${orderCode} — ${String(orderRow.customer_name || '')}`,
        message: `Order ${orderCode} (${Number(orderRow.total_bdt || 0).toLocaleString('en-IN')} BDT) via ${method.toUpperCase()} is now PAID. Customer phone: ${String(orderRow.customer_phone || '')}.`,
      });

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM orders WHERE id = ? LIMIT 1',
        [Number(orderRow.id)]
      );
      const order = updated ? await buildSafeOrderResponse(db, updated) : null;
      res.json({ ok: true, order });
    } catch (err) {
      console.error('POST /api/orders/:orderCode/sandbox-pay error:', err);
      res.status(500).json({ error: 'Failed to process sandbox payment.' });
    }
  });

  // Token-Protected Public Order Confirmation Summary (NEVER exposes PII without valid access_token)
  app.get('/api/orders/:orderCode', async (req, res) => {
    try {
      const orderCode = sanitizeString(req.params.orderCode, 60);
      const providedToken = extractOrderTokenFromRequest(req);
      if (!orderCode || !providedToken) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const orderRow = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM orders WHERE order_code = ? LIMIT 1',
        [orderCode]
      );
      if (!orderRow || !verifyOrderAccessToken(orderRow.access_token, providedToken)) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const order = await buildSafeOrderResponse(db, orderRow);
      res.json({ order });
    } catch (err) {
      console.error('GET /api/orders/:orderCode error:', err);
      res.status(500).json({ error: 'Failed to load order summary.' });
    }
  });

  // Signed Digital Download Endpoint (Strictly requires payment_status === 'paid' + valid HMAC signature)
  app.get('/api/orders/:orderCode/download/:itemId', async (req, res) => {
    try {
      const orderCode = sanitizeString(req.params.orderCode, 60);
      const itemId = Number(req.params.itemId);
      const exp = Number(req.query.exp);
      const sig = sanitizeString(req.query.sig, 128);

      if (!Number.isInteger(itemId) || itemId <= 0) {
        res.status(400).json({ error: 'Invalid order item ID.' });
        return;
      }

      const orderRow = await db.queryOne<Record<string, unknown>>(
        'SELECT id, order_code, payment_status FROM orders WHERE order_code = ? LIMIT 1',
        [orderCode]
      );
      if (!orderRow) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      if (String(orderRow.payment_status) !== 'paid') {
        res.status(403).json({
          error: 'Digital download unlocks automatically once payment is completed.',
        });
        return;
      }

      if (!verifyDigitalDownloadSig(orderCode, itemId, exp, sig)) {
        res.status(403).json({ error: 'Download link is invalid or expired. Refresh your order page.' });
        return;
      }

      const item = await db.queryOne<Record<string, unknown>>(
        `SELECT oi.id, oi.title, oi.product_type, sp.image_url, sp.media_item_id, m.large_url
         FROM order_items oi
         LEFT JOIN store_products sp ON sp.id = oi.product_id
         LEFT JOIN media_items m ON m.id = sp.media_item_id
         WHERE oi.id = ? AND oi.order_id = ? LIMIT 1`,
        [itemId, Number(orderRow.id)]
      );

      if (!item || String(item.product_type) !== 'digital_download') {
        res.status(404).json({ error: 'Digital product item not found in this order.' });
        return;
      }

      const sourceUrl = String(item.large_url || item.image_url || '');
      const resolvedPath =
        resolveReadableMediaPath(sourceUrl) || (await ensureLocalUploadFromBlob(sourceUrl));
      if (!resolvedPath) {
        res.status(404).json({ error: 'Digital artwork file is unavailable on storage.' });
        return;
      }

      const ext = path.extname(resolvedPath) || '.jpg';
      const safeName = `${slugify(String(item.title))}-${orderCode}${ext}`;
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.sendFile(resolvedPath);
    } catch (err) {
      console.error('GET /api/orders/:orderCode/download/:itemId error:', err);
      res.status(500).json({ error: 'Unable to deliver digital download.' });
    }
  });

  /* =========================================================
     ADMIN STORE, PRODUCTS, COUPONS, ORDERS & PAYMENT GATEWAYS
     ========================================================= */

  // Admin: Upload Product Photo
  app.post(
    '/api/admin/store/upload-image',
    requireAuth,
    uploadRateLimiter,
    (req, res, next) => {
      productImageUpload.single('file')(req, res, (err) => {
        if (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Invalid product image upload.',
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
          res.status(400).json({ error: 'Please select an image file to upload.' });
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
        res.status(201).json({
          imageUrl: processed.largeUrl,
          thumbUrl: processed.thumbUrl,
        });
      } catch (err) {
        const message =
          err instanceof Error && err.message ? err.message : 'Failed to process product image.';
        const status = /valid|supported|exceeds|signature|empty|corrupt/i.test(message) ? 400 : 500;
        console.error('POST /api/admin/store/upload-image error:', err);
        res.status(status).json({ error: message });
      }
    }
  );

  // Admin Products CRUD
  app.get('/api/admin/store/products', requireAuth, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM store_products ORDER BY sort_order ASC, id DESC'
      );
      res.json({ products: rows.map(formatProductRow) });
    } catch (err) {
      console.error('GET /api/admin/store/products error:', err);
      res.status(500).json({ error: 'Failed to load store products.' });
    }
  });

  app.post('/api/admin/store/products', requireAuth, async (req, res) => {
    try {
      const body = req.body ?? {};
      const title = sanitizeString(body.title, 200);
      const titleBn = sanitizeString(body.titleBn ?? body.title_bn, 220);
      const description = sanitizeString(body.description, 2000);
      const productType = ALLOWED_PRODUCT_TYPES.includes(body.productType as ProductType)
        ? (body.productType as ProductType)
        : 'framed_print';
      const priceBdt = Math.max(0, Math.round(Number(body.priceBdt ?? 0)));
      const priceUsdRaw = body.priceUsd;
      const priceUsd =
        priceUsdRaw !== null && priceUsdRaw !== undefined && priceUsdRaw !== ''
          ? Math.max(0, Number(priceUsdRaw))
          : null;
      const variants = parseVariants(body.variants);
      const stockRaw = body.stockQty;
      const stockQty =
        productType === 'digital_download' ||
        stockRaw === null ||
        stockRaw === undefined ||
        stockRaw === ''
          ? null
          : Math.max(0, Math.round(Number(stockRaw)));
      const imageUrl = sanitizeString(body.imageUrl, 400);
      const mediaItemId =
        Number.isInteger(Number(body.mediaItemId)) && Number(body.mediaItemId) > 0
          ? Number(body.mediaItemId)
          : null;
      const isActive = body.isActive === false ? 0 : 1;
      const sortOrder = Number(body.sortOrder) || 0;

      if (!title || title.length < 2) {
        res.status(400).json({ error: 'Product title is required.' });
        return;
      }

      let slug = slugify(sanitizeString(body.slug, 160) || title);
      const conflict = await db.queryOne<{ id: number }>(
        'SELECT id FROM store_products WHERE slug = ? LIMIT 1',
        [slug]
      );
      if (conflict) slug = `${slug}-${Date.now().toString().slice(-4)}`;

      const ins = await db.execute(
        `INSERT INTO store_products
          (media_item_id, title, title_bn, slug, description, product_type, price_bdt, price_usd, variants_json, stock_qty, image_url, is_active, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          mediaItemId,
          title,
          titleBn,
          slug,
          description,
          productType,
          priceBdt,
          priceUsd,
          JSON.stringify(
            variants.length > 0 ? variants : [{ label: 'Standard Edition', priceDeltaBdt: 0 }]
          ),
          stockQty,
          imageUrl,
          isActive,
          sortOrder,
        ]
      );

      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM store_products WHERE id = ? LIMIT 1',
        [Number(ins.insertId)]
      );
      res.status(201).json({ product: created ? formatProductRow(created) : { id: Number(ins.insertId) } });
    } catch (err) {
      console.error('POST /api/admin/store/products error:', err);
      res.status(500).json({ error: 'Failed to create product.' });
    }
  });

  app.put('/api/admin/store/products/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid product ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM store_products WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }

      const body = req.body ?? {};
      const title =
        body.title !== undefined
          ? sanitizeString(body.title, 200) || String(existing.title)
          : String(existing.title);
      const titleBn =
        body.titleBn !== undefined ? sanitizeString(body.titleBn, 220) : String(existing.title_bn || '');
      const description =
        body.description !== undefined
          ? sanitizeString(body.description, 2000)
          : String(existing.description || '');
      const productType = ALLOWED_PRODUCT_TYPES.includes(body.productType as ProductType)
        ? (body.productType as ProductType)
        : (String(existing.product_type) as ProductType);
      const priceBdt =
        body.priceBdt !== undefined
          ? Math.max(0, Math.round(Number(body.priceBdt)))
          : Number(existing.price_bdt || 0);
      let priceUsd: number | null =
        existing.price_usd !== null && existing.price_usd !== undefined
          ? Number(existing.price_usd)
          : null;
      if (body.priceUsd !== undefined) {
        priceUsd = body.priceUsd === null || body.priceUsd === '' ? null : Math.max(0, Number(body.priceUsd));
      }
      const variants =
        body.variants !== undefined ? parseVariants(body.variants) : parseVariants(existing.variants_json);
      let stockQty: number | null =
        existing.stock_qty !== null && existing.stock_qty !== undefined
          ? Number(existing.stock_qty)
          : null;
      if (productType === 'digital_download') {
        stockQty = null;
      } else if (body.stockQty !== undefined) {
        stockQty =
          body.stockQty === null || body.stockQty === ''
            ? null
            : Math.max(0, Math.round(Number(body.stockQty)));
      }
      const imageUrl =
        body.imageUrl !== undefined ? sanitizeString(body.imageUrl, 400) : String(existing.image_url || '');
      const isActive =
        body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active ?? 1);
      const sortOrder =
        body.sortOrder !== undefined ? Number(body.sortOrder) || 0 : Number(existing.sort_order || 0);

      await db.execute(
        `UPDATE store_products
         SET title = ?, title_bn = ?, description = ?, product_type = ?, price_bdt = ?, price_usd = ?,
             variants_json = ?, stock_qty = ?, image_url = ?, is_active = ?, sort_order = ?
         WHERE id = ?`,
        [
          title,
          titleBn,
          description,
          productType,
          priceBdt,
          priceUsd,
          JSON.stringify(
            variants.length > 0 ? variants : [{ label: 'Standard Edition', priceDeltaBdt: 0 }]
          ),
          stockQty,
          imageUrl,
          isActive,
          sortOrder,
          id,
        ]
      );

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM store_products WHERE id = ? LIMIT 1',
        [id]
      );
      res.json({ product: updated ? formatProductRow(updated) : { id } });
    } catch (err) {
      console.error('PUT /api/admin/store/products/:id error:', err);
      res.status(500).json({ error: 'Failed to update product.' });
    }
  });

  app.delete('/api/admin/store/products/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid product ID.' });
        return;
      }
      await db.execute('DELETE FROM store_products WHERE id = ?', [id]);
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/store/products/:id error:', err);
      res.status(500).json({ error: 'Failed to delete product.' });
    }
  });

  // Admin Coupons CRUD
  app.get('/api/admin/store/coupons', requireAuth, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>('SELECT * FROM coupons ORDER BY id DESC');
      res.json({ coupons: rows.map(formatCouponRow) });
    } catch (err) {
      console.error('GET /api/admin/store/coupons error:', err);
      res.status(500).json({ error: 'Failed to load coupons.' });
    }
  });

  app.post('/api/admin/store/coupons', requireAuth, async (req, res) => {
    try {
      const body = req.body ?? {};
      const code = sanitizeString(body.code, 60)
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '');
      const description = sanitizeString(body.description, 260);
      const discountType = body.discountType === 'fixed_bdt' ? 'fixed_bdt' : 'percent';
      const discountValue = Math.max(0, Number(body.discountValue ?? 0));
      const minOrderBdt = Math.max(0, Math.round(Number(body.minOrderBdt ?? 0)));
      const maxUses =
        body.maxUses !== null && body.maxUses !== undefined && body.maxUses !== ''
          ? Math.max(1, Math.round(Number(body.maxUses)))
          : null;
      const startsAt = normalizeDateTime(body.startsAt);
      const expiresAt = normalizeDateTime(body.expiresAt);
      const isActive = body.isActive === false ? 0 : 1;

      if (!code || code.length < 3) {
        res.status(400).json({ error: 'Coupon code must be at least 3 letters/numbers.' });
        return;
      }
      if (discountValue <= 0 || (discountType === 'percent' && discountValue > 100)) {
        res.status(400).json({ error: 'Please enter a valid discount value.' });
        return;
      }

      const dup = await db.queryOne<{ id: number }>(
        'SELECT id FROM coupons WHERE UPPER(code) = ? LIMIT 1',
        [code]
      );
      if (dup) {
        res.status(409).json({ error: `Coupon code "${code}" already exists.` });
        return;
      }

      const ins = await db.execute(
        `INSERT INTO coupons (code, description, discount_type, discount_value, min_order_bdt, max_uses, used_count, starts_at, expires_at, is_active)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        [code, description, discountType, discountValue, minOrderBdt, maxUses, startsAt, expiresAt, isActive]
      );
      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM coupons WHERE id = ? LIMIT 1',
        [Number(ins.insertId)]
      );
      res.status(201).json({ coupon: created ? formatCouponRow(created) : { id: Number(ins.insertId) } });
    } catch (err) {
      console.error('POST /api/admin/store/coupons error:', err);
      res.status(500).json({ error: 'Failed to create coupon.' });
    }
  });

  app.put('/api/admin/store/coupons/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid coupon ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM coupons WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Coupon not found.' });
        return;
      }

      const body = req.body ?? {};
      const description =
        body.description !== undefined
          ? sanitizeString(body.description, 260)
          : String(existing.description || '');
      const discountType =
        body.discountType === 'fixed_bdt' || body.discountType === 'percent'
          ? body.discountType
          : existing.discount_type === 'fixed_bdt'
          ? 'fixed_bdt'
          : 'percent';
      const discountValue =
        body.discountValue !== undefined
          ? Math.max(0, Number(body.discountValue))
          : Number(existing.discount_value || 0);
      const minOrderBdt =
        body.minOrderBdt !== undefined
          ? Math.max(0, Math.round(Number(body.minOrderBdt)))
          : Number(existing.min_order_bdt || 0);
      const maxUses =
        body.maxUses !== undefined
          ? body.maxUses === null || body.maxUses === ''
            ? null
            : Math.max(1, Math.round(Number(body.maxUses)))
          : existing.max_uses !== null && existing.max_uses !== undefined
          ? Number(existing.max_uses)
          : null;
      const startsAt =
        body.startsAt !== undefined
          ? normalizeDateTime(body.startsAt)
          : existing.starts_at
          ? String(existing.starts_at)
          : null;
      const expiresAt =
        body.expiresAt !== undefined
          ? normalizeDateTime(body.expiresAt)
          : existing.expires_at
          ? String(existing.expires_at)
          : null;
      const isActive =
        body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active ?? 1);

      await db.execute(
        `UPDATE coupons
         SET description = ?, discount_type = ?, discount_value = ?, min_order_bdt = ?,
             max_uses = ?, starts_at = ?, expires_at = ?, is_active = ?
         WHERE id = ?`,
        [description, discountType, discountValue, minOrderBdt, maxUses, startsAt, expiresAt, isActive, id]
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM coupons WHERE id = ? LIMIT 1',
        [id]
      );
      res.json({ coupon: updated ? formatCouponRow(updated) : { id } });
    } catch (err) {
      console.error('PUT /api/admin/store/coupons/:id error:', err);
      res.status(500).json({ error: 'Failed to update coupon.' });
    }
  });

  app.delete('/api/admin/store/coupons/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid coupon ID.' });
        return;
      }
      await db.execute('DELETE FROM coupons WHERE id = ?', [id]);
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/store/coupons/:id error:', err);
      res.status(500).json({ error: 'Failed to delete coupon.' });
    }
  });

  // Admin Orders List & Status Updates
  app.get('/api/admin/store/orders', requireAuth, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM orders ORDER BY id DESC'
      );
      const orders = await Promise.all(
        rows.map((r) => buildSafeOrderResponse(db, r, { includeAccessToken: true }))
      );
      res.json({ orders });
    } catch (err) {
      console.error('GET /api/admin/store/orders error:', err);
      res.status(500).json({ error: 'Failed to load store orders.' });
    }
  });

  app.put('/api/admin/store/orders/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid order ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM orders WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }

      const body = req.body ?? {};
      const nextOrderStatus = ALLOWED_ORDER_STATUSES.includes(body.orderStatus)
        ? String(body.orderStatus)
        : String(existing.order_status);
      const nextPaymentStatus = ALLOWED_PAYMENT_STATUSES.includes(body.paymentStatus)
        ? String(body.paymentStatus)
        : String(existing.payment_status);
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

      await db.execute(
        'UPDATE orders SET order_status = ?, payment_status = ?, updated_at = ? WHERE id = ?',
        [nextOrderStatus, nextPaymentStatus, nowStr, id]
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM orders WHERE id = ? LIMIT 1',
        [id]
      );
      res.json({
        order: updated
          ? await buildSafeOrderResponse(db, updated, { includeAccessToken: true })
          : { id },
      });
    } catch (err) {
      console.error('PUT /api/admin/store/orders/:id error:', err);
      res.status(500).json({ error: 'Failed to update order.' });
    }
  });

  // Admin Payment Gateway Settings (NEVER exposes raw secrets!)
  app.get('/api/admin/store/payment-settings', requireAuth, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM payment_gateway_settings ORDER BY id ASC'
      );
      const gateways = rows
        .filter((r) => ALLOWED_GATEWAYS.includes(String(r.gateway_key) as GatewayKey))
        .map((r) => {
          const key = String(r.gateway_key) as GatewayKey;
          const envStatus = getGatewayEnvStatus(key);
          const isSandbox = Boolean(r.is_sandbox);
          return {
            id: Number(r.id),
            gatewayKey: key,
            displayName: String(r.display_name),
            region: envStatus.region,
            isEnabled: Boolean(r.is_enabled),
            isSandbox,
            hasEnvCredentials: envStatus.hasEnvCredentials,
            requiredEnvVars: envStatus.requiredEnvVars,
            effectiveMode: resolveEffectiveMode(key, isSandbox),
          };
        });
      res.json({ gateways });
    } catch (err) {
      console.error('GET /api/admin/store/payment-settings error:', err);
      res.status(500).json({ error: 'Failed to load payment gateway settings.' });
    }
  });

  app.put('/api/admin/store/payment-settings', requireAuth, async (req, res) => {
    try {
      const gatewayKey = sanitizeString(req.body?.gatewayKey, 40) as GatewayKey;
      if (!ALLOWED_GATEWAYS.includes(gatewayKey)) {
        res.status(400).json({ error: 'Invalid payment gateway.' });
        return;
      }

      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM payment_gateway_settings WHERE gateway_key = ? LIMIT 1',
        [gatewayKey]
      );
      if (!existing) {
        res.status(404).json({ error: 'Gateway configuration not found.' });
        return;
      }

      const isEnabled =
        req.body?.isEnabled !== undefined ? (req.body.isEnabled ? 1 : 0) : Number(existing.is_enabled);
      const isSandbox =
        req.body?.isSandbox !== undefined ? (req.body.isSandbox ? 1 : 0) : Number(existing.is_sandbox);
      const displayName =
        req.body?.displayName !== undefined
          ? sanitizeString(req.body.displayName, 100) || String(existing.display_name)
          : String(existing.display_name);
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

      await db.execute(
        `UPDATE payment_gateway_settings SET display_name = ?, is_enabled = ?, is_sandbox = ?, updated_at = ? WHERE gateway_key = ?`,
        [displayName, isEnabled, isSandbox, nowStr, gatewayKey]
      );

      const envStatus = getGatewayEnvStatus(gatewayKey);
      res.json({
        ok: true,
        gateway: {
          gatewayKey,
          displayName,
          region: envStatus.region,
          isEnabled: Boolean(isEnabled),
          isSandbox: Boolean(isSandbox),
          hasEnvCredentials: envStatus.hasEnvCredentials,
          requiredEnvVars: envStatus.requiredEnvVars,
          effectiveMode: resolveEffectiveMode(gatewayKey, Boolean(isSandbox)),
        },
      });
    } catch (err) {
      console.error('PUT /api/admin/store/payment-settings error:', err);
      res.status(500).json({ error: 'Failed to update gateway settings.' });
    }
  });
}
