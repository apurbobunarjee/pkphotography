import { ArrowRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ResilientImage } from '../components/ResilientImage';
import { Reveal } from '../components/Reveal';
import { useSiteSettings } from '../context/SiteSettingsContext';
import {
  MEDIA,
  OFFICIAL_PACKAGE_MODAL_META,
  PACKAGE_DEFAULT_DELIVERY,
  type PackageItem,
} from '../data/brand';
import type { CmsPackageTab } from '../types/cms';

interface PackageAddonItem {
  id: number;
  name: string;
  nameBn?: string;
  description?: string;
  priceBdt: number;
  isActive?: boolean;
  sortOrder?: number;
}

const DEFAULT_FALLBACK_TERMS = [
  'Advance Payment: A 50% advance payment is required to confirm and reserve your event date(s). The remaining balance is due on or before the event day.',
  'Cancellation: Booking advances are non-refundable once dates are exclusively reserved for your event.',
  'Rescheduling: Date changes are accommodated subject to studio team availability with at least 14 days prior notice.',
  'Transport & Accommodation: For venues outside Sreemangal, client-arranged transport and accommodation apply for the assigned crew.',
  'Customization: Every wedding and outdoor package can be customized with additional photographers, cinematographers, drone coverage, or extra hours.',
];

function containsBengali(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

function cleanPkgPrice(raw: string): string {
  return String(raw || '')
    .replace(/^[^\d]+/, '')
    .trim();
}

function formatBdtShort(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return `${new Intl.NumberFormat('en-IN').format(Math.round(amount))} BDT`;
}

function buildBookUrl(pkg: PackageItem, categoryKey: 'wedding' | 'outdoor'): string {
  const cleanedPrice = cleanPkgPrice(pkg.priceDisplay) || pkg.priceDisplay;
  const categoryLabel = categoryKey === 'outdoor' ? 'Outdoor' : 'Wedding Packages';
  const displayName =
    categoryKey === 'outdoor' ? pkg.title : `${pkg.subCategory} — ${pkg.title}`;
  const wizardValue =
    categoryKey === 'outdoor'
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

interface ExtractedSpecRow {
  label: string;
  value: string;
}

function extractPackageSpecs(pkg: PackageItem): {
  structuredSpecs: ExtractedSpecRow[];
  extraHighlights: string[];
} {
  const structuredSpecs: ExtractedSpecRow[] = [];
  const consumedIndices = new Set<number>();

  // 1. Photographer / Cinematographer count (teamSummary)
  const teamVal = String(pkg.teamSummary || '').trim();
  if (teamVal) {
    structuredSpecs.push({ label: 'Crew', value: teamVal });
  }

  // 2. Duration / Coverage hours
  const durationVal = String(pkg.duration || pkg.coverageHours || '').trim();
  if (durationVal) {
    structuredSpecs.push({ label: 'Duration', value: durationVal });
  }

  // 3. Guest limit (only if present in highlights/subtitle)
  const guestIdx = pkg.highlights.findIndex((h) => /guest|অতিথি|person|জন অতিথি/i.test(h));
  if (guestIdx >= 0) {
    consumedIndices.add(guestIdx);
    structuredSpecs.push({ label: 'Guest Limit', value: pkg.highlights[guestIdx] });
  }

  // 4. Photobook / Prints (only if present in highlights)
  const bookIndices: number[] = [];
  pkg.highlights.forEach((h, idx) => {
    if (/(album|allbam|photobook|অ্যালবাম|প্রিন্ট|print|size\s*\d)/i.test(h)) {
      bookIndices.push(idx);
      consumedIndices.add(idx);
    }
  });
  if (bookIndices.length > 0) {
    structuredSpecs.push({
      label: 'Photobook & Prints',
      value: bookIndices.map((i) => pkg.highlights[i]).join(' · '),
    });
  }

  // 5. Delivery (from deliverables array)
  if (Array.isArray(pkg.deliverables) && pkg.deliverables.length > 0) {
    structuredSpecs.push({
      label: 'Delivery',
      value: pkg.deliverables[0],
    });
  }

  // Remaining highlights (avoid duplicating exact teamSummary line)
  const extraHighlights = pkg.highlights.filter((line, idx) => {
    if (consumedIndices.has(idx)) return false;
    if (teamVal && line.replace(/[।.]+$/, '').trim() === teamVal.replace(/[।.]+$/, '').trim()) {
      return false;
    }
    return Boolean(line.trim());
  });

  return { structuredSpecs, extraHighlights };
}

const TIER_RANK: Record<string, number> = {
  diamond: 1,
  platinum: 2,
  gold: 3,
  silver: 4,
  bronze: 5,
  signature: 6,
  classic: 7,
  standard: 8,
  custom: 99,
};

function groupPackagesByTier(plans: PackageItem[]): Array<{ tierLabel: string; items: PackageItem[] }> {
  const groups = new Map<string, PackageItem[]>();
  for (const pkg of plans) {
    const rawTier = String(pkg.tier || '').trim();
    const label = rawTier && rawTier.toLowerCase() !== 'custom' ? `${rawTier} Tier` : pkg.subCategory || 'Packages';
    const existing = groups.get(label);
    if (existing) existing.push(pkg);
    else groups.set(label, [pkg]);
  }
  return Array.from(groups.entries())
    .sort(([a], [b]) => {
      const ak = a.replace(/\s+tier$/i, '').toLowerCase();
      const bk = b.replace(/\s+tier$/i, '').toLowerCase();
      return (TIER_RANK[ak] ?? 50) - (TIER_RANK[bk] ?? 50);
    })
    .map(([tierLabel, items]) => ({ tierLabel, items }));
}

function useLivePackagesData(category?: 'wedding' | 'outdoor') {
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [packageTabs, setPackageTabs] = useState<CmsPackageTab[]>([]);
  const [addons, setAddons] = useState<PackageAddonItem[]>([]);
  const [categoryCovers, setCategoryCovers] = useState<{ wedding?: string; outdoor?: string }>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const pkgUrl = category
      ? `/api/packages?category=${encodeURIComponent(category)}`
      : '/api/packages';
    const tabUrl = category
      ? `/api/package-tabs?category=${encodeURIComponent(category)}`
      : '/api/package-tabs';

    Promise.all([
      fetch(pkgUrl, { cache: 'no-store' }).then((res) => res.json()),
      fetch(tabUrl, { cache: 'no-store' }).then((res) => res.json()),
      fetch('/api/package-addons', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : { addons: [] }))
        .catch(() => ({ addons: [] })),
    ])
      .then(([pkgData, tabData, addonData]) => {
        if (!active) return;
        setPackages(Array.isArray(pkgData?.packages) ? (pkgData.packages as PackageItem[]) : []);
        setPackageTabs(Array.isArray(tabData?.tabs) ? (tabData.tabs as CmsPackageTab[]) : []);
        setAddons(Array.isArray(addonData?.addons) ? (addonData.addons as PackageAddonItem[]) : []);
        if (pkgData?.categoryCovers) {
          setCategoryCovers({
            wedding: String(pkgData.categoryCovers.wedding || '').trim(),
            outdoor: String(pkgData.categoryCovers.outdoor || '').trim(),
          });
        }
      })
      .catch(() => {
        if (active) {
          setPackages([]);
          setPackageTabs([]);
          setAddons([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [category]);

  return { packages, packageTabs, addons, categoryCovers, loading };
}

function TermsAndConditionsSection() {
  const { getBlock } = useSiteSettings();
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

  return (
    <Reveal
      as="section"
      aria-label={termsHeading}
      className="mt-20 pt-14 border-t border-[#E3E3DD] max-w-[1040px] mx-auto px-5"
    >
      <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-7 sm:p-10">
        <div className="max-w-2xl mb-6">
          <p className="text-xs font-semibold tracking-[0.18em] text-[#A97A1D] m-0 mb-2">
            Booking Policy
          </p>
          <h2 className="font-serif-en text-2xl sm:text-3xl font-extrabold text-[#141414] m-0">
            {termsHeading}
          </h2>
        </div>

        <ol className="list-none p-0 m-0 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-4">
          {termsLines.map((line, idx) => (
            <li
              key={`terms-row-${idx}`}
              className="flex items-start gap-3 text-sm sm:text-[0.95rem] text-[#33322e] leading-relaxed"
            >
              <span className="font-serif-en font-bold text-[#A97A1D] tabular-nums shrink-0 min-w-[22px]">
                {String(idx + 1).padStart(2, '0')}.
              </span>
              <span>{line}</span>
            </li>
          ))}
        </ol>
      </div>
    </Reveal>
  );
}

function PackageDetailsModal({
  pkg,
  categoryKey,
  addons,
  onClose,
}: {
  pkg: PackageItem | null;
  categoryKey: 'wedding' | 'outdoor';
  addons: PackageAddonItem[];
  onClose: () => void;
}) {
  const { getBlock } = useSiteSettings();
  useEffect(() => {
    if (!pkg) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pkg, onClose]);

  if (!pkg || typeof document === 'undefined') return null;

  const termsHeading = getBlock('packages.terms.heading', 'Terms & Conditions');
  const termsRaw = getBlock('packages.terms.body', '').trim();
  const termsLines = termsRaw
    ? termsRaw
        .split('\n')
        .map((line) => line.replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean)
    : DEFAULT_FALLBACK_TERMS;

  const officialMeta = OFFICIAL_PACKAGE_MODAL_META[pkg.slug];
  const photoService =
    pkg.highlights.length > 0
      ? pkg.highlights
      : officialMeta?.photo || ['Full event photography coverage'];
  const videoService =
    officialMeta?.video || ['Professional cinematography coverage — contact us for details'];
  const deliveryService =
    pkg.deliverables.length > 0
      ? pkg.deliverables
      : officialMeta?.delivery || PACKAGE_DEFAULT_DELIVERY;

  const isBnTitle = containsBengali(pkg.title);

  return createPortal(
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Package details"
      onClick={onClose}
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-x" type="button" onClick={onClose} aria-label="Close details">
          ✕
        </button>

        {pkg.coverImageUrl && (
          <div className="mb-4 overflow-hidden border border-[#E3E3DD] aspect-[16/9]">
            <ResilientImage
              src={pkg.coverImageUrl}
              alt={`${pkg.title} — PK Photography`}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          </div>
        )}
        <h3 className={isBnTitle ? 'is-bn' : ''}>{pkg.title}</h3>
        {pkg.titleBn && pkg.titleBn.trim() && pkg.titleBn.trim() !== pkg.title.trim() && (
          <p className="font-bn text-sm text-[#5F5F5A] -mt-1 mb-2">{pkg.titleBn}</p>
        )}
        <p className="m-price tabular-nums">{pkg.priceDisplay}</p>

        <h4>Photo &amp; Event Coverage</h4>
        <ul>
          {photoService.map((line, idx) => (
            <li key={`photo-${idx}`}>{line}</li>
          ))}
        </ul>

        <h4>Cinematography</h4>
        <ul>
          {videoService.map((line, idx) => (
            <li key={`video-${idx}`}>{line}</li>
          ))}
        </ul>

        <h4>Deliverables</h4>
        <ul>
          {deliveryService.map((line, idx) => (
            <li key={`delivery-${idx}`}>{line}</li>
          ))}
        </ul>

        {addons.length > 0 && (
          <>
            <h4>Optional Add-Ons</h4>
            <ul>
              {addons.map((addon) => (
                <li key={addon.id}>
                  <strong>{addon.name}</strong> — {formatBdtShort(addon.priceBdt)}
                  {addon.description ? ` (${addon.description})` : ''}
                </li>
              ))}
            </ul>
          </>
        )}

        <h4>{termsHeading}</h4>
        <ul>
          {termsLines.map((line, idx) => (
            <li key={`term-${idx}`}>{line}</li>
          ))}
        </ul>

        <div className="m-book">
          <Link
            className="btn-solid"
            to={buildBookUrl(pkg, categoryKey)}
            onClick={onClose}
          >
            Book This Package
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>,
    document.body
  );
}

function PlanCard({
  pkg,
  categoryKey,
  fallbackCover,
  addons,
  onOpenDetails,
}: {
  pkg: PackageItem;
  categoryKey: 'wedding' | 'outdoor';
  fallbackCover: string;
  addons: PackageAddonItem[];
  onOpenDetails: (pkg: PackageItem) => void;
}) {
  const isBnTitle = containsBengali(pkg.title);
  const coverSrc = pkg.coverImageUrl?.trim() || fallbackCover;
  const { structuredSpecs, extraHighlights } = useMemo(() => extractPackageSpecs(pkg), [pkg]);
  const previewAddons = useMemo(() => addons.slice(0, 3), [addons]);

  return (
    <article className="group bg-white border border-[#E3E3DD] flex flex-col overflow-hidden transition-shadow duration-200 hover:shadow-[0_14px_34px_rgba(20,20,20,0.06)]">
      {/* 1. Cover Image */}
      <div className="aspect-[4/3] bg-[#F6F6F3] overflow-hidden border-b border-[#E3E3DD]/70">
        <ResilientImage
          src={coverSrc}
          alt={`${pkg.title} — PK Photography`}
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          loading="lazy"
        />
      </div>

      <div className="p-6 flex flex-col flex-1">
        {/* 2. Name (EN + BN) */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs text-[#5F5F5A]">
            <span className="font-semibold text-[#A97A1D]">
              {pkg.subCategory}
              {pkg.tier && pkg.tier !== 'Custom' ? ` · ${pkg.tier}` : ''}
            </span>
            {pkg.isPopular && (
              <span className="text-[#141414] font-semibold">Most Chosen</span>
            )}
          </div>
          <h3
            className={`text-xl font-bold text-[#141414] leading-snug m-0 ${
              isBnTitle ? 'font-bn' : 'font-serif-en'
            }`}
          >
            {pkg.title}
          </h3>
          {pkg.titleBn && pkg.titleBn.trim() && pkg.titleBn.trim() !== pkg.title.trim() && (
            <p className="font-bn text-sm text-[#5F5F5A] m-0">{pkg.titleBn}</p>
          )}
        </div>

        {/* 3. Price */}
        <p className="mt-3 mb-4 pb-4 border-b border-[#E3E3DD] text-lg font-bold text-[#A97A1D] tabular-nums">
          {pkg.priceDisplay}
        </p>

        {/* 4. Spec lines (only fields present in data) */}
        <div className="space-y-3 flex-1">
          {structuredSpecs.length > 0 && (
            <dl className="m-0 space-y-2 text-sm">
              {structuredSpecs.map((spec) => (
                <div key={spec.label} className="grid grid-cols-[112px_1fr] gap-2 items-baseline">
                  <dt className="text-xs font-semibold text-[#5F5F5A]">{spec.label}</dt>
                  <dd className="m-0 text-[#141414] font-medium leading-snug">{spec.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {extraHighlights.length > 0 && (
            <ul className="list-none p-0 m-0 pt-2 border-t border-dashed border-[#E3E3DD] space-y-1.5 text-sm text-[#3c3b36]">
              {extraHighlights.slice(0, 6).map((spec, idx) => (
                <li key={`${pkg.id}-extra-${idx}`} className="flex items-start gap-2 leading-snug">
                  <span className="text-[#A97A1D] font-bold select-none" aria-hidden="true">
                    —
                  </span>
                  <span>{spec}</span>
                </li>
              ))}
              {extraHighlights.length > 6 && (
                <li className="text-xs text-[#5F5F5A] pl-4">
                  +{extraHighlights.length - 6} more inclusions in Details
                </li>
              )}
            </ul>
          )}

          {/* 5. Add-ons */}
          {previewAddons.length > 0 && (
            <div className="pt-3 mt-3 border-t border-[#E3E3DD] space-y-1.5">
              <p className="text-xs font-semibold text-[#5F5F5A] m-0">Optional Add-Ons</p>
              <ul className="list-none p-0 m-0 space-y-1 text-xs text-[#3c3b36]">
                {previewAddons.map((addon) => (
                  <li key={addon.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{addon.name}</span>
                    <span className="text-[#A97A1D] font-semibold tabular-nums whitespace-nowrap">
                      +{formatBdtShort(addon.priceBdt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* 6. Details + Book buttons */}
        <div className="pt-5 mt-6 border-t border-[#E3E3DD] grid grid-cols-2 gap-3">
          <button
            className="btn-outline !min-h-[46px] !px-4 !text-sm w-full"
            type="button"
            onClick={() => onOpenDetails(pkg)}
          >
            Details
          </button>
          <Link
            className="btn-solid !min-h-[46px] !px-4 !text-sm w-full"
            to={buildBookUrl(pkg, categoryKey)}
          >
            Book
          </Link>
        </div>
      </div>
    </article>
  );
}

function GroupedPlansGrid({
  plans,
  categoryKey,
  weddingCover,
  outdoorCover,
  addons,
  onSelect,
}: {
  plans: PackageItem[];
  categoryKey?: 'wedding' | 'outdoor';
  weddingCover: string;
  outdoorCover: string;
  addons: PackageAddonItem[];
  onSelect: (pkg: PackageItem) => void;
}) {
  const groups = useMemo(() => groupPackagesByTier(plans), [plans]);
  const showTierHeadings = groups.length > 1 || (groups.length === 1 && /tier$/i.test(groups[0].tierLabel));

  return (
    <div className="max-w-[1160px] mx-auto px-5 mt-10 space-y-14">
      {groups.map((grp) => (
        <div key={grp.tierLabel} className="space-y-6">
          {showTierHeadings && (
            <div className="flex items-center gap-4">
              <h2 className="font-serif-en text-2xl sm:text-[1.75rem] font-extrabold text-[#141414] m-0 whitespace-nowrap">
                {grp.tierLabel}
              </h2>
              <div className="h-px flex-1 bg-[#E3E3DD]" aria-hidden="true" />
              <span className="text-xs font-semibold text-[#5F5F5A] tabular-nums whitespace-nowrap">
                {grp.items.length} {grp.items.length === 1 ? 'plan' : 'plans'}
              </span>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {grp.items.map((pkg) => {
              const resolvedCat: 'wedding' | 'outdoor' =
                categoryKey || (pkg.category === 'outdoor' ? 'outdoor' : 'wedding');
              return (
                <PlanCard
                  key={pkg.id}
                  pkg={pkg}
                  categoryKey={resolvedCat}
                  fallbackCover={resolvedCat === 'outdoor' ? outdoorCover : weddingCover}
                  addons={addons}
                  onOpenDetails={onSelect}
                />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function PackagesPage() {
  const { settings, getBlock } = useSiteSettings();
  const { packages, packageTabs, addons, categoryCovers, loading } = useLivePackagesData();
  const [selectedPkg, setSelectedPkg] = useState<PackageItem | null>(null);
  const [activeTabKey, setActiveTabKey] = useState<string>('all');

  const weddingCover =
    categoryCovers.wedding || settings.pkg_cover_wedding?.trim() || MEDIA.outdoorForest;
  const outdoorCover =
    categoryCovers.outdoor || settings.pkg_cover_outdoor?.trim() || MEDIA.sreemangalTea;

  const pageTitle = getBlock('packages.page.title', 'Find the Right Plan');
  const pageIntro = getBlock(
    'packages.page.intro',
    'Transparent Bangladeshi wedding photography, cinematography, and outdoor portrait packages.'
  );
  const weddingTitle = getBlock('packages.wedding.title', 'Wedding Packages');
  const outdoorTitle = getBlock('packages.outdoor.title', 'Outdoor');

  const orderedTabs = useMemo(() => {
    const wedding = packageTabs
      .filter((t) => t.category === 'wedding')
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const outdoor = packageTabs
      .filter((t) => t.category === 'outdoor')
      .sort((a, b) => a.sortOrder - b.sortOrder);
    return [...wedding, ...outdoor].map((t) => ({
      key: `${t.category}:${t.name}`,
      category: t.category,
      name: t.name,
    }));
  }, [packageTabs]);

  useEffect(() => {
    if (
      activeTabKey !== 'all' &&
      orderedTabs.length > 0 &&
      !orderedTabs.some((t) => t.key === activeTabKey)
    ) {
      setActiveTabKey(orderedTabs[0].key);
    } else if (activeTabKey === 'all' && orderedTabs.length > 0) {
      setActiveTabKey(orderedTabs[0].key);
    }
  }, [orderedTabs, activeTabKey]);

  const activeTabObj = useMemo(
    () => orderedTabs.find((t) => t.key === activeTabKey) || null,
    [orderedTabs, activeTabKey]
  );

  const visiblePlans = useMemo(() => {
    if (!activeTabObj) return packages;
    return packages.filter(
      (p) => p.category === activeTabObj.category && p.subCategory === activeTabObj.name
    );
  }, [packages, activeTabObj]);

  return (
    <div className="pk-page-animate">
      <section className="page-sec">
        <div className="max-w-[820px] mx-auto px-5 text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-[#A97A1D] mb-2">
            Transparent Pricing
          </p>
          <h1 className="sec-title-sans">{pageTitle}</h1>
          <p className="sec-intro">{pageIntro}</p>
        </div>

        {/* Category Overview Cards (Wedding & Outdoor) */}
        <div className="pkg-cards">
          <figure className="pkg-card group">
            <Link
              className="ph border border-[#E3E3DD]"
              to="/packages/wedding"
            >
              <ResilientImage
                src={weddingCover}
                alt="Wedding Packages — photographed by the PK Photography team"
                loading="lazy"
              />
            </Link>
            <figcaption>
              <Link className="pk-title" to="/packages/wedding">
                {weddingTitle}
              </Link>
            </figcaption>
          </figure>
          <figure className="pkg-card group">
            <Link
              className="ph border border-[#E3E3DD]"
              to="/packages/outdoor"
            >
              <ResilientImage
                src={outdoorCover}
                alt="Outdoor Pre & Post-Wedding Packages — photographed by the PK Photography team"
                loading="lazy"
              />
            </Link>
            <figcaption>
              <Link className="pk-title" to="/packages/outdoor">
                {outdoorTitle}
              </Link>
            </figcaption>
          </figure>
        </div>

        {/* Live Tabbed Package Explorer */}
        <div className="mt-16 pt-14 border-t border-[#E3E3DD]">
          <div className="max-w-[1160px] mx-auto px-5">
            <div
              className="flex flex-wrap items-center justify-center gap-2"
              role="tablist"
              aria-label="Filter packages by category"
            >
              {orderedTabs.map((tab) => {
                const isActive = activeTabObj?.key === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTabKey(tab.key)}
                    className={`px-5 py-2.5 min-h-[46px] text-sm font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                      containsBengali(tab.name) ? 'font-bn' : ''
                    } ${
                      isActive
                        ? 'bg-[#141414] text-white border-[#141414]'
                        : 'bg-white text-[#141414] border-[#E3E3DD] hover:border-[#141414]'
                    }`}
                  >
                    {tab.name}
                  </button>
                );
              })}
            </div>
          </div>

          {loading ? (
            <div className="max-w-[1160px] mx-auto px-5 mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
              {[1, 2, 3].map((n) => (
                <div key={n} className="border border-[#E3E3DD] bg-white">
                  <div className="aspect-[4/3] bg-[#F6F6F3] animate-pulse" />
                  <div className="p-6 space-y-3">
                    <div className="h-5 w-2/3 bg-[#F6F6F3] animate-pulse" />
                    <div className="h-5 w-1/3 bg-[#F6F6F3] animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : visiblePlans.length === 0 ? (
            <p className="text-center py-12 text-[#5F5F5A]">
              No packages found in this category yet.
            </p>
          ) : (
            <GroupedPlansGrid
              plans={visiblePlans}
              weddingCover={weddingCover}
              outdoorCover={outdoorCover}
              addons={addons}
              onSelect={setSelectedPkg}
            />
          )}
        </div>

        {/* Terms & Conditions Block (CMS Driven) */}
        <TermsAndConditionsSection />
      </section>

      <PackageDetailsModal
        pkg={selectedPkg}
        categoryKey={selectedPkg?.category === 'outdoor' ? 'outdoor' : 'wedding'}
        addons={addons}
        onClose={() => setSelectedPkg(null)}
      />
    </div>
  );
}

export function WeddingPackagesPage() {
  const { settings, getBlock } = useSiteSettings();
  const { packages, packageTabs, addons, categoryCovers, loading } = useLivePackagesData('wedding');
  const [selectedPkg, setSelectedPkg] = useState<PackageItem | null>(null);

  const weddingCover =
    categoryCovers.wedding || settings.pkg_cover_wedding?.trim() || MEDIA.outdoorForest;
  const outdoorCover =
    categoryCovers.outdoor || settings.pkg_cover_outdoor?.trim() || MEDIA.sreemangalTea;

  const tabs = useMemo(() => packageTabs.map((t) => t.name), [packageTabs]);
  const [activeTab, setActiveTab] = useState<string>('');

  useEffect(() => {
    if (tabs.length > 0 && !tabs.includes(activeTab)) {
      setActiveTab(tabs[0]);
    } else if (tabs.length === 0) {
      setActiveTab('');
    }
  }, [tabs, activeTab]);

  const visiblePlans = useMemo(() => {
    if (!activeTab) return packages;
    return packages.filter((p) => p.subCategory === activeTab);
  }, [packages, activeTab]);

  const weddingTitle = getBlock('packages.wedding.title', 'Wedding Photography Packages');
  const weddingIntro = getBlock(
    'packages.wedding.intro',
    'Select a category below to explore complete photography and cinematography packages for your wedding.'
  );

  return (
    <div className="pk-page-animate">
      <section className="page-sec">
        <div className="back-row">
          <Link className="back-link" to="/packages">
            ← All Packages
          </Link>
        </div>

        <h1 className="sec-title-sans mt-3">{weddingTitle}</h1>
        <p className="sec-intro">{weddingIntro}</p>

        {tabs.length > 0 && (
          <div className="tabs" role="tablist" aria-label="Wedding package categories">
            {tabs.map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                className={`px-5 py-2.5 min-h-[46px] text-sm font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                  containsBengali(tab) ? 'font-bn' : ''
                } ${
                  activeTab === tab
                    ? 'bg-[#141414] text-white border-[#141414]'
                    : 'bg-white text-[#141414] border-[#E3E3DD] hover:border-[#141414]'
                }`}
                onClick={() => setActiveTab(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="max-w-[1160px] mx-auto px-5 mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {[1, 2, 3].map((n) => (
              <div key={n} className="border border-[#E3E3DD] bg-white">
                <div className="aspect-[4/3] bg-[#F6F6F3] animate-pulse" />
                <div className="p-6 h-48 bg-white" />
              </div>
            ))}
          </div>
        ) : visiblePlans.length === 0 ? (
          <p className="text-center py-12 text-[#5F5F5A]">
            No packages found in this category yet.
          </p>
        ) : (
          <GroupedPlansGrid
            plans={visiblePlans}
            categoryKey="wedding"
            weddingCover={weddingCover}
            outdoorCover={outdoorCover}
            addons={addons}
            onSelect={setSelectedPkg}
          />
        )}

        <TermsAndConditionsSection />
      </section>

      <PackageDetailsModal
        pkg={selectedPkg}
        categoryKey="wedding"
        addons={addons}
        onClose={() => setSelectedPkg(null)}
      />
    </div>
  );
}

export function OutdoorPackagesPage() {
  const { settings, getBlock } = useSiteSettings();
  const { packages, packageTabs, addons, categoryCovers, loading } = useLivePackagesData('outdoor');
  const [selectedPkg, setSelectedPkg] = useState<PackageItem | null>(null);

  const weddingCover =
    categoryCovers.wedding || settings.pkg_cover_wedding?.trim() || MEDIA.outdoorForest;
  const outdoorCover =
    categoryCovers.outdoor || settings.pkg_cover_outdoor?.trim() || MEDIA.sreemangalTea;

  const tabs = useMemo(() => packageTabs.map((t) => t.name), [packageTabs]);
  const [activeTab, setActiveTab] = useState<string>('');

  useEffect(() => {
    if (tabs.length > 0 && !tabs.includes(activeTab)) {
      setActiveTab(tabs[0]);
    } else if (tabs.length === 0) {
      setActiveTab('');
    }
  }, [tabs, activeTab]);

  const visiblePlans = useMemo(() => {
    if (!activeTab) return packages;
    return packages.filter((p) => p.subCategory === activeTab);
  }, [packages, activeTab]);

  const outdoorTitle = getBlock('packages.outdoor.title', 'Outdoor Packages');
  const outdoorIntro = getBlock(
    'packages.outdoor.intro',
    'Curated pre-wedding, post-wedding, and couple outdoor portrait sessions.'
  );

  return (
    <div className="pk-page-animate">
      <section className="page-sec">
        <div className="back-row">
          <Link className="back-link" to="/packages">
            ← All Packages
          </Link>
        </div>

        <h1 className="sec-title-sans mt-3">{outdoorTitle}</h1>
        <p className="sec-intro">{outdoorIntro}</p>

        {tabs.length > 0 && (
          <div className="tabs" role="tablist" aria-label="Outdoor package categories">
            {tabs.map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                className={`px-5 py-2.5 min-h-[46px] text-sm font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                  containsBengali(tab) ? 'font-bn' : ''
                } ${
                  activeTab === tab
                    ? 'bg-[#141414] text-white border-[#141414]'
                    : 'bg-white text-[#141414] border-[#E3E3DD] hover:border-[#141414]'
                }`}
                onClick={() => setActiveTab(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="max-w-[1160px] mx-auto px-5 mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
            {[1, 2, 3].map((n) => (
              <div key={n} className="border border-[#E3E3DD] bg-white">
                <div className="aspect-[4/3] bg-[#F6F6F3] animate-pulse" />
                <div className="p-6 h-48 bg-white" />
              </div>
            ))}
          </div>
        ) : visiblePlans.length === 0 ? (
          <p className="text-center py-12 text-[#5F5F5A]">No outdoor packages found yet.</p>
        ) : (
          <GroupedPlansGrid
            plans={visiblePlans}
            categoryKey="outdoor"
            weddingCover={weddingCover}
            outdoorCover={outdoorCover}
            addons={addons}
            onSelect={setSelectedPkg}
          />
        )}

        <TermsAndConditionsSection />
      </section>

      <PackageDetailsModal
        pkg={selectedPkg}
        categoryKey="outdoor"
        addons={addons}
        onClose={() => setSelectedPkg(null)}
      />
    </div>
  );
}
