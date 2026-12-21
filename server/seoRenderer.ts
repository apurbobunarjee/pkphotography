import type { DbClient } from './db.ts';

export const DEFAULT_CANONICAL_ORIGIN = 'https://pkphotographybd.com';

export function getCanonicalSiteUrl(): string {
  const raw = (process.env.SITE_URL || process.env.PUBLIC_SITE_URL || '').trim();
  if (raw && /^https?:\/\//i.test(raw) && !raw.includes('MY_APP_URL')) {
    return raw.replace(/\/+$/, '');
  }
  return DEFAULT_CANONICAL_ORIGIN;
}

export function escapeHtmlAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function resolveCanonicalAbsoluteUrl(rawUrlOrPath: string): string {
  const trimmed = String(rawUrlOrPath || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const origin = getCanonicalSiteUrl();
  return `${origin}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
}

export function isNoIndexPath(rawPathname: string): boolean {
  const p = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : '/';
  return (
    p === '/admin' ||
    p.startsWith('/admin/') ||
    p === '/client' ||
    p.startsWith('/client/') ||
    p === '/gallery' ||
    p.startsWith('/gallery/') ||
    p === '/order' ||
    p.startsWith('/order/') ||
    p === '/checkout' ||
    p === '/order-success'
  );
}

function safeDecodeSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function stripHtmlTags(html: string): string {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text: string, maxLen: number): string {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

function formatBdtPrice(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'Contact for price';
  const rounded = Math.round(amount);
  const formatted = new Intl.NumberFormat('en-IN').format(rounded);
  return `${formatted} BDT`;
}

function normalizeHttpUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      return '';
    }
  }
  return '';
}

function normalizeWhatsAppUrl(rawUrl: string, rawNumber: string): string {
  const candidate = (rawUrl || rawNumber || '').trim();
  if (!candidate) return '';
  if (/^https?:\/\//i.test(candidate)) return normalizeHttpUrl(candidate);
  const digits = candidate.replace(/\D/g, '');
  if (digits.length < 7) return '';
  const normalized = digits.startsWith('0') && digits.length === 11 ? `88${digits}` : digits;
  return `https://wa.me/${normalized}`;
}

function toIsoDate(raw: unknown): string | undefined {
  if (!raw) return undefined;
  const s = String(raw).trim();
  if (!s) return undefined;
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(s);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString().slice(0, 10);
}

interface StudioSeoContext {
  brandName: string;
  brandNameBn: string;
  phone: string;
  email: string;
  address: string;
  openingHours: string;
  logoUrl: string;
  defaultOgImage: string;
  gscVerificationCode: string;
  pkgCoverWedding: string;
  pkgCoverOutdoor: string;
  sameAs: string[];
  blocks: Record<string, string>;
}

async function loadStudioSeoContext(db: DbClient): Promise<StudioSeoContext> {
  const [settingsRows, blockRows, firstHero, homeSeo] = await Promise.all([
    db.query<{ setting_key: string; setting_value: string }>(
      'SELECT setting_key, setting_value FROM site_settings'
    ),
    db.query<{ block_key: string; value_en: string; value_bn: string }>(
      'SELECT block_key, value_en, value_bn FROM content_blocks'
    ),
    db.queryOne<{ image_url: string }>(
      'SELECT image_url FROM hero_slides WHERE is_active = 1 ORDER BY sort_order ASC, id ASC LIMIT 1'
    ),
    db.queryOne<{ og_image_url: string }>(
      'SELECT og_image_url FROM seo_meta WHERE page_path = ? LIMIT 1',
      ['/']
    ),
  ]);

  const settings: Record<string, string> = {};
  for (const r of settingsRows) {
    settings[String(r.setting_key)] = String(r.setting_value ?? '');
  }

  const blocks: Record<string, string> = {};
  for (const b of blockRows) {
    const val = String(b.value_en || b.value_bn || '').trim();
    if (val) blocks[String(b.block_key)] = val;
  }

  const brandName = (settings.brand_name || 'PK Photography').trim();
  const brandNameBn = (settings.brand_name_bn || 'পিকে ফটোগ্রাফি').trim();
  const phone = (blocks['contact.phone'] || settings.phone || '01617-666229').trim();
  const email = (blocks['contact.email'] || settings.email || 'contact@pkphotographybd.com').trim();
  const address = (
    blocks['contact.address'] ||
    settings.address ||
    'College Road, 3rd Floor, Opposite Sreemangal Thana Masjid, Sreemangal, Moulvibazar 3210, Bangladesh'
  ).trim();
  const openingHours = (blocks['contact.hours'] || '').trim();
  const logoUrl = (settings.logo_url || '').trim();
  const pkgCoverWedding = (settings.pkg_cover_wedding || '').trim();
  const pkgCoverOutdoor = (settings.pkg_cover_outdoor || '').trim();
  const gscVerificationCode = (settings.gsc_verification_code || '').trim();

  const defaultOgImage =
    String(homeSeo?.og_image_url || '').trim() ||
    String(firstHero?.image_url || '').trim() ||
    logoUrl;

  const sameAsCandidates = [
    normalizeHttpUrl(settings.facebook_url || ''),
    normalizeHttpUrl(settings.instagram_url || ''),
    normalizeHttpUrl(settings.linkedin_url || ''),
    normalizeHttpUrl(settings.flickr_url || ''),
    normalizeWhatsAppUrl(settings.whatsapp_url || '', settings.whatsapp_number || ''),
    normalizeHttpUrl(settings.youtube_url || ''),
    normalizeHttpUrl(settings.tiktok_url || ''),
  ].filter(Boolean);

  const sameAs = Array.from(new Set(sameAsCandidates));

  return {
    brandName,
    brandNameBn,
    phone,
    email,
    address,
    openingHours,
    logoUrl,
    defaultOgImage,
    gscVerificationCode,
    pkgCoverWedding,
    pkgCoverOutdoor,
    sameAs,
    blocks,
  };
}

interface PackagePriceSummary {
  minByCategory: Map<string, number>;
  maxByCategory: Map<string, number>;
  bySlug: Map<string, { price_numeric: number; price_display: string }>;
  allMin: number | null;
  allMax: number | null;
}

async function loadPackagePriceSummary(db: DbClient): Promise<PackagePriceSummary> {
  const rows = await db.query<{
    slug: string;
    category: string;
    price_numeric: number;
    price_display: string;
  }>('SELECT slug, category, price_numeric, price_display FROM packages WHERE is_active = 1');

  const minByCategory = new Map<string, number>();
  const maxByCategory = new Map<string, number>();
  const bySlug = new Map<string, { price_numeric: number; price_display: string }>();
  let allMin: number | null = null;
  let allMax: number | null = null;

  for (const row of rows) {
    const slug = String(row.slug || '').trim().toLowerCase();
    const cat = String(row.category || '').trim().toLowerCase();
    const price = Number(row.price_numeric || 0);
    if (slug) {
      bySlug.set(slug, {
        price_numeric: price,
        price_display: String(row.price_display || ''),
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

  return { minByCategory, maxByCategory, bySlug, allMin, allMax };
}

function resolveFaqTemplateText(
  text: string,
  prices: PackagePriceSummary,
  studioPhone: string
): string {
  if (!text || !text.includes('{{')) return text;
  return text.replace(/\{\{\s*([a-zA-Z0-9_:-]+)\s*\}\}/g, (match, rawExpr: string) => {
    const expr = rawExpr.toLowerCase();
    if (expr === 'site:phone') return studioPhone;
    const catMatch = expr.match(/^packages:([a-z0-9_-]+):(min_price|max_price)$/);
    if (catMatch) {
      const cat = catMatch[1];
      const kind = catMatch[2];
      const map = kind === 'min_price' ? prices.minByCategory : prices.maxByCategory;
      const val = map.get(cat);
      return val !== undefined ? formatBdtPrice(val) : 'Contact for price';
    }
    if (expr === 'packages:all:min_price') {
      return prices.allMin !== null ? formatBdtPrice(prices.allMin) : 'Contact for price';
    }
    if (expr === 'packages:all:max_price') {
      return prices.allMax !== null ? formatBdtPrice(prices.allMax) : 'Contact for price';
    }
    const pkgMatch = expr.match(/^package:([a-z0-9_-]+):price$/);
    if (pkgMatch) {
      const pkg = prices.bySlug.get(pkgMatch[1]);
      if (!pkg) return match;
      return pkg.price_numeric > 0
        ? formatBdtPrice(pkg.price_numeric)
        : pkg.price_display || 'Contact for price';
    }
    return match;
  });
}

async function buildLiveFaqJsonLd(
  db: DbClient,
  prices: PackagePriceSummary,
  studioPhone: string
): Promise<Record<string, unknown> | null> {
  const rows = await db.query<{
    question_en: string;
    question_bn: string;
    answer_en: string;
    answer_bn: string;
  }>(
    'SELECT question_en, question_bn, answer_en, answer_bn FROM faq_items WHERE is_active = 1 ORDER BY sort_order ASC, id ASC'
  );

  const mainEntity: Array<Record<string, unknown>> = [];
  for (const row of rows) {
    const q = resolveFaqTemplateText(
      String(row.question_en || row.question_bn || '').trim(),
      prices,
      studioPhone
    );
    const a = resolveFaqTemplateText(
      String(row.answer_en || row.answer_bn || '').trim(),
      prices,
      studioPhone
    );
    if (!q || !a) continue;
    mainEntity.push({
      '@type': 'Question',
      name: q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: a,
      },
    });
  }

  if (mainEntity.length === 0) return null;

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity,
  };
}

function buildLocalBusinessJsonLd(
  ctx: StudioSeoContext,
  description: string,
  ogImageAbs: string,
  prices: PackagePriceSummary
): Record<string, unknown> {
  const origin = getCanonicalSiteUrl();
  const logoAbs = resolveCanonicalAbsoluteUrl(ctx.logoUrl);

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': ['LocalBusiness', 'ProfessionalService'],
    '@id': `${origin}/#organization`,
    name: ctx.brandName,
    alternateName: ctx.brandNameBn,
    url: `${origin}/`,
    description,
    telephone: ctx.phone,
    email: ctx.email,
    address: {
      '@type': 'PostalAddress',
      streetAddress: ctx.address,
      addressLocality: 'Sreemangal',
      addressRegion: 'Moulvibazar, Sylhet',
      postalCode: '3210',
      addressCountry: 'BD',
    },
    areaServed: {
      '@type': 'Country',
      name: 'Bangladesh',
    },
  };

  if (ogImageAbs) schema.image = ogImageAbs;
  if (logoAbs) schema.logo = logoAbs;
  if (ctx.openingHours) schema.openingHours = ctx.openingHours;
  if (prices.allMin !== null && prices.allMax !== null) {
    schema.priceRange = `${formatBdtPrice(prices.allMin)} – ${formatBdtPrice(prices.allMax)}`;
  }
  if (ctx.sameAs.length > 0) {
    schema.sameAs = ctx.sameAs;
  }

  return schema;
}

function buildBreadcrumbJsonLd(
  crumbs: Array<{ name: string; path: string }>
): Record<string, unknown> {
  const origin = getCanonicalSiteUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: c.name,
      item: c.path === '/' ? `${origin}/` : `${origin}${c.path}`,
    })),
  };
}

const STATIC_ROUTE_DEFAULTS: Record<
  string,
  { title: string; description: string; breadcrumbLabel: string }
> = {
  '/': {
    title: 'PK Photography (পিকে ফটোগ্রাফি) — Wedding Photography & Cinematography, Bangladesh',
    description:
      'PK Photography (পিকে ফটোগ্রাফি) — Wedding photography & 4K cinematography studio based in Sreemangal, Bangladesh since 2016. Weddings, Gaye Holud, receptions & outdoor shoots nationwide.',
    breadcrumbLabel: 'Home',
  },
  '/packages': {
    title: 'Wedding & Outdoor Photography Packages — PK Photography Bangladesh',
    description:
      'Explore transparent wedding photography, cinematography, and pre/post-wedding outdoor shoot packages by PK Photography in Bangladesh.',
    breadcrumbLabel: 'Packages',
  },
  '/packages/wedding': {
    title: 'Wedding Photography & Cinematography Packages — PK Photography Bangladesh',
    description:
      'Browse Premium, Sonaton, and Muslim wedding photography & 4K cinematography packages with senior teams, edited galleries, and heirloom photobooks.',
    breadcrumbLabel: 'Wedding Packages',
  },
  '/packages/outdoor': {
    title: 'Outdoor, Pre-Wedding & Post-Wedding Shoot Packages — PK Photography',
    description:
      'Discover scenic pre-wedding, post-wedding, couple, and outdoor photography packages across Sreemangal, Sylhet, Dhaka, and nationwide.',
    breadcrumbLabel: 'Outdoor Packages',
  },
  '/portfolio': {
    title: 'Wedding Photography Portfolio — PK Photography Bangladesh',
    description:
      'View curated wedding, Gaye Holud, bridal portrait, and couple photography albums crafted by PK Photography across Bangladesh.',
    breadcrumbLabel: 'Portfolio',
  },
  '/stories': {
    title: 'Real Wedding Stories & Albums — PK Photography Bangladesh',
    description:
      'Explore real couple stories, complete wedding albums, and candid emotional moments photographed by PK Photography.',
    breadcrumbLabel: 'Stories',
  },
  '/journal': {
    title: 'Wedding Journal & Photography Guides — PK Photography',
    description:
      'Read wedding planning guides, photography tips, and behind-the-scenes stories from the PK Photography editorial team.',
    breadcrumbLabel: 'Journal',
  },
  '/about': {
    title: 'About PK Photography & Our Team — Sreemangal, Bangladesh',
    description:
      'Meet Bijoy Pk Joy and the PK Photography team — capturing timeless wedding emotions across Bangladesh since 2016.',
    breadcrumbLabel: 'About',
  },
  '/why-us': {
    title: 'Why Choose PK Photography & FAQs — Bangladesh Wedding Studio',
    description:
      'Discover what sets PK Photography apart and read answers to common questions about bookings, packages, deliverables, and nationwide travel.',
    breadcrumbLabel: 'Why Us',
  },
  '/book': {
    title: 'Book Your Wedding Date — PK Photography Bangladesh',
    description:
      'Check live date availability and reserve PK Photography for your wedding, Gaye Holud, reception, or outdoor shoot in Bangladesh.',
    breadcrumbLabel: 'Book Us',
  },
  '/store': {
    title: 'Print Store, Photobooks & Fine Art Frames — PK Photography',
    description:
      'Order heirloom wedding photobooks, fine art prints, and custom gallery frames crafted by PK Photography.',
    breadcrumbLabel: 'Store',
  },
  '/career': {
    title: 'Careers at PK Photography — Photographers, Cinematographers & Editors',
    description:
      'Apply to join PK Photography as a wedding photographer, 4K cinematographer, or photo/video editor in Bangladesh.',
    breadcrumbLabel: 'Careers',
  },
};

export interface ResolvedPageSeo {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  ogType: 'website' | 'article';
  twitterCardType: 'summary_large_image' | 'summary';
  canonicalPath: string | null;
  noindex: boolean;
  siteName: string;
  gscVerificationCode: string;
  jsonLdBlocks: Array<Record<string, unknown>>;
}

async function resolveAlbumCoverUrl(
  db: DbClient,
  albumId: number,
  coverImageId: number | null
): Promise<string> {
  if (coverImageId && Number(coverImageId) > 0) {
    const coverRow = await db.queryOne<{ large_url: string; medium_url: string; thumb_url: string }>(
      'SELECT large_url, medium_url, thumb_url FROM media_items WHERE id = ? LIMIT 1',
      [Number(coverImageId)]
    );
    const chosen = coverRow?.large_url || coverRow?.medium_url || coverRow?.thumb_url;
    if (chosen) return String(chosen);
  }

  const directFirst = await db.queryOne<{ large_url: string; medium_url: string }>(
    "SELECT large_url, medium_url FROM media_items WHERE album_id = ? AND type = 'image' ORDER BY sort_order ASC, id ASC LIMIT 1",
    [albumId]
  );
  if (directFirst?.large_url || directFirst?.medium_url) {
    return String(directFirst.large_url || directFirst.medium_url);
  }

  const childFirst = await db.queryOne<{ large_url: string; medium_url: string }>(
    `SELECT m.large_url, m.medium_url
     FROM media_items m
     INNER JOIN albums a ON a.id = m.album_id
     WHERE a.parent_album_id = ? AND a.is_published = 1 AND m.type = 'image'
     ORDER BY a.sort_order ASC, m.sort_order ASC, m.id ASC
     LIMIT 1`,
    [albumId]
  );
  if (childFirst?.large_url || childFirst?.medium_url) {
    return String(childFirst.large_url || childFirst.medium_url);
  }

  return '';
}

export async function resolvePageSeoForRequest(
  rawPathname: string,
  db: DbClient,
  isNotFound: boolean
): Promise<ResolvedPageSeo> {
  const ctx = await loadStudioSeoContext(db);
  const normalized = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : '/';

  if (isNotFound) {
    return {
      title: `Page Not Found (404) — ${ctx.brandName}`,
      description: `The requested page could not be found on ${ctx.brandName}.`,
      ogTitle: `Page Not Found — ${ctx.brandName}`,
      ogDescription: `Explore ${ctx.brandName} wedding stories, packages, and booking.`,
      ogImageUrl: '',
      ogType: 'website',
      twitterCardType: 'summary',
      canonicalPath: null,
      noindex: true,
      siteName: ctx.brandName,
      gscVerificationCode: ctx.gscVerificationCode,
      jsonLdBlocks: [],
    };
  }

  if (isNoIndexPath(normalized)) {
    const label = normalized.startsWith('/admin')
      ? 'Studio Admin'
      : normalized.startsWith('/client') || normalized.startsWith('/gallery')
        ? 'Client Proofing Gallery'
        : 'Order & Checkout';
    return {
      title: `${label} — ${ctx.brandName}`,
      description: `Private ${label.toLowerCase()} portal for ${ctx.brandName}.`,
      ogTitle: `${label} — ${ctx.brandName}`,
      ogDescription: `Private ${label.toLowerCase()} portal for ${ctx.brandName}.`,
      ogImageUrl: '',
      ogType: 'website',
      twitterCardType: 'summary',
      canonicalPath: null,
      noindex: true,
      siteName: ctx.brandName,
      gscVerificationCode: ctx.gscVerificationCode,
      jsonLdBlocks: [],
    };
  }

  // 1. Dynamic Journal / Blog Post (/journal/:slug)
  const journalMatch = normalized.match(/^\/journal\/([^/]+)$/);
  if (journalMatch) {
    const slug = safeDecodeSegment(journalMatch[1]);
    const post = slug
      ? await db.queryOne<Record<string, unknown>>(
          `SELECT title, title_bn, excerpt, content_html, meta_title, meta_description,
                  og_image_url, cover_image_url, author_name, published_at, updated_at, created_at
           FROM blog_posts
           WHERE slug = ? AND is_published = 1
           LIMIT 1`,
          [slug]
        )
      : null;

    if (post) {
      const rawTitle = String(post.title || 'Journal Article').trim();
      const title = String(post.meta_title || '').trim() || `${rawTitle} — ${ctx.brandName} Journal`;
      const desc = truncateText(
        String(post.meta_description || post.excerpt || stripHtmlTags(String(post.content_html || ''))),
        160
      );
      const cover = String(post.og_image_url || post.cover_image_url || ctx.defaultOgImage || '').trim();
      const coverAbs = resolveCanonicalAbsoluteUrl(cover);
      const canonicalPath = `/journal/${encodeURIComponent(slug!)}`;
      const origin = getCanonicalSiteUrl();
      const canonicalFull = `${origin}${canonicalPath}`;
      const datePublished = toIsoDate(post.published_at || post.created_at);
      const dateModified = toIsoDate(post.updated_at || post.published_at || post.created_at);
      const logoAbs = resolveCanonicalAbsoluteUrl(ctx.logoUrl);

      const articleSchema: Record<string, unknown> = {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: rawTitle,
        description: desc,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonicalFull,
        },
        author: {
          '@type': 'Person',
          name: String(post.author_name || `${ctx.brandName} Editorial`).trim(),
        },
        publisher: {
          '@type': 'Organization',
          name: ctx.brandName,
          ...(logoAbs ? { logo: { '@type': 'ImageObject', url: logoAbs } } : {}),
        },
      };
      if (coverAbs) articleSchema.image = [coverAbs];
      if (datePublished) articleSchema.datePublished = datePublished;
      if (dateModified) articleSchema.dateModified = dateModified;

      return {
        title,
        description: desc,
        ogTitle: title,
        ogDescription: desc,
        ogImageUrl: cover,
        ogType: 'article',
        twitterCardType: 'summary_large_image',
        canonicalPath,
        noindex: false,
        siteName: ctx.brandName,
        gscVerificationCode: ctx.gscVerificationCode,
        jsonLdBlocks: [
          articleSchema,
          buildBreadcrumbJsonLd([
            { name: 'Home', path: '/' },
            { name: 'Journal', path: '/journal' },
            { name: rawTitle, path: canonicalPath },
          ]),
        ],
      };
    }
  }

  // 2. Dynamic Album & Sub-Album Pages (/story/:slug, /story/:slug/:subSlug, /stories/:slug, /portfolio/:slug)
  const storyMatch =
    normalized.match(/^\/story\/([^/]+)(?:\/([^/]+))?$/) ||
    normalized.match(/^\/(?:stories|portfolio)\/([^/]+)$/);

  if (storyMatch) {
    const primarySlug = safeDecodeSegment(storyMatch[1]);
    const subSlug = storyMatch[2] ? safeDecodeSegment(storyMatch[2]) : null;

    if (primarySlug) {
      const parentAlbum = await db.queryOne<{
        id: number;
        slug: string;
        title: string;
        title_bn: string;
        description: string;
        location: string;
        event_date: string;
        cover_image_id: number | null;
        is_published: number;
      }>(
        `SELECT id, slug, title, title_bn, description, location, event_date, cover_image_id, is_published
         FROM albums
         WHERE slug = ?
         LIMIT 1`,
        [primarySlug]
      );

      if (parentAlbum) {
        let targetAlbum = parentAlbum;
        let isSubAlbum = false;

        if (subSlug) {
          const childAlbum = await db.queryOne<{
            id: number;
            slug: string;
            title: string;
            title_bn: string;
            description: string;
            location: string;
            event_date: string;
            cover_image_id: number | null;
            is_published: number;
          }>(
            `SELECT id, slug, title, title_bn, description, location, event_date, cover_image_id, is_published
             FROM albums
             WHERE slug = ? AND parent_album_id = ?
             LIMIT 1`,
            [subSlug, Number(parentAlbum.id)]
          );
          if (childAlbum) {
            targetAlbum = childAlbum;
            isSubAlbum = true;
          }
        }

        const cover =
          (await resolveAlbumCoverUrl(
            db,
            Number(targetAlbum.id),
            targetAlbum.cover_image_id !== null ? Number(targetAlbum.cover_image_id) : null
          )) || ctx.defaultOgImage;

        const albumTitle = String(targetAlbum.title || 'Wedding Story').trim();
        const parentTitle = String(parentAlbum.title || '').trim();
        const location = String(targetAlbum.location || parentAlbum.location || '').trim();
        const eventDate = String(targetAlbum.event_date || parentAlbum.event_date || '').trim();

        const title = isSubAlbum
          ? `${albumTitle} — ${parentTitle} | ${ctx.brandName}`
          : `${albumTitle}${location ? ` (${location})` : ''} — ${ctx.brandName}`;

        const rawDesc = String(targetAlbum.description || parentAlbum.description || '').trim();
        const fallbackDesc = `Explore "${albumTitle}"${isSubAlbum ? ` from ${parentTitle}` : ''}${location ? ` in ${location}` : ''}${eventDate ? ` (${eventDate})` : ''} — real wedding photography & cinematography by ${ctx.brandName}, Bangladesh.`;
        const description = truncateText(rawDesc || fallbackDesc, 160);

        const canonicalPath = isSubAlbum
          ? `/story/${encodeURIComponent(parentAlbum.slug)}/${encodeURIComponent(targetAlbum.slug)}`
          : `/story/${encodeURIComponent(parentAlbum.slug)}`;

        const isPublic = Number(parentAlbum.is_published ?? 1) === 1 && Number(targetAlbum.is_published ?? 1) === 1;

        const crumbs = isSubAlbum
          ? [
              { name: 'Home', path: '/' },
              { name: 'Stories', path: '/stories' },
              { name: parentTitle, path: `/story/${encodeURIComponent(parentAlbum.slug)}` },
              { name: albumTitle, path: canonicalPath },
            ]
          : [
              { name: 'Home', path: '/' },
              { name: 'Stories', path: '/stories' },
              { name: albumTitle, path: canonicalPath },
            ];

        return {
          title,
          description,
          ogTitle: title,
          ogDescription: description,
          ogImageUrl: cover,
          ogType: 'website',
          twitterCardType: 'summary_large_image',
          canonicalPath: isPublic ? canonicalPath : null,
          noindex: !isPublic,
          siteName: ctx.brandName,
          gscVerificationCode: ctx.gscVerificationCode,
          jsonLdBlocks: isPublic ? [buildBreadcrumbJsonLd(crumbs)] : [],
        };
      }

      // Fallback to legacy `stories` table if matched there
      const legacyStory = await db.queryOne<{
        slug: string;
        title: string;
        location: string;
        excerpt: string;
        cover_image: string;
      }>(
        'SELECT slug, title, location, excerpt, cover_image FROM stories WHERE slug = ? LIMIT 1',
        [primarySlug]
      );
      if (legacyStory) {
        const storyTitle = String(legacyStory.title || 'Wedding Story').trim();
        const title = `${storyTitle} — ${ctx.brandName}`;
        const description = truncateText(
          String(legacyStory.excerpt || `Real wedding story "${storyTitle}" by ${ctx.brandName}.`),
          160
        );
        const canonicalPath = `/story/${encodeURIComponent(legacyStory.slug)}`;
        return {
          title,
          description,
          ogTitle: title,
          ogDescription: description,
          ogImageUrl: String(legacyStory.cover_image || ctx.defaultOgImage || ''),
          ogType: 'website',
          twitterCardType: 'summary_large_image',
          canonicalPath,
          noindex: false,
          siteName: ctx.brandName,
          gscVerificationCode: ctx.gscVerificationCode,
          jsonLdBlocks: [
            buildBreadcrumbJsonLd([
              { name: 'Home', path: '/' },
              { name: 'Stories', path: '/stories' },
              { name: storyTitle, path: canonicalPath },
            ]),
          ],
        };
      }
    }
  }

  // 3. Static Public Routes (including /packages/wedding and /packages/outdoor with unique meta & covers)
  const exactRow = await db.queryOne<Record<string, unknown>>(
    'SELECT * FROM seo_meta WHERE page_path = ? LIMIT 1',
    [normalized]
  );

  const prices =
    normalized === '/' ||
    normalized === '/why-us' ||
    normalized === '/packages' ||
    normalized === '/packages/wedding' ||
    normalized === '/packages/outdoor'
      ? await loadPackagePriceSummary(db)
      : {
          minByCategory: new Map<string, number>(),
          maxByCategory: new Map<string, number>(),
          bySlug: new Map<string, { price_numeric: number; price_display: string }>(),
          allMin: null,
          allMax: null,
        };

  const defaults = STATIC_ROUTE_DEFAULTS[normalized] || STATIC_ROUTE_DEFAULTS['/'];

  let title = String(exactRow?.meta_title || '').trim() || defaults.title;
  let description = String(exactRow?.meta_description || '').trim() || defaults.description;
  let ogImageUrl = String(exactRow?.og_image_url || '').trim();

  // Enrich package category pages (/packages/wedding and /packages/outdoor) with unique live data & cover image
  if (normalized === '/packages/wedding') {
    const minP = prices.minByCategory.get('wedding');
    const maxP = prices.maxByCategory.get('wedding');
    if (!exactRow?.meta_description && minP && maxP) {
      description = truncateText(
        `Explore ${ctx.brandName} Wedding Photography & Cinematography packages (${formatBdtPrice(minP)} – ${formatBdtPrice(maxP)}). Premium, Sonaton & Muslim coverage across Bangladesh.`,
        160
      );
    }
    if (!ogImageUrl) ogImageUrl = ctx.pkgCoverWedding || ctx.defaultOgImage;
  } else if (normalized === '/packages/outdoor') {
    const minP = prices.minByCategory.get('outdoor');
    const maxP = prices.maxByCategory.get('outdoor');
    if (!exactRow?.meta_description && minP && maxP) {
      description = truncateText(
        `Discover ${ctx.brandName} Outdoor, Pre-Wedding & Post-Wedding shoot packages (${formatBdtPrice(minP)} – ${formatBdtPrice(maxP)}) in Sreemangal, Sylhet & nationwide.`,
        160
      );
    }
    if (!ogImageUrl) ogImageUrl = ctx.pkgCoverOutdoor || ctx.defaultOgImage;
  } else if (!ogImageUrl) {
    ogImageUrl = ctx.defaultOgImage;
  }

  const ogTitle = String(exactRow?.og_title || '').trim() || title;
  const ogDescription = String(exactRow?.og_description || '').trim() || description;
  const twitterCardType: 'summary_large_image' | 'summary' =
    exactRow?.twitter_card_type === 'summary' ? 'summary' : 'summary_large_image';

  // Build route-specific JSON-LD structured data (real DB data only!)
  const jsonLdBlocks: Array<Record<string, unknown>> = [];

  if (normalized === '/') {
    const ogImgAbs = resolveCanonicalAbsoluteUrl(ogImageUrl);
    jsonLdBlocks.push(buildLocalBusinessJsonLd(ctx, description, ogImgAbs, prices));
    const faqLd = await buildLiveFaqJsonLd(db, prices, ctx.phone);
    if (faqLd) jsonLdBlocks.push(faqLd);
  } else if (normalized === '/why-us') {
    const faqLd = await buildLiveFaqJsonLd(db, prices, ctx.phone);
    if (faqLd) jsonLdBlocks.push(faqLd);
    jsonLdBlocks.push(
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: defaults.breadcrumbLabel, path: normalized },
      ])
    );
  } else if (normalized === '/packages/wedding' || normalized === '/packages/outdoor') {
    jsonLdBlocks.push(
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Packages', path: '/packages' },
        { name: defaults.breadcrumbLabel, path: normalized },
      ])
    );
  } else {
    jsonLdBlocks.push(
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: defaults.breadcrumbLabel, path: normalized },
      ])
    );
  }

  return {
    title,
    description,
    ogTitle,
    ogDescription,
    ogImageUrl,
    ogType: 'website',
    twitterCardType,
    canonicalPath: normalized,
    noindex: false,
    siteName: ctx.brandName,
    gscVerificationCode: ctx.gscVerificationCode,
    jsonLdBlocks,
  };
}

export function injectSeoIntoHtml(html: string, seo: ResolvedPageSeo): string {
  const origin = getCanonicalSiteUrl();
  const canonicalUrl = seo.canonicalPath
    ? seo.canonicalPath === '/'
      ? `${origin}/`
      : `${origin}${seo.canonicalPath}`
    : '';
  const ogImageAbs = resolveCanonicalAbsoluteUrl(seo.ogImageUrl);

  const safeTitle = escapeHtmlAttr(seo.title);
  const safeDesc = escapeHtmlAttr(seo.description);
  const safeSiteName = escapeHtmlAttr(seo.siteName);
  const safeOgTitle = escapeHtmlAttr(seo.ogTitle || seo.title);
  const safeOgDesc = escapeHtmlAttr(seo.ogDescription || seo.description);
  const safeOgType = escapeHtmlAttr(seo.ogType || 'website');
  const safeOgImg = escapeHtmlAttr(ogImageAbs);
  const safeCard = escapeHtmlAttr(seo.twitterCardType || 'summary_large_image');
  const safeCanonical = escapeHtmlAttr(canonicalUrl);
  const safeGsc = escapeHtmlAttr(seo.gscVerificationCode);

  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = out.replace(/<meta\s+name="description"[^>]*>/gi, '');
  out = out.replace(/<meta\s+name="robots"[^>]*>/gi, '');
  out = out.replace(/<link\s+rel="canonical"[^>]*>/gi, '');
  out = out.replace(/<meta\s+property="og:[^"]+"[^>]*>/gi, '');
  out = out.replace(/<meta\s+name="twitter:[^"]+"[^>]*>/gi, '');
  out = out.replace(/<meta\s+name="google-site-verification"[^>]*>/gi, '');
  out = out.replace(/<script\s+type="application\/ld\+json"[^>]*data-pk-jsonld="ssr"[^>]*>[\s\S]*?<\/script>/gi, '');

  const tags: string[] = [
    `<meta name="description" content="${safeDesc}" />`,
    seo.noindex
      ? `<meta name="robots" content="noindex, nofollow" />`
      : `<meta name="robots" content="index, follow" />`,
    safeCanonical ? `<link rel="canonical" href="${safeCanonical}" />` : '',
    safeGsc ? `<meta name="google-site-verification" content="${safeGsc}" />` : '',
    `<meta property="og:site_name" content="${safeSiteName}" />`,
    `<meta property="og:type" content="${safeOgType}" />`,
    `<meta property="og:title" content="${safeOgTitle}" />`,
    `<meta property="og:description" content="${safeOgDesc}" />`,
    safeCanonical ? `<meta property="og:url" content="${safeCanonical}" />` : '',
    safeOgImg ? `<meta property="og:image" content="${safeOgImg}" />` : '',
    `<meta name="twitter:card" content="${safeCard}" />`,
    `<meta name="twitter:title" content="${safeOgTitle}" />`,
    `<meta name="twitter:description" content="${safeOgDesc}" />`,
    safeOgImg ? `<meta name="twitter:image" content="${safeOgImg}" />` : '',
    ...seo.jsonLdBlocks.map(
      (schema) =>
        `<script type="application/ld+json" data-pk-jsonld="ssr">${serializeJsonLd(schema)}</script>`
    ),
  ].filter(Boolean);

  out = out.replace(/<\/head>/i, `    ${tags.join('\n    ')}\n  </head>`);
  return out;
}
