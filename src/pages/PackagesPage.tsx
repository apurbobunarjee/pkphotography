import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ResilientImage } from '../components/ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import {
  MEDIA,
  OFFICIAL_PACKAGE_MODAL_META,
  PACKAGE_DEFAULT_DELIVERY,
  PACKAGE_TERMS,
  type PackageItem,
} from '../data/brand';
import type { CmsPackageTab } from '../types/cms';

function containsBengali(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

function cleanPkgPrice(raw: string): string {
  return String(raw || '')
    .replace(/^[^\d]+/, '')
    .trim();
}

function useLivePackages(category: 'wedding' | 'outdoor') {
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [packageTabs, setPackageTabs] = useState<CmsPackageTab[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      fetch(`/api/packages?category=${encodeURIComponent(category)}`, { cache: 'no-store' }).then(
        (res) => res.json()
      ),
      fetch(`/api/package-tabs?category=${encodeURIComponent(category)}`, {
        cache: 'no-store',
      }).then((res) => res.json()),
    ])
      .then(([pkgData, tabData]) => {
        if (!active) return;
        setPackages(Array.isArray(pkgData?.packages) ? (pkgData.packages as PackageItem[]) : []);
        setPackageTabs(
          Array.isArray(tabData?.tabs) ? (tabData.tabs as CmsPackageTab[]) : []
        );
      })
      .catch(() => {
        if (active) {
          setPackages([]);
          setPackageTabs([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [category]);

  return { packages, packageTabs, loading };
}

function PackageDetailsModal({
  pkg,
  categoryKey,
  onClose,
}: {
  pkg: PackageItem | null;
  categoryKey: 'wedding' | 'outdoor';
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
  const termsRaw = getBlock('packages.terms.body', '');
  const termsLines = termsRaw
    ? termsRaw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    : PACKAGE_TERMS;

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

  const cleanedPrice = cleanPkgPrice(pkg.priceDisplay) || pkg.priceDisplay;
  const categoryLabel = categoryKey === 'outdoor' ? 'Outdoor' : 'Wedding Packages';
  const displayName =
    categoryKey === 'outdoor' ? pkg.title : `${pkg.subCategory} — ${pkg.title}`;
  const wizardValue =
    categoryKey === 'outdoor'
      ? `${pkg.title} — ${cleanedPrice}`
      : `${pkg.subCategory} — ${pkg.title} — ${cleanedPrice}`;

  const bookParams = new URLSearchParams({
    fromPackage: '1',
    category: categoryLabel,
    packageId: String(pkg.id),
    package: wizardValue,
    displayName,
    price: cleanedPrice,
  });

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
          <p className="font-bn text-sm text-[#5F5F5A] -mt-2 mb-2">{pkg.titleBn}</p>
        )}
        <p className="m-price">{pkg.priceDisplay}</p>

        <h4>Photo Service</h4>
        <ul>
          {photoService.map((line, idx) => (
            <li key={`photo-${idx}`}>{line}</li>
          ))}
        </ul>

        <h4>Video Service</h4>
        <ul>
          {videoService.map((line, idx) => (
            <li key={`video-${idx}`}>{line}</li>
          ))}
        </ul>

        <h4>Delivery Service</h4>
        <ul>
          {deliveryService.map((line, idx) => (
            <li key={`delivery-${idx}`}>{line}</li>
          ))}
        </ul>

        <h4>{termsHeading}</h4>
        <ul>
          {termsLines.map((line, idx) => (
            <li key={`term-${idx}`}>{line}</li>
          ))}
        </ul>

        <div className="m-book">
          <Link
            className="btn-outline"
            to={`/book?${bookParams.toString()}`}
            onClick={onClose}
          >
            Book us now!
          </Link>
        </div>
      </div>
    </div>,
    document.body
  );
}

function PlanCard({
  pkg,
  onOpenDetails,
}: {
  pkg: PackageItem;
  onOpenDetails: (pkg: PackageItem) => void;
}) {
  const isBnTitle = containsBengali(pkg.title);
  return (
    <div className="plan">
      {pkg.coverImageUrl && (
        <div className="mb-4 overflow-hidden aspect-[4/3] bg-[#F6F6F3]">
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
        <p className="font-bn text-xs text-[#5F5F5A] -mt-2 mb-2">{pkg.titleBn}</p>
      )}
      <p className="price">{pkg.priceDisplay}</p>
      <ul>
        {pkg.highlights.map((spec, idx) => (
          <li key={`${pkg.id}-spec-${idx}`}>{spec}</li>
        ))}
      </ul>
      <button
        className="btn-outline"
        type="button"
        onClick={() => onOpenDetails(pkg)}
      >
        Details
      </button>
    </div>
  );
}

export function PackagesPage() {
  const { settings, getBlock } = useSiteSettings();
  const [liveCovers, setLiveCovers] = useState<{ wedding?: string; outdoor?: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/packages', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active || !data?.categoryCovers) return;
        setLiveCovers({
          wedding: String(data.categoryCovers.wedding || '').trim(),
          outdoor: String(data.categoryCovers.outdoor || '').trim(),
        });
      })
      .catch(() => {
        /* fall back gracefully to settings context */
      });
    return () => {
      active = false;
    };
  }, []);

  const weddingCover =
    (liveCovers ? liveCovers.wedding : settings.pkg_cover_wedding?.trim()) || MEDIA.outdoorForest;
  const outdoorCover =
    (liveCovers ? liveCovers.outdoor : settings.pkg_cover_outdoor?.trim()) || MEDIA.sreemangalTea;

  const pageTitle = getBlock('packages.page.title', 'Find the Right Plan');
  const pageIntro = getBlock(
    'packages.page.intro',
    'We believe in transparency and clarity, which is why our pricing is straightforward and easy to understand. Contact us to learn more about our pricing options and to book your next photography session'
  );
  const weddingTitle = getBlock('packages.wedding.title', 'Wedding Packages');
  const outdoorTitle = getBlock('packages.outdoor.title', 'Outdoor');

  return (
    <div className="pk-page-animate">
      <section className="page-sec">
        <h1 className="sec-title-sans">{pageTitle}</h1>
        <p className="sec-intro">{pageIntro}</p>
        <div className="pkg-cards">
          <figure className="pkg-card">
            <Link className="ph" to="/packages/wedding">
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
          <figure className="pkg-card">
            <Link className="ph" to="/packages/outdoor">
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
      </section>
    </div>
  );
}

export function WeddingPackagesPage() {
  const { getBlock } = useSiteSettings();
  const { packages, packageTabs, loading } = useLivePackages('wedding');
  const [selectedPkg, setSelectedPkg] = useState<PackageItem | null>(null);

  const tabs = useMemo(() => {
    return packageTabs.map((t) => t.name);
  }, [packageTabs]);

  const [activeTab, setActiveTab] = useState<string>('');

  useEffect(() => {
    if (tabs.length > 0 && !tabs.includes(activeTab)) {
      setActiveTab(tabs[0]);
    } else if (tabs.length === 0) {
      setActiveTab('');
    }
  }, [tabs, activeTab]);

  const visiblePlans = useMemo(() => {
    if (!activeTab) return [];
    return packages.filter((p) => p.subCategory === activeTab);
  }, [packages, activeTab]);

  const weddingTitle = getBlock('packages.wedding.title', 'Wedding Photography Packages');
  const weddingIntro = getBlock(
    'packages.wedding.intro',
    'Make your special day unforgettable with our professional wedding photography services. We capture every beautiful moment, genuine emotion, and precious memory of your wedding with creativity and passion. Let us turn your love story into timeless memories that you will cherish forever. Contact us today to explore our wedding packages!'
  );

  return (
    <div className="pk-page-animate">
      <section className="page-sec">
        <div className="back-row">
          <Link className="back-link" to="/packages">
            ← All Packages
          </Link>
        </div>

        <h1 className="sec-title-sans" style={{ marginTop: '10px' }}>
          {weddingTitle}
        </h1>
        <p className="sec-intro">{weddingIntro}</p>

        {tabs.length > 0 && (
          <div className="tabs">
            {tabs.map((tab) => (
              <button
                key={tab}
                type="button"
                className={`tab-btn${containsBengali(tab) ? ' bn' : ''}${
                  activeTab === tab ? ' active' : ''
                }`}
                onClick={() => setActiveTab(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
        )}

        <div className="plan-grid">
          {loading ? (
            <div className="col-span-full text-center py-12 text-[#5f5f5a]">
              Loading packages…
            </div>
          ) : visiblePlans.length === 0 ? (
            <div className="col-span-full text-center py-12 text-[#5f5f5a]">
              No packages found in this category yet.
            </div>
          ) : (
            visiblePlans.map((pkg) => (
              <PlanCard key={pkg.id} pkg={pkg} onOpenDetails={setSelectedPkg} />
            ))
          )}
        </div>
      </section>

      <PackageDetailsModal
        pkg={selectedPkg}
        categoryKey="wedding"
        onClose={() => setSelectedPkg(null)}
      />
    </div>
  );
}

export function OutdoorPackagesPage() {
  const { getBlock } = useSiteSettings();
  const { packages, packageTabs, loading } = useLivePackages('outdoor');
  const [selectedPkg, setSelectedPkg] = useState<PackageItem | null>(null);

  const tabs = useMemo(() => {
    return packageTabs.map((t) => t.name);
  }, [packageTabs]);

  const [activeTab, setActiveTab] = useState<string>('');

  useEffect(() => {
    if (tabs.length > 0 && !tabs.includes(activeTab)) {
      setActiveTab(tabs[0]);
    } else if (tabs.length === 0) {
      setActiveTab('');
    }
  }, [tabs, activeTab]);

  const visiblePlans = useMemo(() => {
    if (!activeTab) return [];
    return packages.filter((p) => p.subCategory === activeTab);
  }, [packages, activeTab]);

  const outdoorTitle = getBlock('packages.outdoor.title', 'Outdoor Packages');
  const outdoorIntro = getBlock(
    'packages.outdoor.intro',
    'Capture your love story amidst breathtaking nature and architectural wonders. Our Pre and Post-Wedding Packages offer stunning backdrops in exotic locations. From serene beaches to majestic mountains, our skilled photographers will create timeless works of art. Book now and embark on an unforgettable journey to preserve your love forever.'
  );

  return (
    <div className="pk-page-animate">
      <section className="page-sec">
        <div className="back-row">
          <Link className="back-link" to="/packages">
            ← All Packages
          </Link>
        </div>

        <h1 className="sec-title-sans" style={{ marginTop: '10px' }}>
          {outdoorTitle}
        </h1>
        <p className="sec-intro">{outdoorIntro}</p>

        {tabs.length > 0 && (
          <div className="tabs">
            {tabs.map((tab) => (
              <button
                key={tab}
                type="button"
                className={`tab-btn${containsBengali(tab) ? ' bn' : ''}${
                  activeTab === tab ? ' active' : ''
                }`}
                onClick={() => setActiveTab(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
        )}

        <div className="plan-grid">
          {loading ? (
            <div className="col-span-full text-center py-12 text-[#5f5f5a]">
              Loading packages…
            </div>
          ) : visiblePlans.length === 0 ? (
            <div className="col-span-full text-center py-12 text-[#5f5f5a]">
              No outdoor packages found yet.
            </div>
          ) : (
            visiblePlans.map((pkg) => (
              <PlanCard key={pkg.id} pkg={pkg} onOpenDetails={setSelectedPkg} />
            ))
          )}
        </div>
      </section>

      <PackageDetailsModal
        pkg={selectedPkg}
        categoryKey="outdoor"
        onClose={() => setSelectedPkg(null)}
      />
    </div>
  );
}
