import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CompactPackageCard,
  DEFAULT_FALLBACK_TERMS,
  PackageDetailModal,
  containsBengali,
  usePlanModalParam,
  type PackageAddonItem,
} from '../components/PackageShowcase';
import { ResilientImage } from '../components/ResilientImage';
import { Reveal } from '../components/Reveal';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { MEDIA, type PackageItem } from '../data/brand';
import type { CmsPackageTab } from '../types/cms';
import { formatCount } from '../utils/formatCount';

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
    const label =
      rawTier && rawTier.toLowerCase() !== 'custom'
        ? `${rawTier} Tier`
        : pkg.subCategory || 'Packages';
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

function GroupedPlansGrid({
  plans,
  categoryKey,
  weddingCover,
  outdoorCover,
  onSelect,
}: {
  plans: PackageItem[];
  categoryKey?: 'wedding' | 'outdoor';
  weddingCover: string;
  outdoorCover: string;
  onSelect: (pkg: PackageItem) => void;
}) {
  const groups = useMemo(() => groupPackagesByTier(plans), [plans]);
  const showTierHeadings =
    groups.length > 1 || (groups.length === 1 && /tier$/i.test(groups[0].tierLabel));

  return (
    <div className="max-w-[1160px] mx-auto px-5 mt-10 space-y-12">
      {groups.map((grp) => (
        <div key={grp.tierLabel} className="space-y-6">
          {showTierHeadings && (
            <div className="flex items-center gap-4">
              <h2 className="font-serif-en text-2xl sm:text-[1.75rem] font-extrabold text-[#141414] m-0 whitespace-nowrap">
                {grp.tierLabel}
              </h2>
              <div className="h-px flex-1 bg-[#E3E3DD]" aria-hidden="true" />
              <span className="text-xs font-semibold text-[#5F5F5A] tabular-nums whitespace-nowrap">
                {formatCount(grp.items.length, 'plan')}
              </span>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {grp.items.map((pkg) => {
              const resolvedCat: 'wedding' | 'outdoor' =
                categoryKey || (pkg.category === 'outdoor' ? 'outdoor' : 'wedding');
              return (
                <CompactPackageCard
                  key={pkg.id}
                  pkg={pkg}
                  categoryKey={resolvedCat}
                  fallbackCover={resolvedCat === 'outdoor' ? outdoorCover : weddingCover}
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

function PackagesSkeletonGrid() {
  return (
    <div
      className="max-w-[1160px] mx-auto px-5 mt-10 min-h-[540px] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch"
      aria-busy="true"
    >
      {[1, 2, 3].map((n) => (
        <div
          key={n}
          className="border border-[#E3E3DD] bg-white flex flex-col min-h-[480px] overflow-hidden"
        >
          <div className="aspect-[16/10] bg-[#F6F6F3] animate-pulse" />
          <div className="p-5 sm:p-6 flex flex-col flex-1 space-y-3">
            <div className="h-3.5 w-1/3 bg-[#F6F6F3] animate-pulse" />
            <div className="h-6 w-3/4 bg-[#F6F6F3] animate-pulse" />
            <div className="h-5 w-1/3 bg-[#F6F6F3] animate-pulse" />
            <div className="pt-2 space-y-2">
              <div className="h-3.5 w-full bg-[#F6F6F3] animate-pulse" />
              <div className="h-3.5 w-5/6 bg-[#F6F6F3] animate-pulse" />
              <div className="h-3.5 w-4/5 bg-[#F6F6F3] animate-pulse" />
            </div>
            <div className="mt-auto pt-5 grid grid-cols-2 gap-2.5">
              <div className="h-11 bg-[#F6F6F3] animate-pulse" />
              <div className="h-11 bg-[#F6F6F3] animate-pulse" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function PackagesPage() {
  const { settings, getBlock } = useSiteSettings();
  const { packages, packageTabs, addons, categoryCovers, loading } = useLivePackagesData();
  const { selectedPkg, openPlan, closePlan } = usePlanModalParam(packages);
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

  const selectedCat: 'wedding' | 'outdoor' =
    selectedPkg?.category === 'outdoor' ? 'outdoor' : 'wedding';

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
            <Link className="ph border border-[#E3E3DD]" to="/packages/wedding">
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
            <Link className="ph border border-[#E3E3DD]" to="/packages/outdoor">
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

        {/* Live Tabbed Compact Package Explorer */}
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
            <PackagesSkeletonGrid />
          ) : visiblePlans.length === 0 ? (
            <p className="text-center py-12 text-[#5F5F5A]">
              No packages found in this category yet.
            </p>
          ) : (
            <GroupedPlansGrid
              plans={visiblePlans}
              weddingCover={weddingCover}
              outdoorCover={outdoorCover}
              onSelect={openPlan}
            />
          )}
        </div>

        {/* Terms & Conditions Block (CMS Driven) */}
        <TermsAndConditionsSection />
      </section>

      <PackageDetailModal
        pkg={selectedPkg}
        categoryKey={selectedCat}
        fallbackCover={selectedCat === 'outdoor' ? outdoorCover : weddingCover}
        addons={addons}
        onClose={closePlan}
      />
    </div>
  );
}

export function WeddingPackagesPage() {
  const { settings, getBlock } = useSiteSettings();
  const { packages, packageTabs, addons, categoryCovers, loading } = useLivePackagesData('wedding');
  const { selectedPkg, openPlan, closePlan } = usePlanModalParam(packages);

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
          <PackagesSkeletonGrid />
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
            onSelect={openPlan}
          />
        )}

        <TermsAndConditionsSection />
      </section>

      <PackageDetailModal
        pkg={selectedPkg}
        categoryKey="wedding"
        fallbackCover={weddingCover}
        addons={addons}
        onClose={closePlan}
      />
    </div>
  );
}

export function OutdoorPackagesPage() {
  const { settings, getBlock } = useSiteSettings();
  const { packages, packageTabs, addons, categoryCovers, loading } = useLivePackagesData('outdoor');
  const { selectedPkg, openPlan, closePlan } = usePlanModalParam(packages);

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
          <PackagesSkeletonGrid />
        ) : visiblePlans.length === 0 ? (
          <p className="text-center py-12 text-[#5F5F5A]">No outdoor packages found yet.</p>
        ) : (
          <GroupedPlansGrid
            plans={visiblePlans}
            categoryKey="outdoor"
            weddingCover={weddingCover}
            outdoorCover={outdoorCover}
            onSelect={openPlan}
          />
        )}

        <TermsAndConditionsSection />
      </section>

      <PackageDetailModal
        pkg={selectedPkg}
        categoryKey="outdoor"
        fallbackCover={outdoorCover}
        addons={addons}
        onClose={closePlan}
      />
    </div>
  );
}
