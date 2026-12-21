import { ArrowRight, Check, MessageCircle, X } from 'lucide-react';
import { useCallback, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { ResilientImage } from './ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import {
  BRAND,
  OFFICIAL_PACKAGE_MODAL_META,
  PACKAGE_DEFAULT_DELIVERY,
  type PackageItem,
} from '../data/brand';

export interface PackageAddonItem {
  id: number;
  name: string;
  nameBn?: string;
  description?: string;
  priceBdt: number;
  isActive?: boolean;
  sortOrder?: number;
}

export const DEFAULT_FALLBACK_TERMS = [
  'Advance Payment: A 50% advance payment is required to confirm and reserve your event date(s). The remaining balance is due on or before the event day.',
  'Cancellation: Booking advances are non-refundable once dates are exclusively reserved for your event.',
  'Rescheduling: Date changes are accommodated subject to studio team availability with at least 14 days prior notice.',
  'Transport & Accommodation: For venues outside Sreemangal, client-arranged transport and accommodation apply for the assigned crew.',
  'Customization: Every wedding and outdoor package can be customized with additional photographers, cinematographers, drone coverage, or extra hours.',
];

export function containsBengali(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

export function cleanPkgPrice(raw: string): string {
  return String(raw || '')
    .replace(/^[^\d]+/, '')
    .trim();
}

export function formatBdtShort(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return `${new Intl.NumberFormat('en-IN').format(Math.round(amount))} BDT`;
}

export function buildPackageBookUrl(
  pkg: PackageItem,
  categoryOverride?: 'wedding' | 'outdoor'
): string {
  const categoryKey: 'wedding' | 'outdoor' =
    categoryOverride || (pkg.category === 'outdoor' ? 'outdoor' : 'wedding');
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

function buildWhatsAppEnquiryUrl(
  pkg: PackageItem,
  rawPhoneOrWhatsapp?: string,
  brandName = 'PK Photography'
): string {
  const digits = String(rawPhoneOrWhatsapp || BRAND.phoneHref || '')
    .replace(/\D/g, '')
    .replace(/^0+/, '');
  const normalized = digits.startsWith('88') ? digits : digits ? `88${digits}` : '8801725455623';
  const price = pkg.priceDisplay || formatBdtShort(pkg.priceNumeric);
  const text = `Hello ${brandName}, I would like to enquire about "${pkg.title}"${price ? ` (${price})` : ''}.`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

/**
 * Extracts strictly 3–4 concise key points for compact package cards:
 * Duration, Crew/Team, and top deduplicated features from existing DB data (nothing invented).
 */
export function extractCompactKeyPoints(pkg: PackageItem, maxPoints = 4): string[] {
  const points: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (raw: string | undefined | null) => {
    const cleaned = String(raw || '').trim();
    if (!cleaned) return;
    const norm = cleaned.replace(/[।.,]+$/g, '').toLowerCase();
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    points.push(cleaned);
  };

  // 1. Duration / Coverage hours
  pushUnique(pkg.duration || pkg.coverageHours);
  // 2. Crew / Team
  pushUnique(pkg.teamSummary);

  // 3. Top highlights / features / deliverables
  const sourceList =
    Array.isArray(pkg.highlights) && pkg.highlights.length > 0
      ? pkg.highlights
      : Array.isArray(pkg.deliverables)
      ? pkg.deliverables
      : [];

  for (const line of sourceList) {
    if (points.length >= maxPoints) break;
    pushUnique(line);
  }

  return points.slice(0, maxPoints);
}

/**
 * Syncs open package modal state with ?plan=<slug-or-id> query param so package detail modals
 * are directly shareable without adding new routes.
 */
export function usePlanModalParam(packages: PackageItem[]) {
  const [searchParams, setSearchParams] = useSearchParams();
  const planParam = (searchParams.get('plan') || '').trim();

  const selectedPkg = useMemo(() => {
    if (!planParam || packages.length === 0) return null;
    return (
      packages.find(
        (p) =>
          (p.slug && p.slug.toLowerCase() === planParam.toLowerCase()) ||
          String(p.id) === planParam
      ) || null
    );
  }, [packages, planParam]);

  const openPlan = useCallback(
    (pkg: PackageItem) => {
      const next = new URLSearchParams(searchParams);
      next.set('plan', pkg.slug || String(pkg.id));
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const closePlan = useCallback(() => {
    if (!searchParams.has('plan')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('plan');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  return { selectedPkg, planParam, openPlan, closePlan };
}

export function CompactPackageCard({
  pkg,
  categoryKey,
  fallbackCover,
  onOpenDetails,
}: {
  pkg: PackageItem;
  categoryKey?: 'wedding' | 'outdoor';
  fallbackCover?: string;
  onOpenDetails: (pkg: PackageItem) => void;
}) {
  const resolvedCat: 'wedding' | 'outdoor' =
    categoryKey || (pkg.category === 'outdoor' ? 'outdoor' : 'wedding');
  const isBnTitle = containsBengali(pkg.title);
  const titleBn = (pkg.titleBn || '').trim();
  const hasDistinctBn = Boolean(titleBn) && titleBn !== pkg.title.trim();
  const coverSrc = (pkg.coverImageUrl || '').trim() || fallbackCover || '';
  const priceText = pkg.priceDisplay || formatBdtShort(pkg.priceNumeric);
  const isBestChoice = Boolean(pkg.isPopular || pkg.isFeatured);
  const keyPoints = useMemo(() => extractCompactKeyPoints(pkg, 4), [pkg]);

  return (
    <article className="group bg-white border border-[#E3E3DD] flex flex-col h-full overflow-hidden transition-shadow duration-200 hover:shadow-[0_14px_34px_rgba(20,20,20,0.07)]">
      {/* 1. Compact Cover Image (clickable to open details modal) */}
      <button
        type="button"
        onClick={() => onOpenDetails(pkg)}
        aria-label={`View details for ${pkg.title}`}
        className="relative block w-full p-0 border-0 border-b border-[#E3E3DD]/70 aspect-[16/10] bg-[#F6F6F3] overflow-hidden cursor-pointer text-left"
      >
        <ResilientImage
          src={coverSrc}
          alt={`${pkg.title} — PK Photography`}
          fallbackTitle={pkg.title}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
        {isBestChoice && (
          <span className="absolute top-3 right-3 bg-[#141414]/90 text-[#E9B949] text-[11px] font-semibold uppercase tracking-[0.1em] px-2.5 py-1">
            Best Choice
          </span>
        )}
      </button>

      {/* 2. Compact Body */}
      <div className="p-5 sm:p-6 flex flex-col flex-1">
        <div className="flex items-center justify-between gap-2 text-xs text-[#5F5F5A] mb-1.5">
          <span className="font-semibold text-[#A97A1D] truncate">
            {pkg.subCategory}
            {pkg.tier &&
            pkg.tier.toLowerCase() !== 'custom' &&
            pkg.tier.trim().toLowerCase() !== (pkg.subCategory || '').trim().toLowerCase()
              ? ` · ${pkg.tier}`
              : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onOpenDetails(pkg)}
          className="text-left p-0 border-0 bg-transparent cursor-pointer"
        >
          <h3
            className={`text-lg sm:text-[1.18rem] font-bold text-[#141414] group-hover:text-[#A97A1D] transition-colors leading-snug m-0 ${
              isBnTitle ? 'font-bn' : 'font-serif-en'
            }`}
          >
            {pkg.title}
          </h3>
          {hasDistinctBn && (
            <p className="font-bn text-xs sm:text-sm text-[#5F5F5A] mt-0.5 mb-0">{titleBn}</p>
          )}
        </button>

        {priceText && (
          <p className="mt-2.5 mb-3.5 pb-3.5 border-b border-[#E3E3DD] text-lg font-bold text-[#A97A1D] tabular-nums">
            {priceText}
          </p>
        )}

        {/* 3. Concise 3–4 Key Points Only */}
        {keyPoints.length > 0 && (
          <ul className="list-none p-0 m-0 space-y-2 text-sm text-[#3c3b36]">
            {keyPoints.map((point, idx) => (
              <li
                key={`${pkg.id}-kp-${idx}`}
                className="flex items-start gap-2 leading-snug"
              >
                <Check
                  className="w-3.5 h-3.5 text-[#A97A1D] shrink-0 mt-1"
                  strokeWidth={2.2}
                  aria-hidden="true"
                />
                <span className="line-clamp-2">{point}</span>
              </li>
            ))}
          </ul>
        )}

        {/* 4. Equal-height bottom actions */}
        <div className="mt-auto pt-5">
          <div className="pt-4 border-t border-[#E3E3DD] grid grid-cols-2 gap-2.5">
            <button
              className="btn-outline !min-h-[44px] !px-3 !text-xs sm:!text-sm w-full"
              type="button"
              onClick={() => onOpenDetails(pkg)}
            >
              View Details
            </button>
            <Link
              className="btn-solid !min-h-[44px] !px-3 !text-xs sm:!text-sm w-full"
              to={buildPackageBookUrl(pkg, resolvedCat)}
            >
              Book
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

export function PackageDetailModal({
  pkg,
  categoryKey,
  fallbackCover,
  addons,
  onClose,
}: {
  pkg: PackageItem | null;
  categoryKey?: 'wedding' | 'outdoor';
  fallbackCover?: string;
  addons: PackageAddonItem[];
  onClose: () => void;
}) {
  const { settings, getBlock } = useSiteSettings();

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

  const resolvedCat: 'wedding' | 'outdoor' =
    categoryKey || (pkg.category === 'outdoor' ? 'outdoor' : 'wedding');
  const brandName = settings.brand_name?.trim() || BRAND.nameEn;
  const isBnTitle = containsBengali(pkg.title);
  const titleBn = (pkg.titleBn || '').trim();
  const hasDistinctBn = Boolean(titleBn) && titleBn !== pkg.title.trim();
  const isBestChoice = Boolean(pkg.isPopular || pkg.isFeatured);
  const coverSrc = (pkg.coverImageUrl || '').trim() || fallbackCover || '';
  const priceText = pkg.priceDisplay || formatBdtShort(pkg.priceNumeric);

  const durationVal = (pkg.duration || pkg.coverageHours || '').trim();
  const teamVal = (pkg.teamSummary || '').trim();

  const officialMeta = OFFICIAL_PACKAGE_MODAL_META[pkg.slug];
  const fullFeatures =
    Array.isArray(pkg.highlights) && pkg.highlights.length > 0
      ? pkg.highlights
      : officialMeta?.photo || [];
  const videoLines = officialMeta?.video || [];
  const deliveryLines =
    Array.isArray(pkg.deliverables) && pkg.deliverables.length > 0
      ? pkg.deliverables
      : officialMeta?.delivery || PACKAGE_DEFAULT_DELIVERY;

  const termsHeading = getBlock('packages.terms.heading', 'Terms & Conditions');
  const termsRaw = getBlock('packages.terms.body', '').trim();
  const termsLines = termsRaw
    ? termsRaw
        .split('\n')
        .map((line) => line.replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean)
    : DEFAULT_FALLBACK_TERMS;

  const whatsappUrl = buildWhatsAppEnquiryUrl(
    pkg,
    settings.whatsapp || settings.phone || BRAND.phoneHref,
    brandName
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] bg-black/75 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pkg-detail-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-[740px] max-h-[90vh] flex flex-col overflow-hidden border border-[#E3E3DD] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Modal Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-7 py-4 sm:py-5 border-b border-[#E3E3DD] bg-white shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-[#A97A1D]">
                {pkg.subCategory}
                {pkg.tier && pkg.tier !== 'Custom' ? ` · ${pkg.tier}` : ''}
              </span>
              {isBestChoice && (
                <span className="bg-[#141414] text-[#E9B949] text-[10px] font-semibold uppercase tracking-[0.1em] px-2 py-0.5">
                  Best Choice
                </span>
              )}
            </div>
            <h2
              id="pkg-detail-modal-title"
              className={`text-xl sm:text-2xl font-bold text-[#141414] leading-snug m-0 ${
                isBnTitle ? 'font-bn' : 'font-serif-en'
              }`}
            >
              {pkg.title}
            </h2>
            {hasDistinctBn && (
              <p className="font-bn text-sm text-[#5F5F5A] m-0">{titleBn}</p>
            )}
            {priceText && (
              <p className="text-lg font-bold text-[#A97A1D] tabular-nums pt-1 m-0">
                {priceText}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close package details"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center border border-[#E3E3DD] bg-[#F6F6F3] hover:bg-[#141414] hover:text-white text-[#141414] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="overflow-y-auto flex-1 px-5 sm:px-7 py-5 sm:py-6 space-y-6">
          {coverSrc && (
            <div className="overflow-hidden border border-[#E3E3DD] aspect-[16/9] bg-[#F6F6F3]">
              <ResilientImage
                src={coverSrc}
                alt={`${pkg.title} — ${brandName}`}
                fallbackTitle={pkg.title}
                className="w-full h-full object-cover"
                loading="eager"
              />
            </div>
          )}

          {/* Crew & Duration Summary Cards */}
          {(teamVal || durationVal) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {teamVal && (
                <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A97A1D] m-0 mb-1">
                    Assigned Crew
                  </p>
                  <p className="text-sm font-medium text-[#141414] leading-relaxed m-0">
                    {teamVal}
                  </p>
                </div>
              )}
              {durationVal && (
                <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A97A1D] m-0 mb-1">
                    Duration &amp; Coverage
                  </p>
                  <p className="text-sm font-medium text-[#141414] leading-relaxed m-0">
                    {durationVal}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Full Features & Event Coverage */}
          {fullFeatures.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="font-serif-en text-base sm:text-lg font-bold text-[#141414] m-0">
                Full Features &amp; Coverage
              </h3>
              <ul className="list-none p-0 m-0 space-y-2 text-sm text-[#33322e]">
                {fullFeatures.map((line, idx) => (
                  <li key={`feat-${idx}`} className="flex items-start gap-2.5 leading-relaxed">
                    <Check
                      className="w-4 h-4 text-[#A97A1D] shrink-0 mt-0.5"
                      strokeWidth={2.2}
                      aria-hidden="true"
                    />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Cinematography Details (when defined in official meta) */}
          {videoLines.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t border-[#E3E3DD]">
              <h3 className="font-serif-en text-base sm:text-lg font-bold text-[#141414] m-0">
                Cinematography
              </h3>
              <ul className="list-none p-0 m-0 space-y-1.5 text-sm text-[#33322e]">
                {videoLines.map((line, idx) => (
                  <li key={`vid-${idx}`} className="flex items-start gap-2 leading-relaxed">
                    <span className="text-[#A97A1D] font-bold select-none" aria-hidden="true">
                      —
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Delivery & Deliverables */}
          {deliveryLines.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t border-[#E3E3DD]">
              <h3 className="font-serif-en text-base sm:text-lg font-bold text-[#141414] m-0">
                Delivery &amp; Deliverables
              </h3>
              <ul className="list-none p-0 m-0 space-y-1.5 text-sm text-[#33322e]">
                {deliveryLines.map((line, idx) => (
                  <li key={`del-${idx}`} className="flex items-start gap-2 leading-relaxed">
                    <span className="text-[#A97A1D] font-bold select-none" aria-hidden="true">
                      —
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Optional Add-Ons with Prices */}
          {addons.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t border-[#E3E3DD]">
              <h3 className="font-serif-en text-base sm:text-lg font-bold text-[#141414] m-0">
                Optional Add-Ons
              </h3>
              <ul className="list-none p-0 m-0 divide-y divide-[#E3E3DD] border border-[#E3E3DD] bg-[#F6F6F3]/60">
                {addons.map((addon) => (
                  <li
                    key={addon.id}
                    className="px-4 py-2.5 flex items-start justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#141414]">{addon.name}</span>
                      {addon.nameBn && addon.nameBn.trim() && (
                        <span className="font-bn text-xs text-[#5F5F5A] ml-1.5">
                          ({addon.nameBn.trim()})
                        </span>
                      )}
                      {addon.description && (
                        <p className="text-xs text-[#5F5F5A] m-0 mt-0.5">{addon.description}</p>
                      )}
                    </div>
                    <span className="font-bold text-[#A97A1D] tabular-nums whitespace-nowrap shrink-0">
                      +{formatBdtShort(addon.priceBdt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Terms Summary */}
          <div className="space-y-2.5 pt-4 border-t border-[#E3E3DD]">
            <h3 className="font-serif-en text-base sm:text-lg font-bold text-[#141414] m-0">
              {termsHeading}
            </h3>
            <ol className="list-none p-0 m-0 space-y-2 text-xs sm:text-sm text-[#5F5F5A]">
              {termsLines.map((line, idx) => (
                <li key={`m-term-${idx}`} className="flex items-start gap-2.5 leading-relaxed">
                  <span className="font-serif-en font-bold text-[#A97A1D] tabular-nums shrink-0">
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Sticky Modal Footer CTAs */}
        <div className="px-5 sm:px-7 py-4 border-t border-[#E3E3DD] bg-[#F6F6F3] shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          {priceText && (
            <div className="hidden sm:block">
              <span className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
                Package Total
              </span>
              <span className="text-base font-bold text-[#141414] tabular-nums">{priceText}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:flex sm:items-center sm:gap-3 w-full sm:w-auto">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-outline !min-h-[46px] !px-4 !text-sm inline-flex items-center justify-center gap-2 no-underline"
            >
              <MessageCircle className="w-4 h-4" aria-hidden="true" />
              Enquire / WhatsApp
            </a>
            <Link
              to={buildPackageBookUrl(pkg, resolvedCat)}
              onClick={onClose}
              className="btn-solid !min-h-[46px] !px-5 !text-sm inline-flex items-center justify-center gap-2 no-underline"
            >
              Book This Package
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
