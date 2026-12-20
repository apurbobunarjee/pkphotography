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

function toAbsoluteUrl(urlOrPath: string): string {
  const trimmed = (urlOrPath || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${window.location.origin}${trimmed}`;
  return `${window.location.origin}/${trimmed}`;
}

function buildBreadcrumbSchema(pathname: string): Record<string, unknown> | null {
  if (pathname === '/' || pathname.startsWith('/admin') || pathname.startsWith('/client')) {
    return null;
  }
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return null;
  const items: Array<Record<string, unknown>> = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'Home',
      item: `${window.location.origin}/`,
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
      item: `${window.location.origin}${acc}`,
    });
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items,
  };
}

function buildFaqSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'Where is PK Photography based and do you travel across Bangladesh?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'PK Photography is based in Sreemangal, Moulvibazar (Sylhet Division) and documents weddings, receptions, and pre/post-wedding shoots across Sylhet, Dhaka, Chattogram, and nationwide.',
        },
      },
      {
        '@type': 'Question',
        name: 'How early should we book our wedding date?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Peak winter wedding dates (November through February) typically reserve 4 to 8 months in advance. Couples can check live availability directly on our Book Us calendar.',
        },
      },
      {
        '@type': 'Question',
        name: 'Do you provide both wedding photography and 4K cinematography?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Yes. Every flagship package includes senior candid & editorial photographers alongside 4K gimbal cinematographers, color-graded photo galleries, and heirloom photobooks.',
        },
      },
    ],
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

  // Clear route-specific SEO override on navigation and load route SEO meta from DB (no-store)
  useEffect(() => {
    setOverrideSeo(null);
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
    const defaultTitle = `${brandName} (${settings.brand_name_bn || BRAND.nameBn}) — Wedding Photography & Cinematography`;
    const defaultDesc =
      'Luxury wedding photography and 4K cinematography brand based in Sreemangal, Bangladesh. Others capture images, we capture emotions.';

    const title = overrideSeo?.title || routeMeta?.metaTitle || defaultTitle;
    const description = overrideSeo?.description || routeMeta?.metaDescription || defaultDesc;
    const ogTitle = overrideSeo?.ogTitle || routeMeta?.ogTitle || title;
    const ogDesc = overrideSeo?.ogDescription || routeMeta?.ogDescription || description;
    const ogImg = toAbsoluteUrl(overrideSeo?.ogImageUrl || routeMeta?.ogImageUrl || '');
    const twitterCard = overrideSeo?.twitterCard || routeMeta?.twitterCardType || 'summary_large_image';
    const canonicalUrl = `${window.location.origin}${location.pathname}`;

    document.title = title;
    upsertMeta('name', 'description', description);
    upsertMeta('property', 'og:type', overrideSeo?.ogType || 'website');
    upsertMeta('property', 'og:site_name', brandName);
    upsertMeta('property', 'og:title', ogTitle);
    upsertMeta('property', 'og:description', ogDesc);
    upsertMeta('property', 'og:url', canonicalUrl);
    if (ogImg) upsertMeta('property', 'og:image', ogImg);
    upsertMeta('name', 'twitter:card', twitterCard);
    upsertMeta('name', 'twitter:title', ogTitle);
    upsertMeta('name', 'twitter:description', ogDesc);
    if (ogImg) upsertMeta('name', 'twitter:image', ogImg);
    upsertLink('canonical', canonicalUrl);

    if (settings.favicon_url) {
      upsertLink('icon', settings.favicon_url);
    }
    if (settings.gsc_verification_code) {
      upsertMeta('name', 'google-site-verification', settings.gsc_verification_code);
    }

    // Build JSON-LD Graph
    const schemas: Array<Record<string, unknown>> = [
      {
        '@context': 'https://schema.org',
        '@type': 'LocalBusiness',
        '@id': `${window.location.origin}/#localbusiness`,
        name: brandName,
        alternateName: settings.brand_name_bn || BRAND.nameBn,
        description: defaultDesc,
        url: window.location.origin,
        telephone: settings.phone || BRAND.phoneDisplay,
        email: settings.email || 'hello@pkphotography.com',
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Sreemangal',
          addressRegion: 'Moulvibazar, Sylhet',
          addressCountry: 'BD',
          streetAddress: settings.address || 'Sreemangal, Moulvibazar, Bangladesh',
        },
        sameAs: getActiveSocialLinks(settings, brandName).map((item) => item.url),
      },
    ];

    const breadcrumb = buildBreadcrumbSchema(location.pathname);
    if (breadcrumb) schemas.push(breadcrumb);
    if (location.pathname === '/why-us') schemas.push(buildFaqSchema());
    if (overrideSeo?.jsonLd) {
      if (Array.isArray(overrideSeo.jsonLd)) schemas.push(...overrideSeo.jsonLd);
      else schemas.push(overrideSeo.jsonLd);
    }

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
