import { ArrowRight, Check, Clock, Sparkles, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ResilientImage } from '../components/ResilientImage';
import { BRAND, MEDIA } from '../data/brand';
import type { CmsPackage, CmsPackageAddon } from '../types/cms';

function formatBdt(amount: number): string {
  return `${Math.max(0, Math.round(amount || 0)).toLocaleString('en-IN')} BDT`;
}

function buildBookUrl(pkg: CmsPackage): string {
  return `/book?packageId=${pkg.id}&package=${encodeURIComponent(`${pkg.title} (${pkg.priceDisplay})`)}`;
}

function PackageDetailModal({
  pkg,
  onClose,
}: {
  pkg: CmsPackage | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!pkg) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pkg, onClose]);

  if (!pkg) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={pkg.title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white border border-[#E3E3DD] my-auto overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#101010] text-white px-6 sm:px-8 py-6 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-[#E9B949] font-bn">{pkg.subCategory}</p>
            <h3 className="font-bn text-xl sm:text-2xl font-semibold text-white">{pkg.title}</h3>
            {pkg.subtitle && <p className="font-bn text-sm text-white/70">{pkg.subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close package details"
            className="w-9 h-9 text-white/75 hover:text-[#E9B949] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-4 pb-5 border-b border-[#E3E3DD]">
            <p className="font-bn text-2xl sm:text-3xl font-bold text-[#A97A1D] tabular-nums">
              {pkg.priceDisplay}
            </p>
            <div className="text-xs sm:text-sm text-[#5F5F5A] font-bn space-y-1">
              <p className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#A97A1D] shrink-0" />
                <span>{pkg.teamSummary}</span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#A97A1D] shrink-0" />
                <span>{pkg.coverageHours || pkg.duration}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h4 className="text-xs font-semibold tracking-[0.16em] text-[#141414]">
                COVERAGE HIGHLIGHTS
              </h4>
              <ul className="space-y-2.5 text-sm text-[#5F5F5A] font-bn">
                {pkg.highlights.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#A97A1D] shrink-0 mt-1" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold tracking-[0.16em] text-[#141414]">
                DELIVERABLES
              </h4>
              <ul className="space-y-2.5 text-sm text-[#5F5F5A] font-bn">
                {pkg.deliverables.map((item, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#A97A1D] shrink-0 mt-1" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="pt-5 border-t border-[#E3E3DD] flex flex-wrap items-center justify-between gap-4">
            <a
              href={BRAND.phoneHref}
              className="text-sm text-[#5F5F5A] hover:text-[#A97A1D] tabular-nums"
            >
              Questions? Call {BRAND.phoneDisplay}
            </a>
            <Link
              to={buildBookUrl(pkg)}
              onClick={onClose}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#E9B949] text-[#141414] text-sm font-semibold hover:bg-[#141414] hover:text-white transition-colors whitespace-nowrap"
            >
              Book This Package
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function PackageCard({
  pkg,
  onSelectDetails,
}: {
  pkg: CmsPackage;
  onSelectDetails: (pkg: CmsPackage) => void;
}) {
  return (
    <article
      className={`bg-white border flex flex-col justify-between p-7 sm:p-8 transition-colors ${
        pkg.isFeatured || pkg.isPopular ? 'border-[#A97A1D]' : 'border-[#E3E3DD]'
      }`}
    >
      <div className="space-y-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bn text-[#5F5F5A]">{pkg.subCategory}</span>
            {(pkg.isFeatured || pkg.isPopular) && (
              <span className="text-[#A97A1D] font-semibold tracking-wider">MOST POPULAR</span>
            )}
          </div>
          <h3 className="font-bn text-xl sm:text-2xl font-semibold text-[#141414] leading-snug">
            {pkg.title}
          </h3>
          {pkg.subtitle && <p className="font-bn text-sm text-[#5F5F5A]">{pkg.subtitle}</p>}
        </div>

        <div className="py-4 border-y border-[#E3E3DD]">
          <p className="font-bn text-2xl sm:text-3xl font-bold text-[#A97A1D] tabular-nums">
            {pkg.priceDisplay}
          </p>
        </div>

        <div className="space-y-2 text-sm text-[#141414] font-bn">
          <p className="flex items-start gap-2.5">
            <Users className="w-4 h-4 text-[#A97A1D] shrink-0 mt-1" />
            <span>{pkg.teamSummary}</span>
          </p>
          <p className="flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-[#A97A1D] shrink-0 mt-1" />
            <span>{pkg.coverageHours || pkg.duration}</span>
          </p>
        </div>

        <ul className="space-y-2 text-sm text-[#5F5F5A] font-bn pt-1">
          {pkg.highlights.slice(0, 4).map((line, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <Check className="w-4 h-4 text-[#A97A1D] shrink-0 mt-1" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="pt-8 mt-6 border-t border-[#E3E3DD] flex items-center gap-3">
        <button
          type="button"
          onClick={() => onSelectDetails(pkg)}
          className="flex-1 py-2.5 px-4 border border-[#141414] text-[#141414] text-sm font-medium hover:border-[#A97A1D] hover:text-[#A97A1D] transition-colors whitespace-nowrap cursor-pointer"
        >
          Details
        </button>
        <Link
          to={buildBookUrl(pkg)}
          className="flex-1 py-2.5 px-4 bg-[#141414] text-white text-sm font-medium text-center hover:bg-[#A97A1D] transition-colors whitespace-nowrap"
        >
          Book This Package
        </Link>
      </div>
    </article>
  );
}

/* Main /packages hub page — connected to live /api/packages and /api/package-addons */
export function PackagesPage() {
  const [addons, setAddons] = useState<CmsPackageAddon[]>([]);
  const [customPackages, setCustomPackages] = useState<CmsPackage[]>([]);
  const [selectedPkg, setSelectedPkg] = useState<CmsPackage | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/package-addons').then((r) => r.json()).catch(() => ({ addons: [] })),
      fetch('/api/packages?category=custom').then((r) => r.json()).catch(() => ({ packages: [] })),
    ]).then(([addonData, customData]) => {
      if (!active) return;
      if (Array.isArray(addonData.addons)) setAddons(addonData.addons);
      if (Array.isArray(customData.packages)) setCustomPackages(customData.packages);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="bg-white py-20 sm:py-24 px-6">
      <div className="max-w-[1160px] mx-auto space-y-16">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <p className="text-xs tracking-[0.24em] text-[#A97A1D] font-semibold">
            FIND THE RIGHT PLAN
          </p>
          <h1 className="font-serif-en text-3xl sm:text-5xl text-[#141414]">
            Photography &amp; Cinematography Packages
          </h1>
          <p className="text-sm sm:text-base text-[#5F5F5A]">
            Transparent, thoughtfully structured plans crafted for multi-day Bangladeshi weddings
            and golden-hour outdoor sessions in Sreemangal and nationwide.
          </p>
        </div>

        {/* 2 Large Category Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10">
          <Link
            to="/packages/wedding"
            className="group relative aspect-[4/3] overflow-hidden bg-[#101010] border border-[#E3E3DD] flex items-end"
          >
            <ResilientImage
              src={MEDIA.heroMandap}
              alt="Wedding Packages — Premium, Sonaton, and Muslim celebrations"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
            <div className="relative z-10 p-8 sm:p-10 text-white space-y-2 w-full">
              <p className="text-xs tracking-[0.2em] text-[#E9B949]">
                PREMIUM · SONATON · MUSLIM
              </p>
              <h2 className="font-serif-en text-3xl sm:text-4xl">Wedding Packages</h2>
              <p className="text-sm text-white/80 max-w-md">
                Multi-day Gaye Holud, Wedding, Nikah, and Reception coverage with senior teams and
                4K cinema films.
              </p>
              <span className="inline-flex items-center gap-2 pt-3 text-sm font-medium text-[#E9B949] group-hover:text-white transition-colors">
                Explore Wedding Plans
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </Link>

          <Link
            to="/packages/outdoor"
            className="group relative aspect-[4/3] overflow-hidden bg-[#101010] border border-[#E3E3DD] flex items-end"
          >
            <ResilientImage
              src={MEDIA.sreemangalTea}
              alt="Outdoor Pre Wedding and Post Wedding Packages in Sreemangal"
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
            <div className="relative z-10 p-8 sm:p-10 text-white space-y-2 w-full">
              <p className="font-bn text-xs text-[#E9B949]">প্রি ওয়েডিং / পোস্ট ওয়েডিং</p>
              <h2 className="font-serif-en text-3xl sm:text-4xl">Outdoor</h2>
              <p className="text-sm text-white/80 max-w-md">
                Golden-hour couple photography &amp; promo films across Sreemangal’s misty tea
                gardens, Lawachara, and resorts.
              </p>
              <span className="inline-flex items-center gap-2 pt-3 text-sm font-medium text-[#E9B949] group-hover:text-white transition-colors">
                Explore Outdoor Plans
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </Link>
        </div>

        {/* Optional Custom Packages (if admin adds any) */}
        {customPackages.length > 0 && (
          <section className="space-y-6">
            <div className="space-y-1">
              <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">
                BESPOKE STUDIO PLANS
              </p>
              <h2 className="font-serif-en text-3xl text-[#141414]">Custom Event Packages</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
              {customPackages.map((pkg) => (
                <PackageCard key={pkg.id} pkg={pkg} onSelectDetails={setSelectedPkg} />
              ))}
            </div>
          </section>
        )}

        {/* Live Studio Add-Ons Section */}
        {addons.length > 0 && (
          <section className="space-y-6 pt-4 border-t border-[#E3E3DD]">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs tracking-[0.22em] text-[#A97A1D] font-semibold">
                  ENHANCE YOUR COVERAGE
                </p>
                <h2 className="font-serif-en text-2xl sm:text-3xl text-[#141414]">
                  Optional Studio Add-Ons
                </h2>
                <p className="font-bn text-sm text-[#5F5F5A]">
                  যেকোনো প্যাকেজের সাথে আপনার প্রয়োজন অনুযায়ী অতিরিক্ত সেবা যোগ করুন।
                </p>
              </div>
              <Link
                to="/book"
                className="text-sm font-medium text-[#A97A1D] hover:text-[#141414] whitespace-nowrap"
              >
                Customize on Book Us →
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {addons.map((addon) => (
                <div
                  key={addon.id}
                  className="bg-[#F6F6F3] border border-[#E3E3DD] p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <p className="text-sm font-semibold text-[#141414] flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-[#A97A1D] shrink-0" />
                      <span>{addon.name}</span>
                    </p>
                    {addon.nameBn && (
                      <p className="font-bn text-xs text-[#5F5F5A]">{addon.nameBn}</p>
                    )}
                    {addon.description && (
                      <p className="text-xs text-[#5F5F5A] leading-relaxed pt-1">
                        {addon.description}
                      </p>
                    )}
                  </div>
                  <p className="text-lg font-bold text-[#A97A1D] tabular-nums pt-3 border-t border-[#E3E3DD]">
                    + {formatBdt(addon.priceBdt)}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Custom Quote Notice */}
        <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1">
            <h3 className="font-serif-en text-2xl text-[#141414]">
              Need a customized destination plan?
            </h3>
            <p className="text-sm text-[#5F5F5A]">
              Combine multi-city events, additional cinematographers, or bespoke album prints.
            </p>
          </div>
          <Link
            to="/book"
            className="px-6 py-3 bg-[#141414] text-white text-sm font-medium hover:bg-[#A97A1D] transition-colors whitespace-nowrap"
          >
            Request Custom Quote
          </Link>
        </div>
      </div>

      <PackageDetailModal pkg={selectedPkg} onClose={() => setSelectedPkg(null)} />
    </div>
  );
}

/* /packages/wedding */
export function WeddingPackagesPage() {
  const [activeTab, setActiveTab] = useState<'Premium' | 'Sonaton' | 'Muslim'>('Premium');
  const [packages, setPackages] = useState<CmsPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPkg, setSelectedPkg] = useState<CmsPackage | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/packages?category=wedding')
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.packages)) {
          setPackages(data.packages);
        }
      })
      .catch(() => {
        if (active) setPackages([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = packages.filter((p) => p.subCategory === activeTab);

  return (
    <div className="bg-[#F6F6F3] min-h-[70vh] py-16 sm:py-20 px-6">
      <div className="max-w-[1160px] mx-auto space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-[#5F5F5A]">
              <Link to="/packages" className="hover:text-[#A97A1D]">
                Packages
              </Link>
              <span>/</span>
              <span className="text-[#A97A1D] font-medium">Wedding Packages</span>
            </div>
            <h1 className="font-serif-en text-3xl sm:text-5xl text-[#141414]">
              Wedding Packages
            </h1>
            <p className="font-bn text-sm sm:text-base text-[#5F5F5A]">
              আপনার অনুষ্ঠানের ধরন অনুযায়ী সেরা প্যাকেজটি বেছে নিন।
            </p>
          </div>

          <Link
            to="/packages/outdoor"
            className="text-sm font-medium text-[#A97A1D] hover:text-[#141414] transition-colors whitespace-nowrap"
          >
            View Outdoor Packages →
          </Link>
        </div>

        {/* 3 Category Tabs: Premium, Sonaton, Muslim */}
        <div
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E3E3DD]"
          role="tablist"
          aria-label="Wedding package categories"
        >
          {(['Premium', 'Sonaton', 'Muslim'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`px-6 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === tab
                  ? 'bg-[#101010] text-[#E9B949]'
                  : 'text-[#5F5F5A] hover:text-[#141414]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-[460px] bg-white border border-[#E3E3DD] animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-7">
            {filtered.map((pkg) => (
              <PackageCard key={pkg.id} pkg={pkg} onSelectDetails={setSelectedPkg} />
            ))}
          </div>
        )}
      </div>

      <PackageDetailModal pkg={selectedPkg} onClose={() => setSelectedPkg(null)} />
    </div>
  );
}

/* /packages/outdoor */
export function OutdoorPackagesPage() {
  const [packages, setPackages] = useState<CmsPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPkg, setSelectedPkg] = useState<CmsPackage | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/packages?category=outdoor')
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.packages)) {
          setPackages(data.packages);
        }
      })
      .catch(() => {
        if (active) setPackages([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="bg-[#F6F6F3] min-h-[70vh] py-16 sm:py-20 px-6">
      <div className="max-w-[1160px] mx-auto space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-[#5F5F5A]">
              <Link to="/packages" className="hover:text-[#A97A1D]">
                Packages
              </Link>
              <span>/</span>
              <span className="text-[#A97A1D] font-medium">Outdoor</span>
            </div>
            <h1 className="font-serif-en text-3xl sm:text-5xl text-[#141414]">
              Outdoor Packages
            </h1>
            <p className="font-bn text-sm sm:text-base text-[#5F5F5A]">
              শ্রীমঙ্গলের চা-বাগান, রিসোর্ট এবং প্রাকৃতিক লোকেশনে কাপল ফটোগ্রাফি ও সিনেমাটোগ্রাফি।
            </p>
          </div>

          <Link
            to="/packages/wedding"
            className="text-sm font-medium text-[#A97A1D] hover:text-[#141414] transition-colors whitespace-nowrap"
          >
            View Wedding Packages →
          </Link>
        </div>

        {/* Active Bengali Sub-Tab */}
        <div className="inline-flex items-center p-1 bg-white border border-[#E3E3DD]">
          <span className="px-6 py-2.5 text-sm font-bn font-semibold bg-[#101010] text-[#E9B949]">
            প্রি ওয়েডিং / পোস্ট ওয়েডিং
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl">
            {[1, 2].map((i) => (
              <div key={i} className="h-[440px] bg-white border border-[#E3E3DD] animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl">
            {packages.map((pkg) => (
              <PackageCard key={pkg.id} pkg={pkg} onSelectDetails={setSelectedPkg} />
            ))}
          </div>
        )}
      </div>

      <PackageDetailModal pkg={selectedPkg} onClose={() => setSelectedPkg(null)} />
    </div>
  );
}
