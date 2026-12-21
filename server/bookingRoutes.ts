import type { Express, NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { requireAuth, requireRole } from './auth.ts';
import type { DbClient } from './db.ts';
import {
  isAllowedImageFilename,
  isAllowedImageMime,
  MediaBlobPersistenceError,
  processPackageCoverImage,
  safeDeleteUploadUrl,
} from './mediaProcessor.ts';
import { createStudioNotification } from './notifications.ts';
import { validateAndNormalizeBdPhone } from './phoneValidation.ts';
import { bookingRateLimiter, uploadRateLimiter } from './security.ts';
import {
  BILINGUAL_CONTRACT_TERMS,
  buildContractText,
  dispatchInvoiceEmail,
  generateInvoicePdfBuffer,
  type InvoiceAddonLine,
  type InvoiceRenderPayload,
} from './invoiceService.ts';

const PACKAGE_COVER_KEY_MAP = {
  wedding: 'pkg_cover_wedding',
  outdoor: 'pkg_cover_outdoor',
} as const;

type PackageCoverKey = keyof typeof PACKAGE_COVER_KEY_MAP;

const packageCoverUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB max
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

async function getPackageCategoryCovers(
  db: DbClient
): Promise<{ wedding: string; outdoor: string }> {
  const rows = await db.query<{ setting_key: string; setting_value: string }>(
    "SELECT setting_key, setting_value FROM site_settings WHERE setting_key IN ('pkg_cover_wedding', 'pkg_cover_outdoor')"
  );
  const covers = { wedding: '', outdoor: '' };
  for (const r of rows) {
    if (r.setting_key === 'pkg_cover_wedding') covers.wedding = String(r.setting_value || '');
    if (r.setting_key === 'pkg_cover_outdoor') covers.outdoor = String(r.setting_value || '');
  }
  return covers;
}

async function upsertSiteSetting(db: DbClient, key: string, value: string): Promise<void> {
  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const existing = await db.queryOne<{ id: number }>(
    'SELECT id FROM site_settings WHERE setting_key = ? LIMIT 1',
    [key]
  );
  if (existing) {
    await db.execute(
      'UPDATE site_settings SET setting_value = ?, updated_at = ? WHERE setting_key = ?',
      [value, nowStr, key]
    );
  } else {
    await db.execute(
      'INSERT INTO site_settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)',
      [key, value, nowStr]
    );
  }
}

const ALLOWED_BOOKING_STATUSES = ['Pending', 'Confirmed', 'Completed', 'Cancelled'] as const;
type BookingStatus = (typeof ALLOWED_BOOKING_STATUSES)[number];

const ALLOWED_CAREER_STATUSES = ['New', 'Shortlisted', 'Interviewed', 'Hired', 'Rejected'] as const;
type CareerStatus = (typeof ALLOWED_CAREER_STATUSES)[number];

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isIsoDate(str: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(str);
}

function slugify(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || `pkg-${Date.now().toString().slice(-6)}`;
}

function formatBdtDisplay(priceNumeric: number): string {
  const safe = Math.max(0, Math.round(Number(priceNumeric) || 0));
  return `${safe.toLocaleString('en-IN')} BDT`;
}

function safeParseJsonArray(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function safeParseAddons(raw: unknown): InvoiceAddonLine[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        id: Number(item?.id || 0),
        name: String(item?.name || ''),
        nameBn: String(item?.nameBn || item?.name_bn || ''),
        priceBdt: Math.max(0, Math.round(Number(item?.priceBdt ?? item?.price_bdt ?? 0))),
      }))
      .filter((a) => a.name);
  } catch {
    return [];
  }
}

function normalizeBookingStatus(raw: unknown): BookingStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'confirmed') return 'Confirmed';
  if (s === 'completed') return 'Completed';
  if (s === 'cancelled' || s === 'canceled' || s === 'archived') return 'Cancelled';
  return 'Pending';
}

function normalizeCareerStatus(raw: unknown): CareerStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'shortlisted') return 'Shortlisted';
  if (s === 'interviewed') return 'Interviewed';
  if (s === 'hired') return 'Hired';
  if (s === 'rejected') return 'Rejected';
  return 'New';
}

function computePaymentStatus(totalBdt: number, advanceBdt: number): 'unpaid' | 'partial' | 'paid' {
  if (totalBdt > 0 && advanceBdt >= totalBdt) return 'paid';
  if (advanceBdt > 0) return 'partial';
  return 'unpaid';
}

function formatPackageRow(row: Record<string, unknown>) {
  const highlights = safeParseJsonArray(row.highlights_json);
  const deliverables = safeParseJsonArray(row.deliverables_json);
  const priceNumeric = Number(row.price_numeric || 0);
  return {
    id: Number(row.id),
    slug: String(row.slug || ''),
    category: String(row.category || 'wedding'),
    subCategory: String(row.sub_category || 'Premium'),
    title: String(row.title || ''),
    titleBn: String(row.title_bn || ''),
    subtitle: String(row.subtitle || ''),
    tier: String(row.tier || 'Custom'),
    priceDisplay: String(row.price_display || formatBdtDisplay(priceNumeric)),
    priceNumeric,
    priceBdt: priceNumeric,
    currency: String(row.currency || 'BDT'),
    teamSummary: String(row.team_summary || ''),
    duration: String(row.duration || row.coverage_hours || ''),
    coverageHours: String(row.coverage_hours || row.duration || ''),
    highlights,
    deliverables,
    features: highlights.length > 0 ? highlights : deliverables,
    isFeatured: Boolean(row.is_featured),
    isPopular: Boolean(row.is_featured),
    isActive: row.is_active === undefined ? true : Boolean(row.is_active),
    coverImageUrl: String(row.cover_image_url || ''),
    sortOrder: Number(row.sort_order || 0),
  };
}

function formatAddonRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    name: String(row.name || ''),
    nameBn: String(row.name_bn || ''),
    description: String(row.description || ''),
    priceBdt: Number(row.price_bdt || 0),
    isActive: Boolean(row.is_active),
    sortOrder: Number(row.sort_order || 0),
  };
}

function slugifyTab(input: string, fallbackPrefix = 'tab'): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 100);
  return cleaned || `${fallbackPrefix}-${Date.now().toString(36).slice(-6)}`;
}

function formatPackageTabRow(row: Record<string, unknown>, packageCount?: number) {
  return {
    id: Number(row.id),
    category: row.category === 'outdoor' ? ('outdoor' as const) : ('wedding' as const),
    name: String(row.name || ''),
    slug: String(row.slug || ''),
    sortOrder: Number(row.sort_order || 0),
    isActive: row.is_active === undefined ? true : Boolean(row.is_active),
    ...(packageCount !== undefined ? { packageCount } : {}),
    createdAt: row.created_at ? String(row.created_at) : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  };
}

async function getNextBookingCode(db: DbClient): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `PK-${year}-`;
  const rows = await db.query<{ booking_code: string }>(
    'SELECT booking_code FROM bookings WHERE booking_code LIKE ? ORDER BY id DESC LIMIT 50',
    [`${prefix}%`]
  );
  let maxSeq = 0;
  for (const r of rows) {
    const tail = Number(String(r.booking_code || '').slice(prefix.length));
    if (Number.isFinite(tail) && tail > maxSeq) maxSeq = tail;
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

async function getNextInvoiceNumber(db: DbClient): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const rows = await db.query<{ invoice_number: string }>(
    'SELECT invoice_number FROM invoices WHERE invoice_number LIKE ? ORDER BY id DESC LIMIT 50',
    [`${prefix}%`]
  );
  let maxSeq = 0;
  for (const r of rows) {
    const tail = Number(String(r.invoice_number || '').slice(prefix.length));
    if (Number.isFinite(tail) && tail > maxSeq) maxSeq = tail;
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

async function buildInvoicePayloadForBooking(
  db: DbClient,
  bookingRow: Record<string, unknown>,
  invoiceNumber: string,
  issuedAt: string,
  discountBdt = 0
): Promise<InvoiceRenderPayload> {
  const addons = safeParseAddons(bookingRow.addons_json);
  const addonsTotal = addons.reduce((acc, a) => acc + a.priceBdt, 0);
  const totalAmount = Math.max(0, Math.round(Number(bookingRow.total_amount_bdt || 0)));
  const advanceAmount = Math.max(0, Math.round(Number(bookingRow.advance_amount_bdt || 0)));

  let pkgTitle = String(bookingRow.package_interest || 'Custom Photography Package');
  let pkgPrice = Math.max(0, totalAmount - addonsTotal);

  if (bookingRow.package_id) {
    const pkg = await db.queryOne<Record<string, unknown>>(
      'SELECT title, price_numeric FROM packages WHERE id = ? LIMIT 1',
      [Number(bookingRow.package_id)]
    );
    if (pkg) {
      pkgTitle = String(pkg.title || pkgTitle);
      if (totalAmount === 0) {
        pkgPrice = Number(pkg.price_numeric || 0);
      }
    }
  }

  const subtotal = Math.max(totalAmount + discountBdt, pkgPrice + addonsTotal);
  const netTotal = Math.max(0, subtotal - discountBdt);
  const due = Math.max(0, netTotal - advanceAmount);

  return {
    invoiceNumber,
    bookingCode:
      String(bookingRow.booking_code || '') ||
      `PK-${new Date().getFullYear()}-${String(Number(bookingRow.id)).padStart(4, '0')}`,
    issuedAt,
    clientName: String(bookingRow.client_name || ''),
    phone: String(bookingRow.phone || ''),
    email: String(bookingRow.email || ''),
    venue: String(bookingRow.venue || 'To be confirmed'),
    eventDate: String(bookingRow.event_date || 'TBD'),
    shootTypes: safeParseJsonArray(bookingRow.shoot_types_json),
    packageTitle: pkgTitle,
    packagePriceBdt: pkgPrice,
    addons,
    subtotalBdt: subtotal,
    discountBdt,
    totalBdt: netTotal,
    advanceBdt: advanceAmount,
    dueBdt: due,
    paymentStatus: computePaymentStatus(netTotal, advanceAmount),
    termsVersion: String(bookingRow.contract_terms_version || 'v1.0'),
  };
}

async function ensureOrRefreshInvoice(
  db: DbClient,
  bookingRow: Record<string, unknown>,
  options: { sendEmail: boolean; discountBdt?: number }
) {
  const bookingId = Number(bookingRow.id);
  const existingInv = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM invoices WHERE booking_id = ? ORDER BY id DESC LIMIT 1',
    [bookingId]
  );

  const invoiceNumber = existingInv
    ? String(existingInv.invoice_number)
    : await getNextInvoiceNumber(db);
  const issuedAt = existingInv
    ? String(existingInv.issued_at)
    : new Date().toISOString().slice(0, 19).replace('T', ' ');
  const discountBdt =
    options.discountBdt !== undefined
      ? Math.max(0, Math.round(options.discountBdt))
      : Number(existingInv?.discount_bdt || 0);

  const payload = await buildInvoicePayloadForBooking(
    db,
    bookingRow,
    invoiceNumber,
    issuedAt,
    discountBdt
  );
  const contractText = buildContractText(payload);
  const pdfBuffer = await generateInvoicePdfBuffer(payload);

  let emailStatus: 'sent' | 'logged_preview' | 'failed' = existingInv
    ? (String(existingInv.email_status || 'logged_preview') as 'sent' | 'logged_preview' | 'failed')
    : 'logged_preview';
  let previewNote = 'Invoice saved and ready for download.';

  if (options.sendEmail) {
    const mailResult = await dispatchInvoiceEmail({
      to: payload.email,
      clientName: payload.clientName,
      bookingCode: payload.bookingCode,
      invoiceNumber: payload.invoiceNumber,
      eventDate: payload.eventDate,
      totalBdt: payload.totalBdt,
      dueBdt: payload.dueBdt,
      pdfBuffer,
    });
    emailStatus = mailResult.status;
    previewNote = mailResult.previewNote;
  }

  if (existingInv) {
    await db.execute(
      `UPDATE invoices
       SET subtotal_bdt = ?, discount_bdt = ?, total_bdt = ?, advance_bdt = ?, due_bdt = ?, contract_text = ?, email_status = ?
       WHERE id = ?`,
      [
        payload.subtotalBdt,
        payload.discountBdt,
        payload.totalBdt,
        payload.advanceBdt,
        payload.dueBdt,
        contractText,
        emailStatus,
        Number(existingInv.id),
      ]
    );
  } else {
    await db.execute(
      `INSERT INTO invoices
        (booking_id, invoice_number, issued_at, subtotal_bdt, discount_bdt, total_bdt, advance_bdt, due_bdt, contract_text, email_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        bookingId,
        invoiceNumber,
        issuedAt,
        payload.subtotalBdt,
        payload.discountBdt,
        payload.totalBdt,
        payload.advanceBdt,
        payload.dueBdt,
        contractText,
        emailStatus,
      ]
    );
  }

  const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await db.execute(
    `UPDATE bookings SET invoice_number = ?, invoice_emailed_at = ?, updated_at = ? WHERE id = ?`,
    [
      invoiceNumber,
      options.sendEmail ? nowStr : bookingRow.invoice_emailed_at ? String(bookingRow.invoice_emailed_at) : null,
      nowStr,
      bookingId,
    ]
  );

  return {
    invoiceNumber,
    issuedAt,
    subtotalBdt: payload.subtotalBdt,
    discountBdt: payload.discountBdt,
    totalBdt: payload.totalBdt,
    advanceBdt: payload.advanceBdt,
    dueBdt: payload.dueBdt,
    emailStatus,
    previewNote,
    pdfBuffer,
    payload,
  };
}

async function isDateBlockedInDb(
  db: DbClient,
  eventDate: string,
  excludeBookingId?: number
): Promise<boolean> {
  if (!isIsoDate(eventDate)) return false;
  const blocked = await db.queryOne<{ id: number; booking_id: number | null }>(
    'SELECT id, booking_id FROM blocked_dates WHERE event_date = ? LIMIT 1',
    [eventDate]
  );
  if (blocked) {
    if (excludeBookingId && Number(blocked.booking_id) === excludeBookingId) {
      return false;
    }
    return true;
  }

  const confirmedRows = await db.query<{ id: number; status: string }>(
    'SELECT id, status FROM bookings WHERE event_date = ?',
    [eventDate]
  );
  for (const r of confirmedRows) {
    if (excludeBookingId && Number(r.id) === excludeBookingId) continue;
    if (normalizeBookingStatus(r.status) === 'Confirmed') return true;
  }
  return false;
}

export function registerBookingRoutes(app: Express, db: DbClient): void {
  /* =========================================================
     PUBLIC ENDPOINTS
     ========================================================= */

  // Public Packages API (returns active packages + custom category cover URLs)
  app.get('/api/packages', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const category = sanitizeString(req.query.category, 40);
      const [rows, categoryCovers] = await Promise.all([
        category
          ? db.query<Record<string, unknown>>(
              'SELECT * FROM packages WHERE category = ? AND is_active = 1 ORDER BY sort_order ASC, id ASC',
              [category]
            )
          : db.query<Record<string, unknown>>(
              'SELECT * FROM packages WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
            ),
        getPackageCategoryCovers(db),
      ]);

      res.json({ packages: rows.map(formatPackageRow), categoryCovers });
    } catch (err) {
      console.error('GET /api/packages error:', err);
      res.status(500).json({ error: 'Failed to load packages.' });
    }
  });

  // Public Package Subcategory Tabs API (optional ?category=wedding|outdoor)
  app.get('/api/package-tabs', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rawCategory = sanitizeString(req.query.category, 30).toLowerCase();
      const validCategory =
        rawCategory === 'wedding' || rawCategory === 'outdoor' ? rawCategory : '';
      const rows = validCategory
        ? await db.query<Record<string, unknown>>(
            'SELECT * FROM package_tabs WHERE category = ? AND is_active = 1 ORDER BY sort_order ASC, id ASC',
            [validCategory]
          )
        : await db.query<Record<string, unknown>>(
            'SELECT * FROM package_tabs WHERE is_active = 1 ORDER BY category ASC, sort_order ASC, id ASC'
          );
      res.json({ tabs: rows.map((r) => formatPackageTabRow(r)) });
    } catch (err) {
      console.error('GET /api/package-tabs error:', err);
      res.status(500).json({ error: 'Failed to load package tabs.' });
    }
  });

  // Public Package Add-Ons API
  app.get('/api/package-addons', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM package_addons WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
      );
      res.json({ addons: rows.map(formatAddonRow) });
    } catch (err) {
      console.error('GET /api/package-addons error:', err);
      res.status(500).json({ error: 'Failed to load package add-ons.' });
    }
  });

  // Public Availability API — returns ONLY unavailable YYYY-MM-DD date strings (zero private client PII)
  app.get('/api/availability', async (req, res) => {
    try {
      const monthParam = sanitizeString(req.query.month, 10);
      const validMonth = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : null;

      const blockedRows = validMonth
        ? await db.query<{ event_date: string }>(
            'SELECT event_date FROM blocked_dates WHERE event_date LIKE ?',
            [`${validMonth}-%`]
          )
        : await db.query<{ event_date: string }>('SELECT event_date FROM blocked_dates');

      const bookingRows = validMonth
        ? await db.query<{ event_date: string; status: string }>(
            'SELECT event_date, status FROM bookings WHERE event_date LIKE ?',
            [`${validMonth}-%`]
          )
        : await db.query<{ event_date: string; status: string }>(
            'SELECT event_date, status FROM bookings'
          );

      const dateSet = new Set<string>();
      for (const r of blockedRows) {
        if (isIsoDate(String(r.event_date))) dateSet.add(String(r.event_date));
      }
      for (const r of bookingRows) {
        if (normalizeBookingStatus(r.status) === 'Confirmed' && isIsoDate(String(r.event_date))) {
          dateSet.add(String(r.event_date));
        }
      }

      res.json({
        month: validMonth,
        unavailableDates: Array.from(dateSet).sort(),
      });
    } catch (err) {
      console.error('GET /api/availability error:', err);
      res.status(500).json({ error: 'Failed to load studio availability.' });
    }
  });

  // Public Booking & Inquiry Submission with Server-Side Price Calculation + Conflict Check
  app.post('/api/bookings', bookingRateLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      const inquiryMode = body.inquiryMode === 'inquire' ? 'inquire' : 'book';
      const rawTypes = Array.isArray(body.shootTypes) ? body.shootTypes : [];
      const shootTypes = rawTypes
        .map((item: unknown) => sanitizeString(item, 80))
        .filter(Boolean)
        .slice(0, 10);

      const eventDate = sanitizeString(body.eventDate, 60);
      const packageIdRaw = Number(body.packageId ?? body.package_id);
      const packageId = Number.isInteger(packageIdRaw) && packageIdRaw > 0 ? packageIdRaw : null;
      const rawAddonIds: number[] = Array.isArray(body.addonIds)
        ? body.addonIds
            .map((v: unknown) => Number(v))
            .filter((n: number) => Number.isInteger(n) && n > 0)
        : [];
      const uniqueAddonIds = Array.from(new Set(rawAddonIds)).slice(0, 20);

      let packageInterest = sanitizeString(body.packageInterest, 180) || 'Custom / To be discussed';
      const budgetRange = sanitizeString(body.budgetRange, 100) || 'Flexible';
      const budgetBdtRaw = Number(body.budgetBdt ?? body.budget_bdt);
      const budgetBdt = Number.isFinite(budgetBdtRaw) && budgetBdtRaw > 0 ? Math.round(budgetBdtRaw) : null;
      const clientName = sanitizeString(body.clientName, 160);
      const rawPhone = sanitizeString(body.phone, 40);
      const email = sanitizeString(body.email, 190);
      const venue = sanitizeString(body.venue, 240);
      const notes = sanitizeString(body.notes, 2000);

      if (!clientName || clientName.length < 2) {
        res.status(400).json({ error: 'Please provide your full name.', field: 'clientName' });
        return;
      }
      const phoneCheck = validateAndNormalizeBdPhone(rawPhone);
      if (!phoneCheck.valid) {
        res.status(400).json({ error: phoneCheck.error, field: 'phone' });
        return;
      }
      const phone = phoneCheck.normalized;
      if (email && !isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.', field: 'email' });
        return;
      }
      if (shootTypes.length === 0) {
        res.status(400).json({ error: 'Please select at least one shoot type.' });
        return;
      }

      // Check date availability for 'book' requests (inquiries remain allowed for alternate date notes)
      if (inquiryMode === 'book' && isIsoDate(eventDate)) {
        const blocked = await isDateBlockedInDb(db, eventDate);
        if (blocked) {
          res.status(409).json({
            error:
              'This date is already reserved with PK Photography. Please pick another available date or switch to "I want to inquire" for alternate arrangements.',
          });
          return;
        }
      }

      // Strict Server-Side Price Calculation from real DB tables (never trust client-sent totals)
      let computedPackagePrice = 0;
      let resolvedPackageId: number | null = null;
      if (packageId) {
        const pkg = await db.queryOne<Record<string, unknown>>(
          'SELECT id, title, price_numeric, price_display FROM packages WHERE id = ? AND is_active = 1 LIMIT 1',
          [packageId]
        );
        if (pkg) {
          resolvedPackageId = Number(pkg.id);
          computedPackagePrice = Math.max(0, Math.round(Number(pkg.price_numeric || 0)));
          packageInterest = `${String(pkg.title)} (${String(pkg.price_display)})`;
        }
      }

      const selectedAddons: InvoiceAddonLine[] = [];
      for (const aId of uniqueAddonIds) {
        const addon = await db.queryOne<Record<string, unknown>>(
          'SELECT id, name, name_bn, price_bdt FROM package_addons WHERE id = ? AND is_active = 1 LIMIT 1',
          [aId]
        );
        if (addon) {
          selectedAddons.push({
            id: Number(addon.id),
            name: String(addon.name),
            nameBn: String(addon.name_bn || ''),
            priceBdt: Math.max(0, Math.round(Number(addon.price_bdt || 0))),
          });
        }
      }

      const addonsSum = selectedAddons.reduce((sum, item) => sum + item.priceBdt, 0);
      const totalAmountBdt = computedPackagePrice + addonsSum;
      const bookingCode = await getNextBookingCode(db);
      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

      const result = await db.execute(
        `INSERT INTO bookings
          (booking_code, inquiry_mode, shoot_types_json, event_date, package_id, package_interest, addons_json, budget_range, budget_bdt, total_amount_bdt, advance_amount_bdt, payment_status, client_name, phone, email, venue, notes, admin_notes, contract_terms_version, status, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'unpaid', ?, ?, ?, ?, ?, '', 'v1.0', 'Pending', ?)`,
        [
          bookingCode,
          inquiryMode,
          JSON.stringify(shootTypes),
          eventDate || 'TBD',
          resolvedPackageId,
          packageInterest,
          JSON.stringify(selectedAddons),
          budgetRange,
          budgetBdt,
          totalAmountBdt,
          clientName,
          phone,
          email,
          venue || 'To be confirmed',
          notes,
          nowStr,
        ]
      );

      await createStudioNotification(db, {
        eventType: 'new_booking',
        title: `New Booking Request ${bookingCode} — ${clientName}`,
        message: `${clientName} (${phone}) requested ${packageInterest || shootTypes.join(', ')} for ${eventDate || 'TBD'} at ${venue || 'TBD'}. Est. total: ${totalAmountBdt.toLocaleString('en-IN')} BDT.`,
      });

      res.status(201).json({
        id: Number(result.insertId),
        bookingCode,
        totalAmountBdt,
        selectedAddons,
        message: 'Your booking request has been received by PK Photography.',
      });
    } catch (err) {
      console.error('POST /api/bookings error:', err);
      res.status(500).json({ error: 'Unable to submit booking request right now.' });
    }
  });

  /* =========================================================
     ADMIN PACKAGES & ADD-ONS CRUD (JWT requireAuth)
     ========================================================= */

  app.get('/api/admin/packages', requireAuth, async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const [rows, categoryCovers] = await Promise.all([
        db.query<Record<string, unknown>>(
          'SELECT * FROM packages ORDER BY sort_order ASC, id ASC'
        ),
        getPackageCategoryCovers(db),
      ]);
      res.json({ packages: rows.map(formatPackageRow), categoryCovers });
    } catch (err) {
      console.error('GET /api/admin/packages error:', err);
      res.status(500).json({ error: 'Failed to load packages.' });
    }
  });

  // Admin Package Category Cover Upload (wedding | outdoor)
  app.post(
    '/api/admin/packages/category-cover/:key',
    uploadRateLimiter,
    requireAuth,
    requireRole('super_admin', 'editor'),
    (req: Request, res: Response, next: NextFunction) => {
      packageCoverUpload.single('file')(req, res, (err: unknown) => {
        if (err) {
          const message = err instanceof Error ? err.message : 'Invalid file upload.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      try {
        const rawKey = String(req.params.key || '').trim().toLowerCase();
        if (rawKey !== 'wedding' && rawKey !== 'outdoor') {
          res.status(400).json({ error: 'Invalid category cover key. Use "wedding" or "outdoor".' });
          return;
        }
        const coverKey = rawKey as PackageCoverKey;
        const settingKey = PACKAGE_COVER_KEY_MAP[coverKey];

        const file = req.file;
        if (!file || !file.buffer || file.buffer.length === 0) {
          res.status(400).json({ error: 'Please select an image file to upload.' });
          return;
        }

        const previous = await db.queryOne<{ setting_value: string }>(
          'SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1',
          [settingKey]
        );

        const newUrl = await processPackageCoverImage(
          file.buffer,
          file.mimetype,
          coverKey,
          file.originalname
        );
        await upsertSiteSetting(db, settingKey, newUrl);

        if (previous?.setting_value && previous.setting_value !== newUrl) {
          safeDeleteUploadUrl(previous.setting_value);
        }

        const categoryCovers = await getPackageCategoryCovers(db);
        res.json({
          ok: true,
          key: coverKey,
          settingKey,
          url: newUrl,
          categoryCovers,
        });
      } catch (err) {
        console.error('POST /api/admin/packages/category-cover/:key error:', err);
        if (err instanceof MediaBlobPersistenceError) {
          res.status(500).json({
            error: err.message,
            filePath: `/uploads/${err.fileKey}`,
          });
          return;
        }
        const message =
          err instanceof Error &&
          (err.message.includes('Unsupported') || err.message.includes('Could not decode'))
            ? err.message
            : 'Failed to upload category cover photo.';
        res.status(err instanceof Error && message !== 'Failed to upload category cover photo.' ? 400 : 500).json({
          error: message,
        });
      }
    }
  );

  // Admin Individual Package Cover Image Upload (persisted to disk + media_blobs)
  app.post(
    '/api/admin/packages/upload-cover',
    uploadRateLimiter,
    requireAuth,
    requireRole('super_admin', 'editor'),
    (req: Request, res: Response, next: NextFunction) => {
      packageCoverUpload.single('file')(req, res, (err: unknown) => {
        if (err) {
          const message = err instanceof Error ? err.message : 'Invalid file upload.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    },
    async (req: Request, res: Response) => {
      try {
        const file = req.file;
        if (!file || !file.buffer || file.buffer.length === 0) {
          res.status(400).json({ error: 'Please select an image file to upload.' });
          return;
        }
        const url = await processPackageCoverImage(
          file.buffer,
          file.mimetype,
          'item',
          file.originalname
        );
        res.status(201).json({ ok: true, url });
      } catch (err) {
        console.error('POST /api/admin/packages/upload-cover error:', err);
        if (err instanceof MediaBlobPersistenceError) {
          res.status(500).json({
            error: err.message,
            filePath: `/uploads/${err.fileKey}`,
          });
          return;
        }
        const message =
          err instanceof Error &&
          (err.message.includes('Unsupported') || err.message.includes('Could not decode'))
            ? err.message
            : 'Failed to upload package cover photo.';
        res.status(err instanceof Error && message !== 'Failed to upload package cover photo.' ? 400 : 500).json({
          error: message,
        });
      }
    }
  );

  // Admin Package Category Cover Reset / Remove (wedding | outdoor)
  app.delete(
    '/api/admin/packages/category-cover/:key',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req: Request, res: Response) => {
      try {
        const rawKey = String(req.params.key || '').trim().toLowerCase();
        if (rawKey !== 'wedding' && rawKey !== 'outdoor') {
          res.status(400).json({ error: 'Invalid category cover key. Use "wedding" or "outdoor".' });
          return;
        }
        const coverKey = rawKey as PackageCoverKey;
        const settingKey = PACKAGE_COVER_KEY_MAP[coverKey];

        const previous = await db.queryOne<{ setting_value: string }>(
          'SELECT setting_value FROM site_settings WHERE setting_key = ? LIMIT 1',
          [settingKey]
        );

        await upsertSiteSetting(db, settingKey, '');
        if (previous?.setting_value) {
          safeDeleteUploadUrl(previous.setting_value);
        }

        const categoryCovers = await getPackageCategoryCovers(db);
        res.json({
          ok: true,
          key: coverKey,
          settingKey,
          url: '',
          categoryCovers,
        });
      } catch (err) {
        console.error('DELETE /api/admin/packages/category-cover/:key error:', err);
        res.status(500).json({ error: 'Failed to reset category cover photo.' });
      }
    }
  );

  app.post('/api/admin/packages', requireAuth, async (req, res) => {
    try {
      const body = req.body ?? {};
      const title = sanitizeString(body.title, 200);
      const titleBn = sanitizeString(body.titleBn ?? body.title_bn, 220);
      const subtitle = sanitizeString(body.subtitle, 220);
      const category = ['wedding', 'outdoor', 'custom'].includes(String(body.category))
        ? String(body.category)
        : 'wedding';
      const subCategory = sanitizeString(body.subCategory ?? body.sub_category, 120) || 'Premium';
      const tier = sanitizeString(body.tier, 40) || 'Custom';
      const priceNumeric = Math.max(0, Math.round(Number(body.priceBdt ?? body.priceNumeric ?? 0)));
      const priceDisplay =
        sanitizeString(body.priceDisplay, 80) || formatBdtDisplay(priceNumeric);
      const teamSummary = sanitizeString(body.teamSummary ?? body.team_summary, 200) || 'Senior Studio Team';
      const coverageHours = sanitizeString(body.coverageHours ?? body.duration, 140) || 'Full Day Coverage';
      const highlights = Array.isArray(body.highlights)
        ? body.highlights.map((x: unknown) => sanitizeString(x, 220)).filter(Boolean)
        : Array.isArray(body.features)
        ? body.features.map((x: unknown) => sanitizeString(x, 220)).filter(Boolean)
        : [];
      const deliverables = Array.isArray(body.deliverables)
        ? body.deliverables.map((x: unknown) => sanitizeString(x, 220)).filter(Boolean)
        : highlights;
      const isFeatured = body.isPopular || body.isFeatured ? 1 : 0;
      const isActive = body.isActive === false ? 0 : 1;
      const sortOrder = Number(body.sortOrder) || 0;
      const rawCoverUrl = sanitizeString(body.coverImageUrl ?? body.cover_image_url, 400);
      const coverImageUrl =
        !rawCoverUrl ||
        rawCoverUrl.startsWith('/uploads/') ||
        rawCoverUrl.startsWith('/src/assets/') ||
        /^https?:\/\//i.test(rawCoverUrl)
          ? rawCoverUrl
          : '';

      if (!title || title.length < 2) {
        res.status(400).json({ error: 'Package title is required.' });
        return;
      }

      let slug = slugify(sanitizeString(body.slug, 120) || `${category}-${subCategory}-${title}`);
      const conflict = await db.queryOne<{ id: number }>(
        'SELECT id FROM packages WHERE slug = ? LIMIT 1',
        [slug]
      );
      if (conflict) slug = `${slug}-${Date.now().toString().slice(-4)}`;

      const ins = await db.execute(
        `INSERT INTO packages
          (slug, category, sub_category, title, title_bn, subtitle, tier, price_display, price_numeric, currency, team_summary, duration, coverage_hours, highlights_json, deliverables_json, is_featured, is_active, cover_image_url, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'BDT', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          slug,
          category,
          subCategory,
          title,
          titleBn,
          subtitle,
          tier,
          priceDisplay,
          priceNumeric,
          teamSummary,
          coverageHours,
          coverageHours,
          JSON.stringify(highlights),
          JSON.stringify(deliverables),
          isFeatured,
          isActive,
          coverImageUrl,
          sortOrder,
        ]
      );

      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM packages WHERE id = ? LIMIT 1',
        [Number(ins.insertId)]
      );
      res.status(201).json({ package: created ? formatPackageRow(created) : { id: Number(ins.insertId) } });
    } catch (err) {
      console.error('POST /api/admin/packages error:', err);
      res.status(500).json({ error: 'Failed to create package.' });
    }
  });

  app.put('/api/admin/packages/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid package ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM packages WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Package not found.' });
        return;
      }

      const body = req.body ?? {};
      const title =
        body.title !== undefined ? sanitizeString(body.title, 200) || String(existing.title) : String(existing.title);
      const titleBn =
        body.titleBn !== undefined || body.title_bn !== undefined
          ? sanitizeString(body.titleBn ?? body.title_bn, 220)
          : String(existing.title_bn || '');
      const subtitle =
        body.subtitle !== undefined ? sanitizeString(body.subtitle, 220) : String(existing.subtitle || '');
      const category = ['wedding', 'outdoor', 'custom'].includes(String(body.category))
        ? String(body.category)
        : String(existing.category);
      const subCategory =
        body.subCategory !== undefined || body.sub_category !== undefined
          ? sanitizeString(body.subCategory ?? body.sub_category, 120) || String(existing.sub_category)
          : String(existing.sub_category);
      const tier =
        body.tier !== undefined ? sanitizeString(body.tier, 40) || String(existing.tier) : String(existing.tier || 'Custom');
      const priceNumeric =
        body.priceBdt !== undefined || body.priceNumeric !== undefined
          ? Math.max(0, Math.round(Number(body.priceBdt ?? body.priceNumeric)))
          : Number(existing.price_numeric || 0);
      const rawPriceDisplay = body.priceDisplay ?? body.price_display;
      const priceDisplay =
        rawPriceDisplay !== undefined && sanitizeString(rawPriceDisplay, 80)
          ? sanitizeString(rawPriceDisplay, 80)
          : body.priceBdt !== undefined || body.priceNumeric !== undefined
          ? formatBdtDisplay(priceNumeric)
          : String(existing.price_display);
      const teamSummary =
        body.teamSummary !== undefined || body.team_summary !== undefined
          ? sanitizeString(body.teamSummary ?? body.team_summary, 200)
          : String(existing.team_summary || '');
      const coverageHours =
        body.coverageHours !== undefined || body.coverage_hours !== undefined || body.duration !== undefined
          ? sanitizeString(body.coverageHours ?? body.coverage_hours ?? body.duration, 140)
          : String(existing.coverage_hours || existing.duration || '');
      const highlights =
        Array.isArray(body.highlights) || Array.isArray(body.features)
          ? (body.highlights || body.features).map((x: unknown) => sanitizeString(x, 220)).filter(Boolean)
          : safeParseJsonArray(existing.highlights_json);
      const deliverables = Array.isArray(body.deliverables)
        ? body.deliverables.map((x: unknown) => sanitizeString(x, 220)).filter(Boolean)
        : safeParseJsonArray(existing.deliverables_json);
      const isFeatured =
        body.isPopular !== undefined || body.isFeatured !== undefined
          ? body.isPopular || body.isFeatured
            ? 1
            : 0
          : Number(existing.is_featured || 0);
      const isActive =
        body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active ?? 1);
      const sortOrder =
        body.sortOrder !== undefined ? Number(body.sortOrder) || 0 : Number(existing.sort_order || 0);

      const previousCover = String(existing.cover_image_url || '');
      let coverImageUrl = previousCover;
      if (body.coverImageUrl !== undefined || body.cover_image_url !== undefined) {
        const candidate = sanitizeString(body.coverImageUrl ?? body.cover_image_url, 400);
        if (
          !candidate ||
          candidate.startsWith('/uploads/') ||
          candidate.startsWith('/src/assets/') ||
          /^https?:\/\//i.test(candidate)
        ) {
          coverImageUrl = candidate;
        }
      }

      await db.execute(
        `UPDATE packages
         SET category = ?, sub_category = ?, title = ?, title_bn = ?, subtitle = ?, tier = ?,
             price_display = ?, price_numeric = ?, team_summary = ?, duration = ?, coverage_hours = ?,
             highlights_json = ?, deliverables_json = ?, is_featured = ?, is_active = ?, cover_image_url = ?, sort_order = ?
         WHERE id = ?`,
        [
          category,
          subCategory,
          title,
          titleBn,
          subtitle,
          tier,
          priceDisplay,
          priceNumeric,
          teamSummary,
          coverageHours,
          coverageHours,
          JSON.stringify(highlights),
          JSON.stringify(deliverables),
          isFeatured,
          isActive,
          coverImageUrl,
          sortOrder,
          id,
        ]
      );

      if (previousCover && previousCover !== coverImageUrl && previousCover.startsWith('/uploads/')) {
        safeDeleteUploadUrl(previousCover);
      }

      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM packages WHERE id = ? LIMIT 1',
        [id]
      );
      res.json({ package: updated ? formatPackageRow(updated) : { id } });
    } catch (err) {
      console.error('PUT /api/admin/packages/:id error:', err);
      res.status(500).json({ error: 'Failed to update package.' });
    }
  });

  app.delete('/api/admin/packages/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid package ID.' });
        return;
      }
      const existing = await db.queryOne<{ cover_image_url: string | null }>(
        'SELECT cover_image_url FROM packages WHERE id = ? LIMIT 1',
        [id]
      );
      await db.execute('DELETE FROM packages WHERE id = ?', [id]);
      if (existing?.cover_image_url && String(existing.cover_image_url).startsWith('/uploads/')) {
        safeDeleteUploadUrl(String(existing.cover_image_url));
      }
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/packages/:id error:', err);
      res.status(500).json({ error: 'Failed to delete package.' });
    }
  });

  /* =========================================================
     ADMIN PACKAGE SUBCATEGORY TABS CRUD & REORDER
     ========================================================= */
  app.get(
    '/api/admin/package-tabs',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (_req, res) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const [tabRows, countRows] = await Promise.all([
          db.query<Record<string, unknown>>(
            'SELECT * FROM package_tabs ORDER BY category ASC, sort_order ASC, id ASC'
          ),
          db.query<{ category: string; sub_category: string; cnt: number }>(
            'SELECT category, sub_category, COUNT(*) as cnt FROM packages GROUP BY category, sub_category'
          ),
        ]);

        const countMap = new Map<string, number>();
        for (const r of countRows) {
          countMap.set(`${String(r.category)}::${String(r.sub_category)}`, Number(r.cnt || 0));
        }

        const tabs = tabRows.map((row) => {
          const key = `${String(row.category)}::${String(row.name)}`;
          return formatPackageTabRow(row, countMap.get(key) || 0);
        });

        res.json({ tabs });
      } catch (err) {
        console.error('GET /api/admin/package-tabs error:', err);
        res.status(500).json({ error: 'Failed to load package tabs.' });
      }
    }
  );

  app.post(
    '/api/admin/package-tabs',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req, res) => {
      try {
        const body = req.body ?? {};
        const category = String(body.category || '').trim().toLowerCase();
        if (category !== 'wedding' && category !== 'outdoor') {
          res.status(400).json({ error: 'Category must be either wedding or outdoor.' });
          return;
        }
        const name = sanitizeString(body.name, 120);
        if (!name || name.length < 1) {
          res.status(400).json({ error: 'Tab name is required.' });
          return;
        }

        const duplicate = await db.queryOne<{ id: number }>(
          'SELECT id FROM package_tabs WHERE category = ? AND LOWER(name) = LOWER(?) LIMIT 1',
          [category, name]
        );
        if (duplicate) {
          res.status(409).json({ error: `A tab named "${name}" already exists in ${category}.` });
          return;
        }

        const rawSlug = sanitizeString(body.slug, 120);
        let slug = slugifyTab(rawSlug || name, category);
        const slugCollision = await db.queryOne<{ id: number }>(
          'SELECT id FROM package_tabs WHERE category = ? AND slug = ? LIMIT 1',
          [category, slug]
        );
        if (slugCollision) {
          slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
        }

        const maxRow = await db.queryOne<{ maxOrder: number }>(
          'SELECT MAX(sort_order) as maxOrder FROM package_tabs WHERE category = ?',
          [category]
        );
        const sortOrder =
          body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
            ? Number(body.sortOrder)
            : Number(maxRow?.maxOrder || 0) + 1;
        const isActive = body.isActive === false || body.is_active === 0 ? 0 : 1;
        const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');

        const ins = await db.execute(
          `INSERT INTO package_tabs (category, name, slug, sort_order, is_active, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [category, name, slug, sortOrder, isActive, nowIso]
        );

        const created = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM package_tabs WHERE id = ? LIMIT 1',
          [Number(ins.insertId)]
        );
        const cntRow = await db.queryOne<{ cnt: number }>(
          'SELECT COUNT(*) as cnt FROM packages WHERE category = ? AND sub_category = ?',
          [category, name]
        );

        res.status(201).json({
          tab: created
            ? formatPackageTabRow(created, Number(cntRow?.cnt || 0))
            : { id: Number(ins.insertId), category, name, slug, sortOrder, isActive: Boolean(isActive), packageCount: 0 },
        });
      } catch (err) {
        console.error('POST /api/admin/package-tabs error:', err);
        res.status(500).json({ error: 'Failed to create package tab.' });
      }
    }
  );

  app.put(
    '/api/admin/package-tabs/:id',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid package tab ID.' });
          return;
        }
        const existing = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM package_tabs WHERE id = ? LIMIT 1',
          [id]
        );
        if (!existing) {
          res.status(404).json({ error: 'Package tab not found.' });
          return;
        }

        const body = req.body ?? {};
        const category = String(existing.category);
        const oldName = String(existing.name);
        const nextName =
          body.name !== undefined ? sanitizeString(body.name, 120) : oldName;

        if (!nextName) {
          res.status(400).json({ error: 'Tab name cannot be empty.' });
          return;
        }

        if (nextName.toLowerCase() !== oldName.toLowerCase()) {
          const duplicate = await db.queryOne<{ id: number }>(
            'SELECT id FROM package_tabs WHERE category = ? AND LOWER(name) = LOWER(?) AND id != ? LIMIT 1',
            [category, nextName, id]
          );
          if (duplicate) {
            res.status(409).json({
              error: `Another tab named "${nextName}" already exists in ${category}.`,
            });
            return;
          }
        }

        let nextSlug = String(existing.slug);
        if (body.slug !== undefined) {
          const desired = slugifyTab(sanitizeString(body.slug, 120) || nextName, category);
          const collision = await db.queryOne<{ id: number }>(
            'SELECT id FROM package_tabs WHERE category = ? AND slug = ? AND id != ? LIMIT 1',
            [category, desired, id]
          );
          nextSlug = collision ? `${desired}-${Date.now().toString(36).slice(-4)}` : desired;
        }

        const nextIsActive =
          body.isActive !== undefined || body.is_active !== undefined
            ? body.isActive === false || body.is_active === 0
              ? 0
              : 1
            : Number(existing.is_active ?? 1);
        const nextSortOrder =
          body.sortOrder !== undefined || body.sort_order !== undefined
            ? Number(body.sortOrder ?? body.sort_order) || 0
            : Number(existing.sort_order || 0);
        const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');

        await db.execute(
          `UPDATE package_tabs
           SET name = ?, slug = ?, sort_order = ?, is_active = ?, updated_at = ?
           WHERE id = ?`,
          [nextName, nextSlug, nextSortOrder, nextIsActive, nowIso, id]
        );

        let migratedPackagesCount = 0;
        if (nextName !== oldName) {
          const migRes = await db.execute(
            'UPDATE packages SET sub_category = ? WHERE category = ? AND sub_category = ?',
            [nextName, category, oldName]
          );
          migratedPackagesCount = Number(migRes.affectedRows || 0);
        }

        const updated = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM package_tabs WHERE id = ? LIMIT 1',
          [id]
        );
        const cntRow = await db.queryOne<{ cnt: number }>(
          'SELECT COUNT(*) as cnt FROM packages WHERE category = ? AND sub_category = ?',
          [category, nextName]
        );

        res.json({
          ok: true,
          migratedPackagesCount,
          tab: updated ? formatPackageTabRow(updated, Number(cntRow?.cnt || 0)) : null,
        });
      } catch (err) {
        console.error('PUT /api/admin/package-tabs/:id error:', err);
        res.status(500).json({ error: 'Failed to update package tab.' });
      }
    }
  );

  app.post(
    '/api/admin/package-tabs/reorder',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req, res) => {
      try {
        const items = Array.isArray(req.body?.items)
          ? req.body.items
          : Array.isArray(req.body)
          ? req.body
          : [];
        if (items.length === 0) {
          res.status(400).json({ error: 'No tab order items provided.' });
          return;
        }
        const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
        for (const entry of items) {
          const tabId = Number(entry?.id);
          const sortOrder = Number(entry?.sort_order ?? entry?.sortOrder);
          if (Number.isInteger(tabId) && tabId > 0 && Number.isFinite(sortOrder)) {
            await db.execute(
              'UPDATE package_tabs SET sort_order = ?, updated_at = ? WHERE id = ?',
              [sortOrder, nowIso, tabId]
            );
          }
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('POST /api/admin/package-tabs/reorder error:', err);
        res.status(500).json({ error: 'Failed to reorder package tabs.' });
      }
    }
  );

  app.delete(
    '/api/admin/package-tabs/:id',
    requireAuth,
    requireRole('super_admin', 'editor'),
    async (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid package tab ID.' });
          return;
        }
        const existing = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM package_tabs WHERE id = ? LIMIT 1',
          [id]
        );
        if (!existing) {
          res.status(404).json({ error: 'Package tab not found.' });
          return;
        }

        const category = String(existing.category);
        const tabName = String(existing.name);
        const cntRow = await db.queryOne<{ cnt: number }>(
          'SELECT COUNT(*) as cnt FROM packages WHERE category = ? AND sub_category = ?',
          [category, tabName]
        );
        const packageCount = Number(cntRow?.cnt || 0);

        const rawReassign = req.query.reassignTo ?? req.body?.reassignToTabId;
        const reassignToId =
          rawReassign !== undefined && rawReassign !== null && rawReassign !== ''
            ? Number(rawReassign)
            : null;

        let reassignedCount = 0;
        if (packageCount > 0) {
          if (reassignToId && Number.isInteger(reassignToId) && reassignToId > 0) {
            if (reassignToId === id) {
              res.status(400).json({ error: 'Cannot reassign packages to the same tab being deleted.' });
              return;
            }
            const targetTab = await db.queryOne<Record<string, unknown>>(
              'SELECT * FROM package_tabs WHERE id = ? AND category = ? LIMIT 1',
              [reassignToId, category]
            );
            if (!targetTab) {
              res.status(404).json({ error: 'Target tab not found in this category.' });
              return;
            }
            const moveRes = await db.execute(
              'UPDATE packages SET sub_category = ? WHERE category = ? AND sub_category = ?',
              [String(targetTab.name), category, tabName]
            );
            reassignedCount = Number(moveRes.affectedRows || 0);
          } else {
            res.status(409).json({
              error: `Cannot delete "${tabName}" while ${packageCount} package${
                packageCount === 1 ? ' is' : 's are'
              } assigned to it. Move those packages to another tab or delete them first.`,
              packageCount,
              requiresAction: true,
            });
            return;
          }
        }

        await db.execute('DELETE FROM package_tabs WHERE id = ?', [id]);
        res.json({ ok: true, id, reassignedCount });
      } catch (err) {
        console.error('DELETE /api/admin/package-tabs/:id error:', err);
        res.status(500).json({ error: 'Failed to delete package tab.' });
      }
    }
  );

  // Admin Add-Ons CRUD
  app.get('/api/admin/package-addons', requireAuth, async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM package_addons ORDER BY sort_order ASC, id ASC'
      );
      res.json({ addons: rows.map(formatAddonRow) });
    } catch (err) {
      console.error('GET /api/admin/package-addons error:', err);
      res.status(500).json({ error: 'Failed to load add-ons.' });
    }
  });

  app.post('/api/admin/package-addons', requireAuth, async (req, res) => {
    try {
      const body = req.body ?? {};
      const name = sanitizeString(body.name, 180);
      const nameBn = sanitizeString(body.nameBn ?? body.name_bn, 200);
      const description = sanitizeString(body.description, 400);
      const priceBdt = Math.max(0, Math.round(Number(body.priceBdt ?? body.price_bdt ?? 0)));
      const isActive = body.isActive === false ? 0 : 1;
      const sortOrder = Number(body.sortOrder) || 0;

      if (!name || name.length < 2) {
        res.status(400).json({ error: 'Add-on name is required.' });
        return;
      }

      const ins = await db.execute(
        `INSERT INTO package_addons (name, name_bn, description, price_bdt, is_active, sort_order)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [name, nameBn, description, priceBdt, isActive, sortOrder]
      );
      const created = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM package_addons WHERE id = ? LIMIT 1',
        [Number(ins.insertId)]
      );
      res.status(201).json({ addon: created ? formatAddonRow(created) : { id: Number(ins.insertId) } });
    } catch (err) {
      console.error('POST /api/admin/package-addons error:', err);
      res.status(500).json({ error: 'Failed to create add-on.' });
    }
  });

  app.put('/api/admin/package-addons/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid add-on ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM package_addons WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Add-on not found.' });
        return;
      }
      const body = req.body ?? {};
      const name = body.name !== undefined ? sanitizeString(body.name, 180) || String(existing.name) : String(existing.name);
      const nameBn = body.nameBn !== undefined ? sanitizeString(body.nameBn, 200) : String(existing.name_bn || '');
      const description = body.description !== undefined ? sanitizeString(body.description, 400) : String(existing.description || '');
      const priceBdt =
        body.priceBdt !== undefined ? Math.max(0, Math.round(Number(body.priceBdt))) : Number(existing.price_bdt || 0);
      const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : Number(existing.is_active ?? 1);
      const sortOrder = body.sortOrder !== undefined ? Number(body.sortOrder) || 0 : Number(existing.sort_order || 0);

      await db.execute(
        `UPDATE package_addons SET name = ?, name_bn = ?, description = ?, price_bdt = ?, is_active = ?, sort_order = ? WHERE id = ?`,
        [name, nameBn, description, priceBdt, isActive, sortOrder, id]
      );
      const updated = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM package_addons WHERE id = ? LIMIT 1',
        [id]
      );
      res.json({ addon: updated ? formatAddonRow(updated) : { id } });
    } catch (err) {
      console.error('PUT /api/admin/package-addons/:id error:', err);
      res.status(500).json({ error: 'Failed to update add-on.' });
    }
  });

  app.delete('/api/admin/package-addons/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid add-on ID.' });
        return;
      }
      await db.execute('DELETE FROM package_addons WHERE id = ?', [id]);
      res.json({ ok: true, id });
    } catch (err) {
      console.error('DELETE /api/admin/package-addons/:id error:', err);
      res.status(500).json({ error: 'Failed to delete add-on.' });
    }
  });

  /* =========================================================
     ADMIN AVAILABILITY & BLOCKED DATES CALENDAR
     ========================================================= */

  app.get('/api/admin/blocked-dates', requireAuth, async (req, res) => {
    try {
      const monthParam = sanitizeString(req.query.month, 10);
      const validMonth = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : null;

      const rows = validMonth
        ? await db.query<Record<string, unknown>>(
            `SELECT bd.*, b.client_name, b.booking_code
             FROM blocked_dates bd
             LEFT JOIN bookings b ON b.id = bd.booking_id
             WHERE bd.event_date LIKE ?
             ORDER BY bd.event_date ASC`,
            [`${validMonth}-%`]
          )
        : await db.query<Record<string, unknown>>(
            `SELECT bd.*, b.client_name, b.booking_code
             FROM blocked_dates bd
             LEFT JOIN bookings b ON b.id = bd.booking_id
             ORDER BY bd.event_date ASC`
          );

      res.json({
        blockedDates: rows.map((r) => ({
          id: Number(r.id),
          eventDate: String(r.event_date),
          bookingId: r.booking_id ? Number(r.booking_id) : null,
          reason: String(r.reason || 'manual_block'),
          note: String(r.note || ''),
          clientName: r.client_name ? String(r.client_name) : null,
          bookingCode: r.booking_code ? String(r.booking_code) : null,
        })),
      });
    } catch (err) {
      console.error('GET /api/admin/blocked-dates error:', err);
      res.status(500).json({ error: 'Failed to load blocked dates.' });
    }
  });

  app.post('/api/admin/blocked-dates', requireAuth, async (req, res) => {
    try {
      const eventDate = sanitizeString(req.body?.eventDate ?? req.body?.event_date, 20);
      const reasonRaw = sanitizeString(req.body?.reason, 30);
      const reason = ['manual_block', 'holiday', 'booked'].includes(reasonRaw)
        ? reasonRaw
        : 'manual_block';
      const note = sanitizeString(req.body?.note, 260) || 'Blocked by Studio Admin';

      if (!isIsoDate(eventDate)) {
        res.status(400).json({ error: 'Please provide a valid YYYY-MM-DD date.' });
        return;
      }

      const existing = await db.queryOne<{ id: number }>(
        'SELECT id FROM blocked_dates WHERE event_date = ? LIMIT 1',
        [eventDate]
      );
      if (existing) {
        await db.execute(
          'UPDATE blocked_dates SET reason = ?, note = ? WHERE id = ?',
          [reason, note, Number(existing.id)]
        );
        res.json({ ok: true, eventDate, reason, note });
        return;
      }

      await db.execute(
        'INSERT INTO blocked_dates (event_date, booking_id, reason, note) VALUES (?, NULL, ?, ?)',
        [eventDate, reason, note]
      );
      res.status(201).json({ ok: true, eventDate, reason, note });
    } catch (err) {
      console.error('POST /api/admin/blocked-dates error:', err);
      res.status(500).json({ error: 'Failed to block date.' });
    }
  });

  app.delete('/api/admin/blocked-dates/:date', requireAuth, async (req, res) => {
    try {
      const eventDate = sanitizeString(req.params.date, 20);
      if (!isIsoDate(eventDate)) {
        res.status(400).json({ error: 'Invalid date format.' });
        return;
      }

      const existing = await db.queryOne<{ id: number; booking_id: number | null; reason: string }>(
        'SELECT id, booking_id, reason FROM blocked_dates WHERE event_date = ? LIMIT 1',
        [eventDate]
      );
      if (!existing) {
        res.status(404).json({ error: 'Date is not currently blocked.' });
        return;
      }
      if (existing.booking_id && existing.reason === 'booked') {
        res.status(409).json({
          error: 'This date is linked to a confirmed booking. Cancel or reschedule that booking to free it.',
        });
        return;
      }

      await db.execute('DELETE FROM blocked_dates WHERE id = ?', [Number(existing.id)]);
      res.json({ ok: true, eventDate });
    } catch (err) {
      console.error('DELETE /api/admin/blocked-dates/:date error:', err);
      res.status(500).json({ error: 'Failed to unblock date.' });
    }
  });

  /* =========================================================
     ADMIN BOOKINGS, AUTO-BLOCKING, INVOICES & CONTRACTS
     ========================================================= */

  app.get('/api/admin/bookings', requireAuth, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM bookings ORDER BY id DESC'
      );
      const invoices = await db.query<Record<string, unknown>>(
        'SELECT * FROM invoices ORDER BY id DESC'
      );
      const invoiceByBooking = new Map<number, Record<string, unknown>>();
      for (const inv of invoices) {
        const bId = Number(inv.booking_id);
        if (!invoiceByBooking.has(bId)) invoiceByBooking.set(bId, inv);
      }

      const bookings = rows.map((row) => {
        const id = Number(row.id);
        const inv = invoiceByBooking.get(id);
        const totalAmountBdt = Number(row.total_amount_bdt || 0);
        const advanceAmountBdt = Number(row.advance_amount_bdt || 0);
        return {
          id,
          bookingCode:
            String(row.booking_code || '') ||
            `PK-${String(row.created_at || '').slice(0, 4) || new Date().getFullYear()}-${String(id).padStart(4, '0')}`,
          inquiryMode: String(row.inquiry_mode || 'book'),
          shootTypes: safeParseJsonArray(row.shoot_types_json),
          eventDate: String(row.event_date || 'TBD'),
          packageId: row.package_id ? Number(row.package_id) : null,
          packageInterest: String(row.package_interest || ''),
          addons: safeParseAddons(row.addons_json),
          budgetRange: String(row.budget_range || ''),
          budgetBdt: row.budget_bdt ? Number(row.budget_bdt) : null,
          totalAmountBdt,
          advanceAmountBdt,
          dueAmountBdt: Math.max(0, totalAmountBdt - advanceAmountBdt),
          paymentStatus: String(
            row.payment_status || computePaymentStatus(totalAmountBdt, advanceAmountBdt)
          ),
          clientName: String(row.client_name || ''),
          phone: String(row.phone || ''),
          email: String(row.email || ''),
          venue: String(row.venue || ''),
          notes: String(row.notes || ''),
          adminNotes: String(row.admin_notes || ''),
          status: normalizeBookingStatus(row.status),
          invoiceNumber: row.invoice_number
            ? String(row.invoice_number)
            : inv
            ? String(inv.invoice_number)
            : null,
          invoiceEmailedAt: row.invoice_emailed_at ? String(row.invoice_emailed_at) : null,
          invoiceEmailStatus: inv ? String(inv.email_status || 'logged_preview') : null,
          createdAt: String(row.created_at || ''),
        };
      });

      res.json({ bookings });
    } catch (err) {
      console.error('GET /api/admin/bookings error:', err);
      res.status(500).json({ error: 'Failed to load bookings.' });
    }
  });

  // Single booking + bilingual contract data (for /admin/bookings/:id/contract)
  app.get('/api/admin/bookings/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid booking ID.' });
        return;
      }
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM bookings WHERE id = ? LIMIT 1',
        [id]
      );
      if (!row) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }

      const inv = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM invoices WHERE booking_id = ? ORDER BY id DESC LIMIT 1',
        [id]
      );
      const totalAmountBdt = Number(row.total_amount_bdt || 0);
      const advanceAmountBdt = Number(row.advance_amount_bdt || 0);

      res.json({
        booking: {
          id,
          bookingCode:
            String(row.booking_code || '') ||
            `PK-${new Date().getFullYear()}-${String(id).padStart(4, '0')}`,
          inquiryMode: String(row.inquiry_mode || 'book'),
          shootTypes: safeParseJsonArray(row.shoot_types_json),
          eventDate: String(row.event_date || 'TBD'),
          packageId: row.package_id ? Number(row.package_id) : null,
          packageInterest: String(row.package_interest || ''),
          addons: safeParseAddons(row.addons_json),
          totalAmountBdt,
          advanceAmountBdt,
          dueAmountBdt: Math.max(0, totalAmountBdt - advanceAmountBdt),
          paymentStatus: String(
            row.payment_status || computePaymentStatus(totalAmountBdt, advanceAmountBdt)
          ),
          clientName: String(row.client_name || ''),
          phone: String(row.phone || ''),
          email: String(row.email || ''),
          venue: String(row.venue || ''),
          notes: String(row.notes || ''),
          adminNotes: String(row.admin_notes || ''),
          status: normalizeBookingStatus(row.status),
          invoiceNumber: inv ? String(inv.invoice_number) : row.invoice_number ? String(row.invoice_number) : null,
          invoiceIssuedAt: inv ? String(inv.issued_at) : null,
          invoiceEmailStatus: inv ? String(inv.email_status) : null,
          discountBdt: inv ? Number(inv.discount_bdt || 0) : 0,
          createdAt: String(row.created_at || ''),
        },
        contractTerms: BILINGUAL_CONTRACT_TERMS,
      });
    } catch (err) {
      console.error('GET /api/admin/bookings/:id error:', err);
      res.status(500).json({ error: 'Failed to load booking details.' });
    }
  });

  // Admin: Update Booking Status, Quotation, Advance, Notes + Auto-Block / Auto-Free Date + Auto-Invoice
  app.patch('/api/admin/bookings/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid booking ID.' });
        return;
      }

      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM bookings WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }

      const body = req.body ?? {};
      const nextStatus: BookingStatus =
        body.status !== undefined
          ? normalizeBookingStatus(body.status)
          : normalizeBookingStatus(existing.status);
      const nextEventDate =
        body.eventDate !== undefined
          ? sanitizeString(body.eventDate, 60) || String(existing.event_date)
          : String(existing.event_date);
      const nextTotal =
        body.totalAmountBdt !== undefined
          ? Math.max(0, Math.round(Number(body.totalAmountBdt) || 0))
          : Number(existing.total_amount_bdt || 0);
      const nextAdvance =
        body.advanceAmountBdt !== undefined
          ? Math.max(0, Math.round(Number(body.advanceAmountBdt) || 0))
          : Number(existing.advance_amount_bdt || 0);
      const nextPaymentStatus = ['unpaid', 'partial', 'paid'].includes(String(body.paymentStatus))
        ? String(body.paymentStatus)
        : computePaymentStatus(nextTotal, nextAdvance);
      const nextAdminNotes =
        body.adminNotes !== undefined
          ? sanitizeString(body.adminNotes, 2000)
          : String(existing.admin_notes || '');

      // Auto-Block / Auto-Free Logic
      if (nextStatus === 'Confirmed' && isIsoDate(nextEventDate)) {
        const conflict = await isDateBlockedInDb(db, nextEventDate, id);
        if (conflict) {
          res.status(409).json({
            error: `Cannot confirm: ${nextEventDate} is already blocked or confirmed for another booking.`,
          });
          return;
        }

        // Remove any previous date block linked to this booking (in case date changed)
        await db.execute('DELETE FROM blocked_dates WHERE booking_id = ?', [id]);
        await db.execute(
          `INSERT INTO blocked_dates (event_date, booking_id, reason, note)
           VALUES (?, ?, 'booked', ?)`,
          [nextEventDate, id, `${String(existing.client_name)} (${String(existing.booking_code || '')})`]
        );
      } else if (nextStatus === 'Cancelled') {
        await db.execute('DELETE FROM blocked_dates WHERE booking_id = ?', [id]);
      }

      const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
      await db.execute(
        `UPDATE bookings
         SET status = ?, event_date = ?, total_amount_bdt = ?, advance_amount_bdt = ?,
             payment_status = ?, admin_notes = ?, updated_at = ?
         WHERE id = ?`,
        [nextStatus, nextEventDate, nextTotal, nextAdvance, nextPaymentStatus, nextAdminNotes, nowStr, id]
      );

      // On Confirm: automatically ensure invoice exists (and attempt email dispatch if requested or first time)
      let invoiceSummary = null;
      if (nextStatus === 'Confirmed') {
        const refreshedRow = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM bookings WHERE id = ? LIMIT 1',
          [id]
        );
        if (refreshedRow) {
          const hadInvoice = Boolean(refreshedRow.invoice_number);
          const invResult = await ensureOrRefreshInvoice(db, refreshedRow, {
            sendEmail: Boolean(body.sendEmail) || !hadInvoice,
            discountBdt: body.discountBdt !== undefined ? Number(body.discountBdt) : undefined,
          });
          invoiceSummary = {
            invoiceNumber: invResult.invoiceNumber,
            emailStatus: invResult.emailStatus,
            previewNote: invResult.previewNote,
          };
        }
      }

      res.json({
        ok: true,
        id,
        status: nextStatus,
        eventDate: nextEventDate,
        totalAmountBdt: nextTotal,
        advanceAmountBdt: nextAdvance,
        paymentStatus: nextPaymentStatus,
        adminNotes: nextAdminNotes,
        invoice: invoiceSummary,
      });
    } catch (err) {
      console.error('PATCH /api/admin/bookings/:id error:', err);
      res.status(500).json({ error: 'Failed to update booking.' });
    }
  });

  // Admin: Permanently delete a single booking lead + linked invoice + any blocked date it created (super_admin only)
  app.delete(
    '/api/admin/bookings/:id',
    requireAuth,
    requireRole('super_admin'),
    async (req, res) => {
      try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid booking ID.' });
          return;
        }

        const result = await db.transaction(async (tx) => {
          const existing = await tx.queryOne<{
            id: number;
            booking_code: string | null;
            client_name: string | null;
            event_date: string | null;
          }>(
            'SELECT id, booking_code, client_name, event_date FROM bookings WHERE id = ? LIMIT 1',
            [id]
          );

          if (!existing) {
            return null;
          }

          const blockedDel = await tx.execute(
            'DELETE FROM blocked_dates WHERE booking_id = ?',
            [id]
          );
          const invoiceDel = await tx.execute(
            'DELETE FROM invoices WHERE booking_id = ?',
            [id]
          );
          const bookingDel = await tx.execute(
            'DELETE FROM bookings WHERE id = ?',
            [id]
          );

          return {
            id,
            bookingCode: String(existing.booking_code || ''),
            clientName: String(existing.client_name || ''),
            eventDate: String(existing.event_date || ''),
            releasedBlockedDates: Number(blockedDel.affectedRows || 0),
            deletedInvoices: Number(invoiceDel.affectedRows || 0),
            deletedBookings: Number(bookingDel.affectedRows || 0),
          };
        });

        if (!result || result.deletedBookings === 0) {
          res.status(404).json({ error: 'Booking not found.' });
          return;
        }

        res.json({
          ok: true,
          id: result.id,
          bookingCode: result.bookingCode,
          clientName: result.clientName,
          eventDate: result.eventDate,
          deletedInvoices: result.deletedInvoices,
          releasedBlockedDates: result.releasedBlockedDates,
        });
      } catch (err) {
        console.error('DELETE /api/admin/bookings/:id error:', err);
        res.status(500).json({ error: 'Failed to delete booking.' });
      }
    }
  );

  // Admin: Generate / Regenerate & Email Invoice
  app.post('/api/admin/bookings/:id/invoice', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid booking ID.' });
        return;
      }
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM bookings WHERE id = ? LIMIT 1',
        [id]
      );
      if (!row) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }

      const discountBdt =
        req.body?.discountBdt !== undefined ? Number(req.body.discountBdt) : undefined;
      const result = await ensureOrRefreshInvoice(db, row, {
        sendEmail: req.body?.sendEmail !== false,
        discountBdt,
      });

      res.json({
        ok: true,
        invoice: {
          invoiceNumber: result.invoiceNumber,
          issuedAt: result.issuedAt,
          subtotalBdt: result.subtotalBdt,
          discountBdt: result.discountBdt,
          totalBdt: result.totalBdt,
          advanceBdt: result.advanceBdt,
          dueBdt: result.dueBdt,
          emailStatus: result.emailStatus,
          previewNote: result.previewNote,
        },
      });
    } catch (err) {
      console.error('POST /api/admin/bookings/:id/invoice error:', err);
      res.status(500).json({ error: 'Failed to generate invoice.' });
    }
  });

  // Admin: Download Luxury Black & Gold PDF Invoice via PDFKit
  app.get('/api/admin/bookings/:id/invoice.pdf', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid booking ID.' });
        return;
      }
      const row = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM bookings WHERE id = ? LIMIT 1',
        [id]
      );
      if (!row) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }

      const result = await ensureOrRefreshInvoice(db, row, { sendEmail: false });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="PK-Photography-${result.invoiceNumber}.pdf"`
      );
      res.send(result.pdfBuffer);
    } catch (err) {
      console.error('GET /api/admin/bookings/:id/invoice.pdf error:', err);
      res.status(500).json({ error: 'Failed to stream PDF invoice.' });
    }
  });

  /* =========================================================
     ADMIN CAREERS MANAGEMENT
     ========================================================= */

  app.get('/api/admin/careers', requireAuth, async (_req, res) => {
    try {
      const rows = await db.query<Record<string, unknown>>(
        'SELECT * FROM careers ORDER BY id DESC'
      );
      const careers = rows.map((row) => ({
        id: Number(row.id),
        roles: safeParseJsonArray(row.roles_json),
        applicantName: String(row.applicant_name || ''),
        phone: String(row.phone || ''),
        email: String(row.email || ''),
        city: String(row.city || ''),
        experienceYears: String(row.experience_years || ''),
        portfolioUrl: String(row.portfolio_url || ''),
        gearSummary: String(row.gear_summary || ''),
        coverNote: String(row.cover_note || ''),
        adminNotes: String(row.admin_notes || ''),
        status: normalizeCareerStatus(row.status),
        createdAt: String(row.created_at || ''),
      }));
      res.json({ careers });
    } catch (err) {
      console.error('GET /api/admin/careers error:', err);
      res.status(500).json({ error: 'Failed to load career applications.' });
    }
  });

  app.patch('/api/admin/careers/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid application ID.' });
        return;
      }
      const existing = await db.queryOne<Record<string, unknown>>(
        'SELECT * FROM careers WHERE id = ? LIMIT 1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const nextStatus: CareerStatus =
        req.body?.status !== undefined
          ? normalizeCareerStatus(req.body.status)
          : normalizeCareerStatus(existing.status);
      const nextNotes =
        req.body?.adminNotes !== undefined
          ? sanitizeString(req.body.adminNotes, 2000)
          : String(existing.admin_notes || '');

      await db.execute('UPDATE careers SET status = ?, admin_notes = ? WHERE id = ?', [
        nextStatus,
        nextNotes,
        id,
      ]);
      res.json({ ok: true, id, status: nextStatus, adminNotes: nextNotes });
    } catch (err) {
      console.error('PATCH /api/admin/careers/:id error:', err);
      res.status(500).json({ error: 'Failed to update application.' });
    }
  });

  // Admin: Permanently delete a single career application (super_admin only)
  app.delete(
    '/api/admin/careers/:id',
    requireAuth,
    requireRole('super_admin'),
    async (req, res) => {
      try {
        const rawId = String(req.params.id ?? '').trim();
        if (!/^\d+$/.test(rawId)) {
          res.status(400).json({ error: 'Invalid application ID.' });
          return;
        }
        const id = Number(rawId);
        if (!Number.isSafeInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid application ID.' });
          return;
        }

        const existing = await db.queryOne<Record<string, unknown>>(
          'SELECT * FROM careers WHERE id = ? LIMIT 1',
          [id]
        );
        if (!existing) {
          res.status(404).json({ error: 'Application not found.' });
          return;
        }

        const delResult = await db.execute('DELETE FROM careers WHERE id = ?', [id]);
        if (Number(delResult.affectedRows || 0) === 0) {
          res.status(404).json({ error: 'Application not found.' });
          return;
        }

        // Clean up only uploaded CV/portfolio files in /uploads/ or media_blobs referenced by this row
        const uploadCandidates = [
          existing.portfolio_url,
          existing.cv_url,
          existing.resume_url,
          existing.attachment_url,
        ];
        const cleanedUploads = new Set<string>();
        for (const candidate of uploadCandidates) {
          if (typeof candidate !== 'string') continue;
          const trimmed = candidate.trim();
          if (trimmed.startsWith('/uploads/') && !cleanedUploads.has(trimmed)) {
            cleanedUploads.add(trimmed);
            safeDeleteUploadUrl(trimmed);
          }
        }

        res.json({
          ok: true,
          id,
          applicantName: String(existing.applicant_name || ''),
          roles: safeParseJsonArray(existing.roles_json),
        });
      } catch (err) {
        console.error('DELETE /api/admin/careers/:id error:', err);
        res.status(500).json({ error: 'Failed to delete application.' });
      }
    }
  );
}
