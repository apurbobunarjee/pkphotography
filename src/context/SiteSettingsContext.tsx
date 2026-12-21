import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router-dom';
import { getActiveSocialLinks } from '../components/SocialLinks';
import { BRAND } from '../data/brand';
import type { ContentBlockMap, SeoMetaRecord, SiteSettingsMap } from '../types/cms';

export interface SeoOverrideInput {
  title?: string;
  description?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  ogType?: 'website' | 'article';
  twitterCard?: 'summary_large_image' | 'summary';
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

interface SiteSettingsContextValue {
  settings: SiteSettingsMap;
  contentBlocks: ContentBlockMap;
  getBlock: (key: string, fallback: string, lang?: 'en' | 'bn') => string;
  rightClickProtection: boolean;
  downloadProtection: boolean;
  refreshSettings: () => Promise<void>;
  refreshContentBlocks: () => Promise<void>;
  setPageSeoOverride: (override: SeoOverrideInput | null) => void;
}

const SiteSettingsContext = createContext<SiteSettingsContextValue | null>(null);

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (!content) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertLink(rel: string, href: string): void {
  if (!href) return;
  let el = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

const CANONICAL_SITE_ORIGIN = 'https://pkphotographybd.com';

function getRouteDefaultTitle(
  pathname: string,
  brandName: string,
  brandNameBn: string
): string {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';
  if (normalized === '/') {
    return `${brandName} (${brandNameBn}) — Wedding Photography & Cinematography`;
  }
  if (normalized === '/portfolio') return `Portfolio — ${brandName}`;
  if (normalized === '/stories') return `Wedding Stories — ${brandName}`;
  if (normalized.startsWith('/story/')) return `Wedding Story — ${brandName}`;
  if (normalized === '/packages') return `Wedding & Outdoor Packages — ${brandName}`;
  if (normalized === '/packages/wedding') return `Wedding Packages — ${brandName}`;
  if (normalized === '/packages/outdoor') return `Outdoor & Pre-Wedding Packages — ${brandName}`;
  if (normalized === '/store') return `Fine Art Print & Digital Store — ${brandName}`;
  if (normalized === '/checkout') return `Checkout — ${brandName}`;
  if (normalized.startsWith('/order/')) return `Order Confirmation — ${brandName}`;
  if (normalized === '/journal') return `Journal & Wedding Guides — ${brandName}`;
  if (normalized.startsWith('/journal/')) return `Journal Article — ${brandName}`;
  if (normalized === '/about') return `About Us — ${brandName}`;
  if (normalized === '/why-us') return `Why Us & FAQs — ${brandName}`;
  if (normalized === '/book') return `Book Your Date — ${brandName}`;
  if (normalized === '/career') return `Careers — ${brandName}`;
  if (normalized === '/admin/login') return `Admin Sign In — ${brandName}`;
  if (normalized === '/admin' || normalized.startsWith('/admin/')) {
    return `Studio Admin — ${brandName}`;
  }
  if (normalized.startsWith('/client/')) return `Client Gallery — ${brandName}`;
  return `${brandName} — Wedding Photography & Cinematography`;
}

function toAbsoluteUrl(urlOrPath: string): string {
  const trimmed = (urlOrPath || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${CANONICAL_SITE_ORIGIN}${trimmed}`;
  return `${CANONICAL_SITE_ORIGIN}/${trimmed}`;
}

function buildBreadcrumbSchema(pathname: string): Record<string, unknown> | null {
  if (
    pathname === '/' ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/client') ||
    pathname.startsWith('/gallery') ||
    pathname.startsWith('/order') ||
    pathname === '/checkout'
  ) {
    return null;
  }
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  const items: Array<Record<string, unknown>> = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Home',
      item: `${CANONICAL_SITE_ORIGIN}/`,
    },
  ];
  let acc = '';
  segments.forEach((seg, idx) => {
    acc += `/${seg}`;
    const pretty = seg
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
    items.push({
      '@type': 'ListItem',
      position: idx + 2,
      name: pretty,
      item: `${CANONICAL_SITE_ORIGIN}${acc}`,
    });
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items,
  };
}

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [settings, setSettings] = useState<SiteSettingsMap>({});
  const [contentBlocks, setContentBlocks] = useState<ContentBlockMap>({});
  const [routeMeta, setRouteMeta] = useState<SeoMetaRecord | null>(null);
  const [overrideSeo, setOverrideSeo] = useState<SeoOverrideInput | null>(null);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await fetch('/api/public/site-settings', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data?.settings) {
        setSettings(data.settings);
      }
    } catch {
      // keep existing settings gracefully
    }
  }, []);

  const refreshContentBlocks = useCallback(async () => {
    try {
      const res = await fetch('/api/content-blocks', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && data?.map && typeof data.map === 'object') {
        setContentBlocks(data.map as ContentBlockMap);
      }
    } catch {
      // keep existing blocks gracefully; fallbacks ensure zero blank sections
    }
  }, []);

  const getBlock = useCallback(
    (key: string, fallback: string, lang: 'en' | 'bn' = 'en'): string => {
      const entry = contentBlocks[key];
      if (!entry) return fallback;
      const primary = lang === 'bn' ? entry.valueBn : entry.valueEn;
      const secondary = lang === 'bn' ? entry.valueEn : entry.valueBn;
      if (primary && primary.trim()) return primary;
      if (secondary && secondary.trim()) return secondary;
      return fallback;
    },
    [contentBlocks]
  );

  useEffect(() => {
    void refreshSettings();
    void refreshContentBlocks();
  }, [refreshSettings, refreshContentBlocks]);

  // Clear route-specific SEO override & stale routeMeta on navigation, then load route SEO meta from DB (no-store)
  useEffect(() => {
    setOverrideSeo(null);
    setRouteMeta(null);
    if (location.pathname.startsWith('/admin')) return;
    let cancelled = false;
    fetch(`/api/seo/meta?path=${encodeURIComponent(location.pathname)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setRouteMeta(data?.meta ?? null);
      })
      .catch(() => {
        if (!cancelled) setRouteMeta(null);
      });
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  const rightClickProtection = settings.right_click_protection === 'true';
  const downloadProtection = settings.download_protection === 'true';

  // Global Image Protection Listener (public pages only — never blocks /admin!)
  useEffect(() => {
    if (!rightClickProtection && !downloadProtection) return;
    if (location.pathname.startsWith('/admin')) return;

    const handleContextMenu = (e: MouseEvent) => {
      if (!rightClickProtection) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'IMG' || target.closest('[data-protected-media="true"]'))) {
        e.preventDefault();
      }
    };

    const handleDragStart = (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'IMG') {
        e.preventDefault();
      }
    };

    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('dragstart', handleDragStart);
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('dragstart', handleDragStart);
    };
  }, [rightClickProtection, downloadProtection, location.pathname]);

  // Dynamic <title>, OpenGraph, Twitter, Canonical, Favicon & JSON-LD injection
  useEffect(() => {
    const brandName = settings.brand_name || BRAND.nameEn;
    const brandNameBn = settings.brand_name_bn || BRAND.nameBn;
    const defaultTitle = getRouteDefaultTitle(location.pathname, brandName, brandNameBn);
    const defaultDesc =
      'Luxury wedding photography and 4K cinematography brand based in Sreemangal, Bangladesh. Others capture images, we capture emotions.';

    const title = overrideSeo?.title || routeMeta?.metaTitle || defaultTitle;
    const description = overrideSeo?.description || routeMeta?.metaDescription || defaultDesc;
    const ogTitle = overrideSeo?.ogTitle || routeMeta?.ogTitle || title;
    const ogDesc = overrideSeo?.ogDescription || routeMeta?.ogDescription || description;
    const ogImg = toAbsoluteUrl(overrideSeo?.ogImageUrl || routeMeta?.ogImageUrl || '');
    const twitterCard = overrideSeo?.twitterCard || routeMeta?.twitterCardType || 'summary_large_image';
    const normalizedPath =
      location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : '/';
    const isPrivatePath =
      normalizedPath === '/admin' ||
      normalizedPath.startsWith('/admin/') ||
      normalizedPath === '/client' ||
      normalizedPath.startsWith('/client/') ||
      normalizedPath === '/gallery' ||
      normalizedPath.startsWith('/gallery/') ||
      normalizedPath === '/order' ||
      normalizedPath.startsWith('/order/') ||
      normalizedPath === '/checkout' ||
      normalizedPath === '/order-success';
    const canonicalUrl = `${CANONICAL_SITE_ORIGIN}${normalizedPath}`;

    document.title = title;
    upsertMeta('name', 'description', description);
    upsertMeta('property', 'og:type', overrideSeo?.ogType || 'website');
    upsertMeta('property', 'og:site_name', brandName);
    upsertMeta('property', 'og:title', ogTitle);
    upsertMeta('property', 'og:description', ogDesc);
    if (!isPrivatePath) {
      upsertMeta('property', 'og:url', canonicalUrl);
      upsertLink('canonical', canonicalUrl);
    }
    if (ogImg) upsertMeta('property', 'og:image', ogImg);
    upsertMeta('name', 'twitter:card', twitterCard);
    upsertMeta('name', 'twitter:title', ogTitle);
    upsertMeta('name', 'twitter:description', ogDesc);
    if (ogImg) upsertMeta('name', 'twitter:image', ogImg);

    if (settings.favicon_url) {
      upsertLink('icon', settings.favicon_url);
    }
    if (settings.gsc_verification_code) {
      upsertMeta('name', 'google-site-verification', settings.gsc_verification_code);
    }

    // Preserve server-side DB-driven JSON-LD (<script data-pk-jsonld="ssr">) to avoid duplicates.
    // Only inject client-side JSON-LD fallback if no SSR structured data is present.
    const hasSsrJsonLd = Boolean(document.head.querySelector('script[data-pk-jsonld="ssr"]'));
    if (hasSsrJsonLd || isPrivatePath) return;

    const schemas: Array<Record<string, unknown>> = [];
    if (normalizedPath === '/') {
      schemas.push({
        '@context': 'https://schema.org',
        '@type': ['LocalBusiness', 'ProfessionalService'],
        '@id': `${CANONICAL_SITE_ORIGIN}/#organization`,
        name: brandName,
        alternateName: settings.brand_name_bn || BRAND.nameBn,
        description: defaultDesc,
        url: `${CANONICAL_SITE_ORIGIN}/`,
        telephone: settings.phone || BRAND.phoneDisplay,
        email: settings.email || 'contact@pkphotographybd.com',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Sreemangal',
          addressRegion: 'Moulvibazar, Sylhet',
          addressCountry: 'BD',
          streetAddress: settings.address || 'Sreemangal, Moulvibazar, Bangladesh',
        },
        sameAs: getActiveSocialLinks(settings, brandName).map((item) => item.url),
      });
    }

    const breadcrumb = buildBreadcrumbSchema(normalizedPath);
    if (breadcrumb) schemas.push(breadcrumb);
    if (overrideSeo?.jsonLd) {
      if (Array.isArray(overrideSeo.jsonLd)) schemas.push(...overrideSeo.jsonLd);
      else schemas.push(overrideSeo.jsonLd);
    }

    if (schemas.length > 0) {
      let ldScript = document.head.querySelector(
        'script[data-pk-jsonld="true"]'
      ) as HTMLScriptElement | null;
      if (!ldScript) {
        ldScript = document.createElement('script');
        ldScript.type = 'application/ld+json';
        ldScript.setAttribute('data-pk-jsonld', 'true');
        document.head.appendChild(ldScript);
      }
      ldScript.textContent = JSON.stringify(schemas.length === 1 ? schemas[0] : schemas);
    }
  }, [settings, routeMeta, overrideSeo, location.pathname]);

  // Safe GA4 & Meta Pixel injection when configured in Site Settings (public routes)
  useEffect(() => {
    if (location.pathname.startsWith('/admin')) return;
    const gaId = (settings.ga4_measurement_id || '').trim();
    if (gaId && /^G-[A-Z0-9]{4,20}$/i.test(gaId)) {
      if (!document.head.querySelector(`script[data-pk-ga4="${gaId}"]`)) {
        const s = document.createElement('script');
        s.async = true;
        s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
        s.setAttribute('data-pk-ga4', gaId);
        document.head.appendChild(s);
      }
    }
  }, [settings.ga4_measurement_id, location.pathname]);

  const value = useMemo<SiteSettingsContextValue>(
    () => ({
      settings,
      contentBlocks,
      getBlock,
      rightClickProtection,
      downloadProtection,
      refreshSettings,
      refreshContentBlocks,
      setPageSeoOverride: setOverrideSeo,
    }),
    [
      settings,
      contentBlocks,
      getBlock,
      rightClickProtection,
      downloadProtection,
      refreshSettings,
      refreshContentBlocks,
    ]
  );

  return (
    <SiteSettingsContext.Provider value={value}>{children}</SiteSettingsContext.Provider>
  );
}

export function useSiteSettings(): SiteSettingsContextValue {
  const ctx = useContext(SiteSettingsContext);
  if (!ctx) {
    throw new Error('useSiteSettings must be used within SiteSettingsProvider.');
  }
  return ctx;
}
