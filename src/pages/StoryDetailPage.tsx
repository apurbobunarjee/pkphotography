import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PhotoLightbox, type LightboxPhoto } from '../components/PhotoLightbox';
import { ResilientImage } from '../components/ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import type { PackageItem } from '../data/brand';
import type { CmsAlbum, CmsAlbumSummaryRef, CmsMediaItem } from '../types/cms';

const DEFAULT_FALLBACK_TERMS = [
  'Advance Payment: A 50% advance payment is required to confirm and reserve your event date(s). The remaining balance is due on or before the event day.',
  'Cancellation: Booking advances are non-refundable once dates are exclusively reserved for your event.',
  'Rescheduling: Date changes are accommodated subject to studio team availability with at least 14 days prior notice.',
  'Transport & Accommodation: For venues outside Sreemangal, client-arranged transport and accommodation apply for the assigned crew.',
  'Customization: Every wedding and outdoor package can be customized with additional photographers, cinematographers, drone coverage, or extra hours.',
];

interface StoryPhotoEntry extends LightboxPhoto {
  id: number | string;
  caption: string;
}

interface GroupedSubAlbumSection {
  subAlbum: CmsAlbum;
  photos: StoryPhotoEntry[];
}

function containsBengali(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

function cleanPkgPrice(raw: string): string {
  return String(raw || '')
    .replace(/^[^\d]+/, '')
    .trim();
}

function buildPackageBookUrl(pkg: PackageItem): string {
  const cleanedPrice = cleanPkgPrice(pkg.priceDisplay) || pkg.priceDisplay;
  const isOutdoor = pkg.category === 'outdoor';
  const categoryLabel = isOutdoor ? 'Outdoor' : 'Wedding Packages';
  const displayName = isOutdoor ? pkg.title : `${pkg.subCategory} — ${pkg.title}`;
  const wizardValue = isOutdoor
    ? `${pkg.title} — ${cleanedPrice}`
    : `${pkg.subCategory} — ${pkg.title} — ${cleanedPrice}`;

  const params = new URLSearchParams({
    fromPackage: '1',
    category: categoryLabel,
    packageId: String(pkg.id),
    package: wizardValue,
    displayName,
    price: cleanedPrice,
  });
  return `/book?${params.toString()}`;
}

const CAMERA_NOISE_WORDS = new Set([
  'img',
  'dsc',
  'dscn',
  'dscf',
  'pxl',
  'mvimg',
  'vid',
  'pkg',
  'pkz',
  'pk',
  'mg',
  'wa',
  'cr',
  'cr2',
  'nef',
  'arw',
  'dng',
  'raw',
  'hdr',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'copy',
  'edit',
  'edited',
  'final',
  'web',
  'hd',
  'small',
  'large',
  'thumb',
  'file',
  'scan',
  'untitled',
  'screenshot',
  'whatsapp',
  'photo',
  'image',
  'pic',
  'shot',
  'frame',
]);

function matchesFilenameStem(candidate: string, originalFilename?: string | null): boolean {
  const stem = String(originalFilename || '')
    .replace(/\.[^.]+$/, '')
    .trim()
    .toLowerCase();
  if (!stem) return false;
  const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '');
  return norm(candidate) === norm(stem);
}

/**
 * Returns true when a caption/alt string is blank, a raw camera filename/code
 * (e.g. "PKG7986", "PKG6861", "PKZ 5572", "IMG_1234", "DSC01234", "_MG_1234"),
 * a single token with digits, an alphanumeric code, or auto-generated boilerplate.
 * Only genuine human sentences/phrases (containing spaces and real words) pass.
 */
function isRawOrBoilerplateCaption(raw: string, albumTitle: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 3) return true;

  // Raw filename with media extension
  if (/\.(jpe?g|png|webp|avif|gif|heic|raw|cr2|nef|arw|dng|bmp|tiff?|mp4|mov|webm)$/i.test(trimmed)) {
    return true;
  }

  // Any single token with no spaces that contains digits (e.g. PKG7986, DSC01234, _MG_1234, IMG_1234)
  if (!/\s/.test(trimmed) && /\d/.test(trimmed)) {
    return true;
  }

  // Must read like a real human phrase: must contain whitespace and real letters (Latin or Bengali)
  if (!/\s/.test(trimmed)) return true;
  if (!/[a-zA-Z\u0980-\u09FF]/.test(trimmed)) return true;

  // Strip optional extension-like suffix before checking code patterns
  const noExt = trimmed.replace(/\.[a-z0-9]{2,5}$/i, '').trim();

  // Camera filename patterns with optional space/underscore/hyphen (e.g. "PKZ 5572", "PKG 7986", "_MG 1234", "DSC 01234", "PKZ 5572 copy")
  if (
    /^[_\-]?[a-z]{1,6}(?:[_\-\s]+[a-z]{1,3})?[_\-\s]*\d+(?:[_\-\s]*(?:\d+|copy|edit(?:ed)?|final|web|hd|raw|hdr|small|large|thumb|v\d+|\(\d+\)))*$/i.test(
      noExt
    )
  ) {
    return true;
  }

  // Camera / WhatsApp / upload default identifiers
  if (
    /^(img|dsc|dscn|dscf|pxl|mvimg|vid|photo|image|pic|whatsapp|wa|screenshot|screen\s*shot|frame|untitled|file|copy|scan)[_\-\s]*\d*([_\-\s]*\d+)*$/i.test(
      noExt
    )
  ) {
    return true;
  }

  // Pure numbers, dates, timestamps, or hex/uuid hashes
  if (/^\d{2,}(?:[_\-\s/:.]\d+)*$/.test(noExt)) return true;
  if (/^[a-f0-9_\-\s]{8,}$/i.test(noExt) && /\d/.test(noExt)) return true;

  // Auto-generated frame / photo / studio credit boilerplate
  if (/(?:—|–|-|\|)\s*frame\s*\d+$/i.test(noExt)) return true;
  if (/\bphoto(?:graph)?\s*\d+\b/i.test(noExt) && /pk\s*photography/i.test(noExt)) return true;
  if (/\bby\s+pk\s+photography\b/i.test(noExt)) return true;

  // Token-level check: reject alphanumeric codes and require real human words
  const tokens = noExt.split(/\s+/).filter(Boolean);
  let humanWordCount = 0;

  for (const token of tokens) {
    const stripped = token.replace(/^[("'“‘\[_—–\-]+|[)"'”’\].,!?;:_—–\-]+$/g, '');
    if (!stripped) continue;

    // Embedded camera/alphanumeric code token like PKG7986, _MG_1234, IMG001, A7R3 (excluding ordinals like 1st/2nd/3rd/4th)
    const isOrdinal = /^\d+(?:st|nd|rd|th)$/i.test(stripped);
    if (/[a-zA-Z]/.test(stripped) && /\d/.test(stripped) && !isOrdinal) {
      return true;
    }

    // Count genuine human words: no digits, contains real letters (Bengali or >=2 Latin letters), not camera noise
    if (!/\d/.test(stripped)) {
      const hasBengali = /[\u0980-\u09FF]/.test(stripped);
      const latinLetters = stripped.replace(/[^a-zA-Z]/g, '');
      const lower = stripped.toLowerCase();
      if (hasBengali) {
        humanWordCount += 1;
      } else if (latinLetters.length >= 2 && !CAMERA_NOISE_WORDS.has(lower)) {
        humanWordCount += 1;
      }
    }
  }

  // Must have at least 2 genuine human words so codes like "PKZ 5572", "Photo 01", "A 1234" never pass
  if (humanWordCount < 2) {
    return true;
  }

  // Identical to the album title alone
  if (albumTitle && trimmed.toLowerCase() === albumTitle.trim().toLowerCase()) {
    return true;
  }

  return false;
}

function extractRealCaption(item: CmsMediaItem, albumTitle: string): string {
  const candidates = [item.title, item.altText];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const cleaned = candidate.trim();
    if (!cleaned) continue;
    if (matchesFilenameStem(cleaned, item.originalFilename)) continue;
    if (!isRawOrBoilerplateCaption(cleaned, albumTitle)) {
      return cleaned;
    }
  }
  return '';
}

function mapMediaToStoryPhotos(items: CmsMediaItem[] | undefined, albumTitle: string): StoryPhotoEntry[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  return items
    .filter((item) => item.type !== 'video' && item.type !== 'audio')
    .map((item, index) => {
      const src = item.largeUrl || item.mediumUrl || item.thumbUrl;
      const thumb = item.thumbUrl || item.mediumUrl || src;
      const caption = extractRealCaption(item, albumTitle);
      const fallbackAlt = `${albumTitle} — photograph ${index + 1} by PK Photography`;
      return {
        id: item.id ?? `${src}-${index}`,
        src,
        thumb,
        alt: caption || fallbackAlt,
        caption,
      };
    })
    .filter((p) => Boolean(p.src));
}

function StoryPhotoFigure({
  photo,
  isFirst,
  ariaLabel,
  onOpen,
}: {
  photo: StoryPhotoEntry;
  isFirst: boolean;
  ariaLabel: string;
  onOpen: () => void;
}) {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const isPortrait = dims ? dims.h > dims.w : false;

  return (
    <figure className="m-0">
      <button
        type="button"
        onClick={onOpen}
        aria-label={ariaLabel}
        className={
          isPortrait
            ? 'flex justify-center w-full p-0 border-0 bg-transparent cursor-zoom-in group focus-visible:outline-2 focus-visible:outline-[#A97A1D]'
            : 'block w-full p-0 border-0 bg-[#F6F6F3] overflow-hidden cursor-zoom-in group focus-visible:outline-2 focus-visible:outline-[#A97A1D]'
        }
      >
        <span
          className={
            isPortrait
              ? 'inline-block max-w-full overflow-hidden bg-[#F6F6F3]'
              : 'block w-full overflow-hidden'
          }
        >
          <ResilientImage
            src={photo.src}
            alt={photo.alt}
            width={dims ? dims.w : 1600}
            height={dims ? dims.h : 1067}
            loading={isFirst ? 'eager' : 'lazy'}
            decoding="async"
            onLoad={(e) => {
              const nw = e.currentTarget.naturalWidth;
              const nh = e.currentTarget.naturalHeight;
              if (nw > 0 && nh > 0) {
                setDims((prev) => (prev && prev.w === nw && prev.h === nh ? prev : { w: nw, h: nh }));
              }
            }}
            className={
              isPortrait
                ? 'block w-auto max-w-full h-auto max-h-[86vh] sm:max-h-[88vh] mx-auto transition-transform duration-500 ease-out group-hover:scale-[1.008]'
                : 'w-full h-auto block transition-transform duration-500 ease-out group-hover:scale-[1.008]'
            }
          />
        </span>
      </button>
      {photo.caption && (
        <figcaption className="mt-3 text-center text-sm text-[#5F5F5A] leading-relaxed max-w-[64ch] mx-auto px-2">
          {photo.caption}
        </figcaption>
      )}
    </figure>
  );
}

function isOutdoorStory(album: CmsAlbum | null): boolean {
  if (!album) return false;
  const combined = `${album.categorySlug || ''} ${album.categoryName || ''} ${album.title || ''} ${album.titleBn || ''}`.toLowerCase();
  return /(outdoor|pre[-\s]?wedding|post[-\s]?wedding|tea\s*garden|tea\s*estate|sanctuary|lawachara|প্রি-ওয়েডিং|পোস্ট-ওয়েডিং|আউটডোর)/i.test(
    combined
  );
}

export function StoryDetailPage() {
  const { slug = '', subSlug = '' } = useParams<{ slug: string; subSlug?: string }>();
  const { settings, getBlock } = useSiteSettings();
  const [album, setAlbum] = useState<CmsAlbum | null>(null);
  const [parentAlbum, setParentAlbum] = useState<CmsAlbumSummaryRef | null>(null);
  const [subAlbumDetails, setSubAlbumDetails] = useState<Record<string, CmsAlbum>>({});
  const [loadingSubAlbums, setLoadingSubAlbums] = useState(false);
  const [featuredList, setFeaturedList] = useState<CmsAlbum[]>([]);
  const [allPackages, setAllPackages] = useState<PackageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  // Load live featured stories for Prev / Next navigation & live packages for bottom suggestions
  useEffect(() => {
    let active = true;

    fetch('/api/albums?featured=true', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.albums)) {
          setFeaturedList(data.albums as CmsAlbum[]);
        }
      })
      .catch(() => {
        if (active) setFeaturedList([]);
      });

    fetch('/api/packages', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.packages)) {
          setAllPackages(data.packages as PackageItem[]);
        }
      })
      .catch(() => {
        if (active) setAllPackages([]);
      });

    return () => {
      active = false;
    };
  }, []);

  // Load current story or nested sub-album 100% from live DB API
  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    setAlbum(null);
    setParentAlbum(null);
    setSubAlbumDetails({});
    setLoadingSubAlbums(false);
    setLightboxIdx(null);

    const endpoint = subSlug
      ? `/api/albums/${encodeURIComponent(slug)}/${encodeURIComponent(subSlug)}`
      : `/api/albums/${encodeURIComponent(slug)}`;

    fetch(endpoint, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then(async (data) => {
        if (!active) return;
        if (!data?.album) {
          setNotFound(true);
          return;
        }
        const loadedAlbum = data.album as CmsAlbum;
        setAlbum(loadedAlbum);
        setParentAlbum(
          (data.parentAlbum || loadedAlbum.parentAlbum || null) as CmsAlbumSummaryRef | null
        );

        // If this is a parent story with grouped sub-albums, fetch each sub-album's photos from the existing API
        const subs = Array.isArray(loadedAlbum.subAlbums) ? loadedAlbum.subAlbums : [];
        if (!subSlug && subs.length > 0) {
          setLoadingSubAlbums(true);
          const entries = await Promise.all(
            subs.map(async (sub) => {
              try {
                const subRes = await fetch(
                  `/api/albums/${encodeURIComponent(loadedAlbum.slug)}/${encodeURIComponent(sub.slug)}`,
                  { cache: 'no-store' }
                );
                if (!subRes.ok) return null;
                const subData = await subRes.json();
                return subData?.album ? ([sub.slug, subData.album as CmsAlbum] as const) : null;
              } catch {
                return null;
              }
            })
          );
          if (!active) return;
          const map: Record<string, CmsAlbum> = {};
          for (const entry of entries) {
            if (entry) map[entry[0]] = entry[1];
          }
          setSubAlbumDetails(map);
          setLoadingSubAlbums(false);
        }
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, subSlug]);

  // Prev / Next navigation across live DB featured stories
  const { prevStory, nextStory } = useMemo(() => {
    if (featuredList.length < 2) {
      return { prevStory: null, nextStory: null };
    }
    const targetSlug = parentAlbum?.slug || slug;
    const currentIdx = featuredList.findIndex((s) => s.slug === targetSlug);
    const safeIdx = currentIdx >= 0 ? currentIdx : 0;
    return {
      prevStory: featuredList[(safeIdx - 1 + featuredList.length) % featuredList.length],
      nextStory: featuredList[(safeIdx + 1) % featuredList.length],
    };
  }, [featuredList, parentAlbum, slug]);

  // Build direct photos & grouped sub-album sections + unified lightbox list
  const { directPhotos, subSections, allLightboxPhotos, sectionOffsets } = useMemo(() => {
    if (!album) {
      return {
        directPhotos: [] as StoryPhotoEntry[],
        subSections: [] as GroupedSubAlbumSection[],
        allLightboxPhotos: [] as StoryPhotoEntry[],
        sectionOffsets: new Map<string, number>(),
      };
    }

    const direct = mapMediaToStoryPhotos(album.mediaItems, album.title);
    const subs = !subSlug && Array.isArray(album.subAlbums) ? album.subAlbums : [];
    const grouped: GroupedSubAlbumSection[] = subs.map((sub) => {
      const detailed = subAlbumDetails[sub.slug] || sub;
      return {
        subAlbum: detailed,
        photos: mapMediaToStoryPhotos(detailed.mediaItems, detailed.title),
      };
    });

    const unified: StoryPhotoEntry[] = [...direct];
    const offsets = new Map<string, number>();
    for (const sec of grouped) {
      offsets.set(sec.subAlbum.slug, unified.length);
      unified.push(...sec.photos);
    }

    return {
      directPhotos: direct,
      subSections: grouped,
      allLightboxPhotos: unified,
      sectionOffsets: offsets,
    };
  }, [album, subSlug, subAlbumDetails]);

  // Cap suggested packages at 2–3 relevant packages from existing DB packages (no invented data)
  const suggestedPackages = useMemo(() => {
    if (allPackages.length === 0) return [];
    const preferCategory = isOutdoorStory(album) ? 'outdoor' : 'wedding';
    const matching = allPackages.filter((p) => p.category === preferCategory);
    const others = allPackages.filter((p) => p.category !== preferCategory);

    const sortByRelevance = (list: PackageItem[]) =>
      [...list].sort((a, b) => {
        const popDiff =
          Number(Boolean(b.isPopular || b.isFeatured)) -
          Number(Boolean(a.isPopular || a.isFeatured));
        return popDiff;
      });

    const combined = [...sortByRelevance(matching), ...sortByRelevance(others)];
    return combined.slice(0, 3);
  }, [allPackages, album]);

  // CMS Terms & Conditions (same CMS keys & defaults as PackagesPage)
  const termsHeading = getBlock('packages.terms.heading', 'Terms & Conditions');
  const termsRaw = getBlock('packages.terms.body', '').trim();
  const termsLines = useMemo(() => {
    if (!termsRaw) return DEFAULT_FALLBACK_TERMS;
    const parsed = termsRaw
      .split('\n')
      .map((line) => line.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean);
    return parsed.length > 0 ? parsed : DEFAULT_FALLBACK_TERMS;
  }, [termsRaw]);

  const brandName = settings.brand_name?.trim() || 'PK Photography';
  const ctaLine = getBlock(
    'book.page.intro',
    'Planning your wedding or celebration? Reserve your dates directly with our studio team.'
  );

  // Loading state
  if (loading) {
    return (
      <div className="pk-page-animate">
        <div className="bg-[#0b0b0b] text-white text-center py-20 sm:py-24 px-5">
          <p className="text-xs uppercase tracking-[0.24em] text-[#e8c877] font-semibold m-0 mb-3">
            Wedding Story
          </p>
          <h1 className="font-serif-en font-extrabold text-[clamp(2rem,5vw,3.4rem)] leading-tight text-white m-0">
            Loading Story…
          </h1>
          <p className="text-[#cfcaba] text-sm sm:text-base mt-3 mb-0">
            Photographed by {brandName}
          </p>
        </div>
        <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-8 py-12 space-y-6" aria-busy="true">
          <div className="aspect-[3/2] bg-[#F6F6F3] animate-pulse" />
          <div className="aspect-[3/2] bg-[#F6F6F3] animate-pulse" />
        </div>
      </div>
    );
  }

  // Not found state
  if (notFound || !album) {
    return (
      <div className="pk-page-animate">
        <div className="bg-[#0b0b0b] text-white text-center py-20 sm:py-24 px-5">
          <p className="text-xs uppercase tracking-[0.24em] text-[#e8c877] font-semibold m-0 mb-3">
            {brandName}
          </p>
          <h1 className="font-serif-en font-extrabold text-[clamp(2rem,5vw,3.4rem)] leading-tight text-white m-0">
            {subSlug ? 'Sub-Album Not Found' : 'Story Not Found'}
          </h1>
          <p className="text-[#cfcaba] text-sm sm:text-base mt-3 mb-0">
            This story or album is no longer available.
          </p>
        </div>
        <div className="max-w-[980px] mx-auto px-5 pt-6">
          <Link
            to={subSlug ? `/story/${slug}` : '/#featured'}
            className="inline-flex items-center min-h-[44px] font-serif-en font-bold text-[#141414] hover:text-[#A97A1D] no-underline transition-colors"
          >
            {subSlug ? '← Back to Story' : '← Featured Stories'}
          </Link>
        </div>
        <div className="text-center py-12 px-5">
          <Link className="btn-outline" to="/">
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  const isSubAlbumView = Boolean(subSlug || album.parentAlbumId !== null);
  const parentTitle = parentAlbum?.titleBn?.trim() || parentAlbum?.title || 'Story';
  const parentRoute = parentAlbum ? `/story/${parentAlbum.slug}` : '/#featured';

  // Hero Display: Big Bangla title first (fallback gracefully to English title) + crisp subtitle
  const heroTitle = album.titleBn?.trim() || album.title;
  const heroTitleIsBn = containsBengali(heroTitle);
  const heroEyebrow = isSubAlbumView
    ? parentAlbum?.title || 'Wedding Story'
    : album.categoryName
    ? `${album.categoryName}`
    : 'Wedding Story';

  const subtitleParts: string[] = [];
  if (album.titleBn?.trim() && album.title.trim() && album.titleBn.trim() !== album.title.trim()) {
    subtitleParts.push(album.title.trim());
  }
  if (album.location?.trim()) subtitleParts.push(album.location.trim());
  if (album.eventDate?.trim()) subtitleParts.push(album.eventDate.trim());
  if (subtitleParts.length === 0 && subSections.length > 0) {
    subtitleParts.push(subSections.map((s) => s.subAlbum.title).join(' · '));
  }

  const introParagraph = album.description?.trim() || '';
  const hasAnyPhotos = allLightboxPhotos.length > 0;
  const showCreditLine = Boolean(introParagraph || hasAnyPhotos);

  let renderedPhotoCounter = 0;

  return (
    <div className="pk-page-animate bg-white">
      {/* ================= 1. DARK HERO BAND ================= */}
      <header className="bg-[#0b0b0b] text-white text-center py-16 sm:py-24 px-5">
        <div className="max-w-[920px] mx-auto">
          <p className="text-xs uppercase tracking-[0.24em] text-[#e8c877] font-semibold m-0 mb-3.5">
            {heroEyebrow}
          </p>
          <h1
            className={`${
              heroTitleIsBn ? 'font-bn font-bold leading-[1.22]' : 'font-serif-en font-extrabold leading-[1.14]'
            } text-[clamp(2rem,5.4vw,3.65rem)] text-white m-0 [text-wrap:balance]`}
          >
            {heroTitle}
          </h1>
          {subtitleParts.length > 0 && (
            <p className="text-[#d6d1c4] text-sm sm:text-base font-normal mt-4 mb-0 leading-relaxed">
              {subtitleParts.join(' · ')}
            </p>
          )}
        </div>
      </header>

      {/* ================= 2. BACK LINK, CENTERED INTRO & CREDIT ================= */}
      <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-8 pt-5">
        <Link
          to={isSubAlbumView ? parentRoute : '/#featured'}
          className="inline-flex items-center min-h-[44px] font-serif-en font-bold text-sm sm:text-base text-[#141414] hover:text-[#A97A1D] no-underline transition-colors"
        >
          ← {isSubAlbumView ? parentTitle : 'Featured Stories'}
        </Link>
      </div>

      {(introParagraph || showCreditLine || subSections.length > 0) && (
        <section className="max-w-[760px] mx-auto px-5 pt-4 pb-10 sm:pb-12 text-center space-y-4">
          {introParagraph && (
            <p className="text-base sm:text-[1.06rem] leading-[1.85] text-[#33322e] m-0">
              {introParagraph}
            </p>
          )}
          {showCreditLine && (
            <p className="text-xs sm:text-sm tracking-[0.04em] text-[#5F5F5A] m-0">
              Photographed by <strong className="font-semibold text-[#141414]">{brandName}</strong>
              {album.location?.trim() ? ` · ${album.location.trim()}` : ''}
            </p>
          )}

          {/* Quick chapter jump & direct links for stories with sub-albums (e.g. Purnima Full Story) */}
          {subSections.length > 0 && (
            <nav
              aria-label="Story chapters"
              className="pt-3 flex flex-wrap items-center justify-center gap-2.5"
            >
              {subSections.map(({ subAlbum }) => {
                const label = subAlbum.titleBn?.trim() || subAlbum.title;
                const isBn = containsBengali(label);
                return (
                  <a
                    key={subAlbum.id}
                    href={`#chapter-${subAlbum.slug}`}
                    className={`inline-flex items-center justify-center min-h-[44px] px-5 py-2 border border-[#E3E3DD] bg-[#F6F6F3] hover:border-[#141414] hover:bg-[#141414] hover:text-white text-[#141414] text-sm font-medium no-underline transition-colors ${
                      isBn ? 'font-bn' : 'font-serif-en'
                    }`}
                  >
                    {label}
                    {subAlbum.titleBn?.trim() && subAlbum.titleBn.trim() !== subAlbum.title.trim() && (
                      <span className="ml-1.5 text-xs opacity-75 font-serif-en">
                        ({subAlbum.title})
                      </span>
                    )}
                  </a>
                );
              })}
            </nav>
          )}
        </section>
      )}

      {/* ================= 3. NEAR FULL-WIDTH STACKED LARGE PHOTOS ================= */}
      <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-8 space-y-14 sm:space-y-16">
        {/* Direct album photos (full story without sub-albums, sub-album view, or parent highlight frames) */}
        {directPhotos.length > 0 && (
          <section aria-label={subSections.length > 0 ? 'Story Highlights' : 'Story Photographs'}>
            <div className="space-y-5 sm:space-y-8">
              {directPhotos.map((photo, idx) => {
                const isFirst = renderedPhotoCounter === 0;
                renderedPhotoCounter += 1;
                return (
                  <StoryPhotoFigure
                    key={photo.id}
                    photo={photo}
                    isFirst={isFirst}
                    ariaLabel={`View photograph ${idx + 1} of ${allLightboxPhotos.length} full screen`}
                    onOpen={() => setLightboxIdx(idx)}
                  />
                );
              })}
            </div>
          </section>
        )}

        {/* Grouped Sub-Albums (e.g. Purnima Full Story -> Wedding Story, Alta) */}
        {subSections.map(({ subAlbum, photos: subPhotos }) => {
          const baseOffset = sectionOffsets.get(subAlbum.slug) ?? 0;
          const chapterPrimary = subAlbum.titleBn?.trim() || subAlbum.title;
          const chapterSecondary =
            subAlbum.titleBn?.trim() && subAlbum.titleBn.trim() !== subAlbum.title.trim()
              ? subAlbum.title
              : '';
          const chapterIsBn = containsBengali(chapterPrimary);
          const subCover =
            subAlbum.coverLargeUrl || subAlbum.coverMediumUrl || subAlbum.coverThumbUrl || '';

          return (
            <section
              key={subAlbum.id}
              id={`chapter-${subAlbum.slug}`}
              className="pt-8 sm:pt-10 border-t border-[#E3E3DD] scroll-mt-24 space-y-6 sm:space-y-8"
            >
              <div className="text-center max-w-[700px] mx-auto space-y-2">
                <h2
                  className={`${
                    chapterIsBn ? 'font-bn font-bold' : 'font-serif-en font-extrabold'
                  } text-[clamp(1.6rem,3.6vw,2.35rem)] text-[#141414] leading-snug m-0`}
                >
                  {chapterPrimary}
                </h2>
                {chapterSecondary && (
                  <p className="font-serif-en text-base text-[#5F5F5A] m-0">{chapterSecondary}</p>
                )}
                {subAlbum.description?.trim() && (
                  <p className="text-sm sm:text-[0.98rem] text-[#5F5F5A] leading-relaxed max-w-[62ch] mx-auto pt-1 m-0">
                    {subAlbum.description.trim()}
                  </p>
                )}
                <div className="pt-1 flex flex-wrap items-center justify-center gap-3 text-xs text-[#5F5F5A]">
                  <span className="tabular-nums">
                    {subPhotos.length || subAlbum.mediaCount || 0}{' '}
                    {(subPhotos.length || subAlbum.mediaCount || 0) === 1 ? 'photo' : 'photos'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <Link
                    to={`/story/${album.slug}/${subAlbum.slug}`}
                    className="inline-flex items-center gap-1 min-h-[44px] font-semibold text-[#1d5fa7] hover:text-[#13447c] no-underline transition-colors"
                  >
                    Open {subAlbum.title}
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {loadingSubAlbums && subPhotos.length === 0 ? (
                <div className="space-y-6" aria-busy="true">
                  <div className="aspect-[3/2] bg-[#F6F6F3] animate-pulse" />
                </div>
              ) : subPhotos.length > 0 ? (
                <div className="space-y-5 sm:space-y-8">
                  {subPhotos.map((photo, localIdx) => {
                    const globalIdx = baseOffset + localIdx;
                    const isFirst = renderedPhotoCounter === 0;
                    renderedPhotoCounter += 1;
                    return (
                      <StoryPhotoFigure
                        key={photo.id}
                        photo={photo}
                        isFirst={isFirst}
                        ariaLabel={`View ${subAlbum.title} photograph ${localIdx + 1} full screen`}
                        onOpen={() => setLightboxIdx(globalIdx)}
                      />
                    );
                  })}
                </div>
              ) : subCover ? (
                <figure className="m-0">
                  <Link
                    to={`/story/${album.slug}/${subAlbum.slug}`}
                    className="block overflow-hidden bg-[#F6F6F3] aspect-[3/2]"
                  >
                    <ResilientImage
                      src={subCover}
                      alt={`${album.title} — ${subAlbum.title}`}
                      width={1600}
                      height={1067}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  </Link>
                </figure>
              ) : (
                <p className="text-center text-sm text-[#5F5F5A] py-8 m-0">
                  Photographs for {subAlbum.title} are coming soon.
                </p>
              )}
            </section>
          );
        })}

        {!loadingSubAlbums && directPhotos.length === 0 && subSections.length === 0 && (
          <p className="album-empty">No photos in this album yet.</p>
        )}
      </div>

      {/* ================= 4. PREV / NEXT STORY NAVIGATION ================= */}
      {prevStory && nextStory && (
        <nav
          className="w-full max-w-[1440px] mx-auto mt-16 px-3 sm:px-5 lg:px-8 pt-7 border-t border-[#E3E3DD] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4"
          aria-label="More stories"
        >
          <Link
            to={`/story/${prevStory.slug}`}
            className="inline-flex items-center min-h-[44px] font-serif-en font-bold text-base text-[#141414] hover:text-[#1d5fa7] no-underline transition-colors"
          >
            ← {prevStory.titleBn?.trim() || prevStory.title}
          </Link>
          <Link
            to={`/story/${nextStory.slug}`}
            className="inline-flex items-center sm:justify-end min-h-[44px] font-serif-en font-bold text-base text-[#141414] hover:text-[#1d5fa7] no-underline transition-colors"
          >
            {nextStory.titleBn?.trim() || nextStory.title} →
          </Link>
        </nav>
      )}

      {/* ================= 5. BOTTOM PACKAGE SUGGESTIONS + TERMS + ROUND CTA ================= */}
      <section
        aria-label="Suggested Packages and Booking"
        className="mt-16 bg-[#F6F6F3] border-t border-[#E3E3DD] py-16 sm:py-20 px-5"
      >
        <div className="max-w-[1060px] mx-auto space-y-14">
          {/* 5A. Suggested Packages (2–3 relevant from existing DB packages) */}
          {suggestedPackages.length > 0 && (
            <div className="space-y-8">
              <div className="text-center max-w-[660px] mx-auto space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#A97A1D] m-0">
                  {brandName} Packages
                </p>
                <h2 className="font-serif-en font-extrabold text-[clamp(1.75rem,3.6vw,2.4rem)] text-[#141414] m-0 [text-wrap:balance]">
                  Suggested Plans for Your Day
                </h2>
              </div>

              <div
                className={`grid grid-cols-1 gap-6 ${
                  suggestedPackages.length === 2
                    ? 'md:grid-cols-2 max-w-[760px] mx-auto'
                    : 'md:grid-cols-3'
                }`}
              >
                {suggestedPackages.map((pkg) => {
                  const isBnTitle = containsBengali(pkg.title);
                  const pkgTitleBn = (pkg.titleBn || '').trim();
                  const hasDistinctBn =
                    Boolean(pkgTitleBn) && pkgTitleBn !== pkg.title.trim();

                  // Build spec lines strictly from existing data (no invented lines)
                  const specLines: string[] = [];
                  if (pkg.teamSummary?.trim()) specLines.push(pkg.teamSummary.trim());
                  const dur = (pkg.duration || pkg.coverageHours || '').trim();
                  if (dur && !specLines.includes(dur)) specLines.push(dur);

                  const sourceHighlights =
                    Array.isArray(pkg.highlights) && pkg.highlights.length > 0
                      ? pkg.highlights
                      : Array.isArray(pkg.deliverables)
                      ? pkg.deliverables
                      : [];
                  for (const line of sourceHighlights) {
                    const cleaned = String(line || '').trim();
                    if (!cleaned) continue;
                    const norm = cleaned.replace(/[।.]+$/, '');
                    if (specLines.some((s) => s.replace(/[।.]+$/, '') === norm)) continue;
                    specLines.push(cleaned);
                    if (specLines.length >= 5) break;
                  }

                  return (
                    <article
                      key={pkg.id}
                      className="bg-white border border-[#E3E3DD] p-6 sm:p-7 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs text-[#5F5F5A] mb-3">
                          <span className="font-semibold text-[#A97A1D]">
                            {pkg.subCategory}
                            {pkg.tier && pkg.tier !== 'Custom' ? ` · ${pkg.tier}` : ''}
                          </span>
                          {(pkg.isPopular || pkg.isFeatured) && (
                            <span className="font-semibold text-[#141414]">Highlighted</span>
                          )}
                        </div>

                        <h3
                          className={`text-lg sm:text-xl font-bold text-[#141414] leading-snug m-0 ${
                            isBnTitle ? 'font-bn' : 'font-serif-en'
                          }`}
                        >
                          {pkg.title}
                        </h3>

                        {hasDistinctBn && (
                          <p className="font-bn text-sm text-[#5F5F5A] mt-1 mb-0">{pkg.titleBn}</p>
                        )}

                        {pkg.priceDisplay && (
                          <p className="mt-3 mb-4 text-lg font-bold text-[#A97A1D] tabular-nums">
                            {pkg.priceDisplay}
                          </p>
                        )}

                        {specLines.length > 0 && (
                          <ul className="list-none p-0 m-0 pt-3 border-t border-[#E3E3DD] space-y-2 text-sm text-[#5F5F5A]">
                            {specLines.map((line, i) => (
                              <li
                                key={`${pkg.id}-spec-${i}`}
                                className="flex items-start gap-2 leading-relaxed"
                              >
                                <span
                                  className="text-[#A97A1D] font-bold select-none"
                                  aria-hidden="true"
                                >
                                  —
                                </span>
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="pt-5 mt-6 border-t border-[#E3E3DD]">
                        <Link
                          to={buildPackageBookUrl(pkg)}
                          className="btn-outline !min-h-[44px] w-full !text-sm"
                        >
                          Select Package
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5B. Terms & Conditions from CMS */}
          <div className="bg-white border border-[#E3E3DD] p-7 sm:p-10">
            <div className="max-w-2xl mb-6">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#A97A1D] m-0 mb-1.5">
                Booking Policy
              </p>
              <h2 className="font-serif-en text-2xl sm:text-3xl font-extrabold text-[#141414] m-0">
                {termsHeading}
              </h2>
            </div>

            <ol className="list-none p-0 m-0 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-4">
              {termsLines.map((line, idx) => (
                <li
                  key={`story-term-${idx}`}
                  className="flex items-start gap-3 text-sm text-[#3c3b36] leading-relaxed"
                >
                  <span className="font-serif-en font-bold text-[#A97A1D] tabular-nums shrink-0 mt-0.5">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* 5C. Editorial CTA Line + Round "Book us now" Button + Link to All Packages */}
          <div className="text-center max-w-[640px] mx-auto space-y-5 pt-2">
            <p className="font-serif-en text-xl sm:text-2xl font-bold text-[#141414] leading-snug m-0 [text-wrap:balance]">
              {ctaLine}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-1">
              <Link
                to="/book"
                className="inline-flex items-center justify-center gap-2 min-h-[52px] px-10 py-3 rounded-full bg-[#141414] hover:bg-[#000000] text-white hover:text-[#E9B949] font-serif-en font-bold text-base tracking-[0.02em] no-underline transition-colors shadow-sm w-full sm:w-auto"
              >
                Book us now
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to="/packages"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 text-sm font-semibold text-[#141414] hover:text-[#A97A1D] border-b border-[#141414] hover:border-[#A97A1D] no-underline transition-colors"
              >
                View All Packages
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ================= 6. VIEWPORT-FIXED LIGHTBOX (ZERO WATERMARK OVERLAY) ================= */}
      <PhotoLightbox
        photos={allLightboxPhotos}
        currentIndex={lightboxIdx}
        onChangeIndex={setLightboxIdx}
        onClose={() => setLightboxIdx(null)}
      />
    </div>
  );
}
