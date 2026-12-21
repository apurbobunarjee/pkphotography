import { BRAND } from '../data/brand';
import type { SiteSettingsMap } from '../types/cms';

export type SocialPlatformKey =
  | 'facebook'
  | 'instagram'
  | 'linkedin'
  | 'flickr'
  | 'whatsapp'
  | 'youtube'
  | 'tiktok';

export interface ActiveSocialLink {
  key: SocialPlatformKey;
  label: string;
  url: string;
  ariaLabel: string;
}

export function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.3 0-1.1-.1-2-.1-2 0-3.4 1.2-3.4 3.5V11H8.5v3H11v7h2.5Z" />
    </svg>
  );
}

export function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12 2.2c3.2 0 3.6 0 4.8.1 1.2.1 1.8.2 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.2.4.4 1.1.4 2.2.1 1.3.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 1.2-.2 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.2-1.1.4-2.2.4-1.3.1-1.6.1-4.8.1s-3.6 0-4.8-.1c-1.2-.1-1.8-.2-2.2-.4-.6-.2-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.2-.4-.4-1.1-.4-2.2-.1-1.3-.1-1.6-.1-4.8s0-3.6.1-4.8c.1-1.2.2-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.2 1.1-.4 2.2-.4 1.2-.1 1.6-.1 4.8-.1ZM12 0C8.7 0 8.3 0 7.1.1 5.8.1 4.9.3 4.2.6c-.8.3-1.4.7-2.1 1.4C1.4 2.7 1 3.3.7 4.1.4 4.9.2 5.7.1 7 .1 8.3 0 8.7 0 12s0 3.7.1 4.9c.1 1.3.3 2.1.6 2.9.3.8.7 1.4 1.4 2.1.7.7 1.3 1.1 2.1 1.4.8.3 1.6.5 2.9.6 1.2.1 1.6.1 4.9.1s3.7 0 4.9-.1c1.3-.1 2.1-.3 2.9-.6.8-.3 1.4-.7 2.1-1.4.7-.7 1.1-1.3 1.4-2.1.3-.8.5-1.6.6-2.9.1-1.2.1-1.6.1-4.9s0-3.7-.1-4.9c-.1-1.3-.3-2.1-.6-2.9-.3-.8-.7-1.4-1.4-2.1-.7-.7-1.3-1.1-2.1-1.4-.8-.3-1.6-.5-2.9-.6C15.7 0 15.3 0 12 0Zm0 5.8a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4Zm0 10.2a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm7.9-10.4a1.45 1.45 0 1 1-2.9 0 1.45 1.45 0 0 1 2.9 0Z" />
    </svg>
  );
}

export function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M19.5 3h-15A1.5 1.5 0 0 0 3 4.5v15A1.5 1.5 0 0 0 4.5 21h15a1.5 1.5 0 0 0 1.5-1.5v-15A1.5 1.5 0 0 0 19.5 3ZM8.34 18.34H5.67V9.75h2.67v8.59ZM7 8.58a1.55 1.55 0 1 1 0-3.1 1.55 1.55 0 0 1 0 3.1Zm11.34 9.76h-2.66v-4.18c0-1-.02-2.28-1.39-2.28-1.39 0-1.6 1.09-1.6 2.21v4.25h-2.67V9.75h2.56v1.17h.04c.36-.67 1.23-1.39 2.53-1.39 2.7 0 3.19 1.78 3.19 4.09v4.72Z" />
    </svg>
  );
}

export function FlickrIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <circle cx="7.4" cy="12" r="4.1" />
      <circle cx="16.6" cy="12" r="4.1" />
    </svg>
  );
}

export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.87 9.87 0 0 0 4.74 1.2h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm5.78 14.08c-.24.68-1.42 1.3-1.95 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.91-1.26-4.8-4.18-4.95-4.38-.14-.19-1.18-1.57-1.18-3s.75-2.13 1.01-2.42c.27-.29.58-.36.77-.36.2 0 .39 0 .56.01.18.01.42-.07.66.5.24.58.82 2.01.9 2.16.07.15.12.32.02.51-.1.19-.14.31-.29.48-.14.17-.31.38-.44.51-.14.15-.3.31-.13.6.17.29.75 1.24 1.62 2.01 1.11.99 2.05 1.3 2.34 1.44.29.15.46.12.63-.07.17-.19.73-.85.92-1.14.19-.29.39-.24.65-.15.27.1 1.69.8 1.98.94.29.15.48.22.56.34.07.12.07.7-.17 1.38Z" />
    </svg>
  );
}

export function YouTubeIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8c1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15.2V8.8L15.5 12Z" />
    </svg>
  );
}

export function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298 0 .594.047.88.14V9.4a6.33 6.33 0 0 0-.88-.06A6.34 6.34 0 0 0 3.15 15.7a6.34 6.34 0 0 0 10.86 4.43 6.27 6.27 0 0 0 1.81-4.44V8.87a8.16 8.16 0 0 0 4.77 1.52V6.94a4.85 4.85 0 0 1-1-.25Z" />
    </svg>
  );
}

export function SocialPlatformIcon({
  platform,
  className,
}: {
  platform: SocialPlatformKey;
  className?: string;
}) {
  switch (platform) {
    case 'facebook':
      return <FacebookIcon className={className} />;
    case 'instagram':
      return <InstagramIcon className={className} />;
    case 'linkedin':
      return <LinkedInIcon className={className} />;
    case 'flickr':
      return <FlickrIcon className={className} />;
    case 'whatsapp':
      return <WhatsAppIcon className={className} />;
    case 'youtube':
      return <YouTubeIcon className={className} />;
    case 'tiktok':
      return <TikTokIcon className={className} />;
  }
}

export function normalizeSafeHttpUrl(raw: string | undefined | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function normalizeWhatsAppSocialUrl(raw: string | undefined | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return normalizeSafeHttpUrl(trimmed);
  }
  const digitsOnly = trimmed.replace(/[^\d]/g, '');
  if (digitsOnly.length < 7 || digitsOnly.length > 15) return '';
  const normalizedDigits =
    digitsOnly.length === 11 && digitsOnly.startsWith('01')
      ? `88${digitsOnly}`
      : digitsOnly;
  return `https://wa.me/${normalizedDigits}`;
}

export function normalizeTikTokSocialUrl(raw: string | undefined | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const candidate = /^(?:www\.|vm\.|vt\.|m\.)?tiktok\.com(?:\/|$)/i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== 'tiktok.com' && !host.endsWith('.tiktok.com')) {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function getActiveSocialLinks(
  settings: SiteSettingsMap,
  brandName?: string
): ActiveSocialLink[] {
  const displayBrand = (brandName || settings.brand_name || BRAND.nameEn).trim() || BRAND.nameEn;
  const hasLoadedSettings = Object.keys(settings).length > 0;

  const rawFacebook = hasLoadedSettings
    ? settings.facebook_url ?? ''
    : BRAND.socials.facebook;
  const rawInstagram = hasLoadedSettings
    ? settings.instagram_url ?? ''
    : BRAND.socials.instagram;
  const rawLinkedIn = settings.linkedin_url ?? '';
  const rawFlickr = settings.flickr_url ?? '';
  // Respect explicit whatsapp_url (blank hides icon once loaded); fall back to whatsapp_number if key is absent, or BRAND.socials.whatsapp before settings load
  const rawWhatsApp = hasLoadedSettings
    ? 'whatsapp_url' in settings
      ? settings.whatsapp_url ?? ''
      : settings.whatsapp_number ?? ''
    : BRAND.socials.whatsapp;
  const rawYouTube = hasLoadedSettings
    ? settings.youtube_url ?? ''
    : BRAND.socials.youtube;
  const rawTikTok = settings.tiktok_url ?? '';

  const candidates: Array<{
    key: SocialPlatformKey;
    label: string;
    url: string;
  }> = [
    { key: 'facebook', label: 'Facebook', url: normalizeSafeHttpUrl(rawFacebook) },
    { key: 'instagram', label: 'Instagram', url: normalizeSafeHttpUrl(rawInstagram) },
    { key: 'linkedin', label: 'LinkedIn', url: normalizeSafeHttpUrl(rawLinkedIn) },
    { key: 'flickr', label: 'Flickr', url: normalizeSafeHttpUrl(rawFlickr) },
    { key: 'whatsapp', label: 'WhatsApp', url: normalizeWhatsAppSocialUrl(rawWhatsApp) },
    { key: 'youtube', label: 'YouTube', url: normalizeSafeHttpUrl(rawYouTube) },
    { key: 'tiktok', label: 'TikTok', url: normalizeTikTokSocialUrl(rawTikTok) },
  ];

  return candidates
    .filter((item) => Boolean(item.url))
    .map((item) => ({
      ...item,
      ariaLabel: `${displayBrand} on ${item.label}`,
    }));
}

export function SocialLinks({
  settings,
  brandName,
  className,
  bare = false,
  platforms,
}: {
  settings: SiteSettingsMap;
  brandName?: string;
  className?: string;
  bare?: boolean;
  platforms?: SocialPlatformKey[];
}) {
  const allItems = getActiveSocialLinks(settings, brandName);
  const items = platforms
    ? platforms
        .map((key) => allItems.find((item) => item.key === key))
        .filter((item): item is ActiveSocialLink => Boolean(item))
    : allItems;
  if (items.length === 0) return null;

  const anchors = items.map((item) => (
    <a
      key={item.key}
      href={item.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={item.ariaLabel}
      title={item.label}
    >
      <SocialPlatformIcon platform={item.key} />
    </a>
  ));

  if (bare) {
    return <>{anchors}</>;
  }

  return <div className={className}>{anchors}</div>;
}
