import { ArrowRight, ChevronDown, Phone } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { Reveal } from '../components/Reveal';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND, HERO_SLIDES, type PackageItem } from '../data/brand';
import type { CmsAlbum, CmsHeroSlide, CmsPackageTab, FaqItemRecord } from '../types/cms';

interface DisplayHeroSlide {
  id: number | string;
  imageUrl: string;
  alt: string;
  objectPosition?: string;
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

export function HomePage() {
  const { settings, getBlock } = useSiteSettings();
  const [heroSlides, setHeroSlides] = useState<DisplayHeroSlide[]>(() =>
    HERO_SLIDES.map((s) => ({
      id: s.id,
      imageUrl: s.image,
      alt: s.alt,
      objectPosition: s.objectPosition,
    }))
  );
  const [cmsAlbums, setCmsAlbums] = useState<CmsAlbum[]>([]);
  const [loadingStories, setLoadingStories] = useState(true);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [packageTabs, setPackageTabs] = useState<CmsPackageTab[]>([]);
  const [activePkgTabKey, setActivePkgTabKey] = useState<string>('');
  const [faqs, setFaqs] = useState<FaqItemRecord[]>([]);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Infinite-loop horizontal carousel state
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIdx, setActiveIdx] = useState(0);
  const idxRef = useRef(0);
  const animatingRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;

    fetch('/api/hero-slides', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active || !Array.isArray(data?.slides) || data.slides.length === 0) return;
        const mapped: DisplayHeroSlide[] = (data.slides as CmsHeroSlide[]).map((s, idx) => ({
          id: s.id,
          imageUrl: s.imageUrl,
          alt: s.title || s.subtitle || 'Photograph by the PK Photography team',
          objectPosition: HERO_SLIDES[idx % HERO_SLIDES.length]?.objectPosition || 'center 30%',
        }));
        setHeroSlides(mapped);
      })
      .catch(() => {
        /* keep bundled fallback slides */
      });

    setLoadingStories(true);
    fetch('/api/albums?featured=true', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setCmsAlbums(Array.isArray(data?.albums) ? (data.albums as CmsAlbum[]) : []);
      })
      .catch(() => {
        if (active) setCmsAlbums([]);
      })
      .finally(() => {
        if (active) setLoadingStories(false);
      });

    Promise.all([
      fetch('/api/packages', { cache: 'no-store' }).then((r) => r.json()),
      fetch('/api/package-tabs', { cache: 'no-store' }).then((r) => r.json()),
    ])
      .then(([pkgData, tabData]) => {
        if (!active) return;
        const loadedPkgs = Array.isArray(pkgData?.packages)
          ? (pkgData.packages as PackageItem[])
          : [];
        const loadedTabs = Array.isArray(tabData?.tabs)
          ? (tabData.tabs as CmsPackageTab[])
          : [];
        setPackages(loadedPkgs);
        setPackageTabs(loadedTabs);
      })
      .catch(() => {
        if (active) {
          setPackages([]);
          setPackageTabs([]);
        }
      });

    fetch('/api/faqs', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active || !Array.isArray(data?.faqs)) return;
        setFaqs(data.faqs as FaqItemRecord[]);
      })
      .catch(() => {
        if (active) setFaqs([]);
      });

    return () => {
      active = false;
    };
  }, []);

  const totalSlides = heroSlides.length;

  // Build cloned slide list: [lastClone, ...realSlides, firstClone]
  const renderedSlides = useMemo(() => {
    if (heroSlides.length <= 1) return heroSlides;
    return [
      { ...heroSlides[heroSlides.length - 1], id: `clone-last-${heroSlides[heroSlides.length - 1].id}` },
      ...heroSlides,
      { ...heroSlides[0], id: `clone-first-${heroSlides[0].id}` },
    ];
  }, [heroSlides]);

  const setTrackX = useCallback((pos: number, animate: boolean) => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    const sampleSlide = track.children[1] || track.children[0];
    if (!sampleSlide) return;
    const vw = viewport.clientWidth;
    const sw = sampleSlide.getBoundingClientRect().width;
    const x = vw / 2 - (pos * sw + sw / 2);
    track.style.transition = animate ? 'transform 0.65s cubic-bezier(0.25, 0.8, 0.3, 1)' : 'none';
    track.style.transform = `translateX(${x}px)`;
  }, []);

  const goToSlide = useCallback(
    (nextIndex: number) => {
      if (totalSlides <= 1 || animatingRef.current) return;
      idxRef.current = nextIndex;
      animatingRef.current = true;
      setTrackX(nextIndex + 1, true);
      const normalized = ((nextIndex % totalSlides) + totalSlides) % totalSlides;
      setActiveIdx(normalized);

      window.setTimeout(() => {
        if (idxRef.current >= totalSlides) {
          idxRef.current = 0;
          setTrackX(1, false);
        } else if (idxRef.current < 0) {
          idxRef.current = totalSlides - 1;
          setTrackX(totalSlides, false);
        }
        setActiveIdx(idxRef.current);
        animatingRef.current = false;
      }, 680);
    },
    [totalSlides, setTrackX]
  );

  const restartAutoplay = useCallback(() => {
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    if (totalSlides <= 1) return;
    timerRef.current = window.setInterval(() => {
      goToSlide(idxRef.current + 1);
    }, 5000);
  }, [totalSlides, goToSlide]);

  useEffect(() => {
    idxRef.current = 0;
    setActiveIdx(0);
    const frame = window.requestAnimationFrame(() => {
      setTrackX(totalSlides > 1 ? 1 : 0, false);
    });
    const onResize = () => {
      setTrackX(totalSlides > 1 ? idxRef.current + 1 : 0, false);
    };
    window.addEventListener('resize', onResize);
    restartAutoplay();

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, [totalSlides, setTrackX, restartAutoplay]);

  // Live database-driven featured stories
  const featuredStories = useMemo(
    () =>
      cmsAlbums.map((album) => ({
        id: album.id,
        slug: album.slug,
        title: album.title,
        categoryName: album.categoryName || 'Wedding Story',
        location: album.location || '',
        mediaCount: album.mediaCount || 0,
        subAlbumCount: album.subAlbumCount || album.subAlbums?.length || 0,
        cover: album.coverLargeUrl || album.coverMediumUrl || album.coverThumbUrl || '',
        coverAlt: `${album.title} — photographed by PK Photography`,
      })),
    [cmsAlbums]
  );

  // Ordered package teaser tabs (wedding tabs first, then outdoor tabs)
  const orderedPkgTabs = useMemo(() => {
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
    if (orderedPkgTabs.length > 0 && !orderedPkgTabs.some((t) => t.key === activePkgTabKey)) {
      setActivePkgTabKey(orderedPkgTabs[0].key);
    }
  }, [orderedPkgTabs, activePkgTabKey]);

  const activePkgTab = useMemo(
    () => orderedPkgTabs.find((t) => t.key === activePkgTabKey) || orderedPkgTabs[0] || null,
    [orderedPkgTabs, activePkgTabKey]
  );

  const teaserPackages = useMemo(() => {
    if (!activePkgTab) return packages.slice(0, 3);
    return packages
      .filter(
        (p) => p.category === activePkgTab.category && p.subCategory === activePkgTab.name
      )
      .slice(0, 3);
  }, [packages, activePkgTab]);

  // CMS content blocks (100% live from Phase 3A)
  const customLogoUrl = settings.logo_url?.trim() || '';
  const heroEyebrow = getBlock(
    'home.hero.eyebrow',
    'Wedding Photography & Cinematography · Bangladesh'
  );
  const heroHeadline = getBlock(
    'home.hero.headline',
    'Others Capture Images, We Capture Emotions'
  );
  const heroSubtext = getBlock(
    'home.hero.subtext',
    'Timeless wedding photography and 4K cinematography from Sreemangal to venues across Bangladesh.'
  );
  const heroCtaLabel = getBlock('home.hero.cta_label', 'Book Your Date');
  const heroCtaUrl = getBlock('home.hero.cta_url', '/book') || '/book';

  const introEyebrow = getBlock('home.intro.eyebrow', 'PK Photography · পিকে ফটোগ্রাফি');
  const introTitleEn = getBlock('home.intro.title', 'PK Photography', 'en');
  const introTitleBn = getBlock('home.intro.title', 'পিকে ফটোগ্রাফি', 'bn');
  const introTagline = getBlock('home.intro.tagline', 'Others Capture Images, We Capture Emotions');
  const introBody = getBlock(
    'home.intro.body',
    'Welcome to PK Photography, a wedding photography & cinematography studio from Sreemangal, Bangladesh. Since 2016, our team has been telling the stories of weddings and celebrations — from the tea gardens of Sreemangal to wedding halls across the country.'
  );

  const featuredHeading = getBlock('home.featured.heading', 'Featured Stories');
  const featuredSubtext = getBlock(
    'home.featured.subtext',
    'Real weddings and celebrations, photographed by our own team.'
  );

  const packagesTitle = getBlock('packages.page.title', 'Find the Right Plan');
  const packagesIntro = getBlock(
    'packages.page.intro',
    'Transparent Bangladeshi wedding photography, cinematography, and outdoor portrait packages.'
  );

  const whyUsTitle = getBlock('why_us.page.title', 'Why Us');
  const whyUsIntro = getBlock(
    'why_us.page.intro',
    'We are PK Photography — a dedicated team of wedding photographers and cinematographers based in Sreemangal, documenting celebrations across Bangladesh since 2016.'
  );

  const bookTitle = getBlock('book.page.title', 'Book Us');
  const bookIntro = getBlock(
    'book.page.intro',
    'Select your wedding or shoot dates, review transparent packages, and reserve your dates directly with our studio.'
  );
  const phoneDisplay = getBlock('contact.phone', settings.phone || BRAND.phoneDisplay);
  const phoneHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '') || '+8801617666229'}`;

  const promoImageUrl = getBlock('home.media.promo_image', '').trim();
  const showreelVideoUrl = getBlock('home.media.showreel_video', '').trim();
  const ambientAudioUrl = getBlock('home.media.ambient_audio', '').trim();

  const homeFaqs = useMemo(() => faqs.slice(0, 6), [faqs]);

  return (
    <div className="pk-page-animate">
      {/* ================= 1. HERO : Clean 3-Photo Infinite Carousel (Zero Overlay Text) ================= */}
      <section className="hero" aria-label="PK Photography photo carousel">
        <div
          className="hero-viewport"
          ref={viewportRef}
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0]?.clientX ?? null;
            if (timerRef.current !== null) window.clearInterval(timerRef.current);
          }}
          onTouchEnd={(e) => {
            if (touchStartXRef.current === null) return;
            const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartXRef.current;
            if (Math.abs(dx) > 42) {
              goToSlide(idxRef.current + (dx < 0 ? 1 : -1));
            }
            touchStartXRef.current = null;
            restartAutoplay();
          }}
        >
          <div className="hero-track" ref={trackRef}>
            {renderedSlides.map((slide, idx) => (
              <div className="hslide" key={`${slide.id}-${idx}`}>
                <ResilientImage
                  src={slide.imageUrl}
                  alt={slide.alt}
                  loading={idx <= 2 ? 'eager' : 'lazy'}
                  className="w-full h-full object-cover block"
                  style={slide.objectPosition ? { objectPosition: slide.objectPosition } : undefined}
                />
              </div>
            ))}
          </div>

          {totalSlides > 1 && (
            <>
              <button
                className="hero-arrow prev"
                type="button"
                aria-label="Previous photo"
                onClick={() => {
                  goToSlide(idxRef.current - 1);
                  restartAutoplay();
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
              <button
                className="hero-arrow next"
                type="button"
                aria-label="Next photo"
                onClick={() => {
                  goToSlide(idxRef.current + 1);
                  restartAutoplay();
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </>
          )}
        </div>

        <div className="hero-dots" role="tablist" aria-label="Carousel photos">
          {heroSlides.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              role="tab"
              aria-selected={idx === activeIdx}
              aria-label={`Go to photo ${idx + 1}`}
              className={idx === activeIdx ? 'active' : ''}
              onClick={() => {
                goToSlide(idx);
                restartAutoplay();
              }}
            />
          ))}
        </div>
      </section>

      {/* ================= 2. HERO CTA BLOCK (Below Carousel, Never Overlaid) ================= */}
      <section
        className="bg-white border-b border-[#E3E3DD] py-10 sm:py-14 px-5"
        aria-label="Studio introduction and booking"
      >
        <div className="max-w-[880px] mx-auto text-center space-y-4">
          <p className="text-xs sm:text-sm font-semibold tracking-[0.16em] text-[#A97A1D] m-0">
            {heroEyebrow}
          </p>
          <h1 className="font-serif-en font-extrabold text-[clamp(2rem,4.8vw,3.35rem)] leading-[1.13] tracking-[-0.015em] text-[#141414] m-0 [text-wrap:balance]">
            {heroHeadline}
          </h1>
          {heroSubtext && (
            <p className="text-base sm:text-lg text-[#5F5F5A] max-w-[60ch] mx-auto leading-relaxed m-0">
              {heroSubtext}
            </p>
          )}
          <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3.5">
            {heroCtaUrl.startsWith('/') ? (
              <Link to={heroCtaUrl} className="btn-solid w-full sm:w-auto">
                {heroCtaLabel}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            ) : (
              <a
                href={heroCtaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-solid w-full sm:w-auto"
              >
                {heroCtaLabel}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
            <Link to="/packages" className="btn-outline w-full sm:w-auto">
              View Packages
            </Link>
          </div>
        </div>
      </section>

      {/* ================= 3. BRAND STORY / INTRO (CMS) ================= */}
      <Reveal as="section" className="bg-[#F6F6F3] border-b border-[#E3E3DD] py-16 sm:py-20 px-5">
        <div className="max-w-[820px] mx-auto text-center">
          <div className="flex justify-center mb-5">
            <BrandLogo
              src={customLogoUrl}
              alt={`${settings.brand_name?.trim() || 'PK Photography'} logo`}
              imgClassName="max-h-[78px] w-auto object-contain"
              fallbackVariant="light"
              fallbackSize="lg"
            />
          </div>
          <p className="text-xs sm:text-sm font-semibold tracking-[0.14em] text-[#5F5F5A] mb-2">
            {introEyebrow}
          </p>
          <h2 className="font-serif-en font-extrabold text-[clamp(1.75rem,3.6vw,2.5rem)] leading-tight text-[#141414] m-0 [text-wrap:balance]">
            {introTitleEn}{' '}
            {introTitleBn && introTitleBn !== introTitleEn && (
              <span className="bn font-bold text-[#3c3b36]">· {introTitleBn}</span>
            )}
          </h2>
          {introTagline && introTagline !== heroHeadline && (
            <p className="font-serif-en italic text-lg sm:text-xl text-[#A97A1D] mt-2 mb-0">
              {introTagline}
            </p>
          )}
          <p className="mt-5 text-[1.03rem] sm:text-[1.07rem] text-[#33322e] leading-[1.8] max-w-[66ch] mx-auto">
            {introBody}
          </p>

          {(promoImageUrl || showreelVideoUrl || ambientAudioUrl) && (
            <div className="mt-8 space-y-5">
              {promoImageUrl && (
                <div className="max-w-2xl mx-auto overflow-hidden border border-[#E3E3DD] bg-white aspect-[16/10]">
                  <ResilientImage
                    src={promoImageUrl}
                    alt={introTitleEn}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
              )}
              {showreelVideoUrl && (
                <div className="max-w-2xl mx-auto overflow-hidden border border-[#E3E3DD] bg-black">
                  <video src={showreelVideoUrl} controls className="w-full max-h-[420px]" />
                </div>
              )}
              {ambientAudioUrl && (
                <div className="max-w-md mx-auto">
                  <audio src={ambientAudioUrl} controls className="w-full" />
                </div>
              )}
            </div>
          )}

          <div className="mt-7">
            <Link
              to="/about"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#141414] hover:text-[#A97A1D] border-b border-[#A97A1D] pb-1 min-h-[44px] no-underline transition-colors"
            >
              Read Our Story
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </Reveal>

      {/* ================= 4. FEATURED ALBUMS / STORIES GRID ================= */}
      <Reveal as="section" id="featured" className="bg-white py-16 sm:py-24 px-5">
        <div className="max-w-[1160px] mx-auto">
          <div className="text-center max-w-[680px] mx-auto mb-12">
            <h2 className="sec-title">{featuredHeading}</h2>
            <p className="sec-intro">{featuredSubtext}</p>
          </div>

          {loadingStories ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7" aria-busy="true">
              {[1, 2, 3].map((n) => (
                <div key={n} className="space-y-3">
                  <div className="aspect-[3/2] bg-[#F6F6F3] animate-pulse" />
                  <div className="h-4 w-1/3 bg-[#F6F6F3] animate-pulse" />
                  <div className="h-6 w-2/3 bg-[#F6F6F3] animate-pulse" />
                </div>
              ))}
            </div>
          ) : featuredStories.length === 0 ? (
            <p className="album-empty">No stories published yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-7 gap-y-10">
              {featuredStories.map((story) => (
                <figure className="m-0 group" key={story.id}>
                  <Link
                    to={`/story/${story.slug}`}
                    className="block overflow-hidden bg-[#F6F6F3] aspect-[3/2] border border-[#E3E3DD]/80"
                  >
                    {story.cover ? (
                      <ResilientImage
                        src={story.cover}
                        alt={story.coverAlt}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                      />
                    ) : (
                      <span className="w-full h-full flex flex-col items-center justify-center bg-[#0b0b0b] text-[#e8c877] text-center p-5">
                        <span className="font-serif-en text-xl font-bold text-white">
                          {story.title}
                        </span>
                        <span className="text-xs tracking-[0.2em] uppercase mt-2">
                          Coming Soon
                        </span>
                      </span>
                    )}
                  </Link>
                  <figcaption className="pt-4 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5F5F5A]">
                      <span className="text-[#A97A1D] font-semibold">{story.categoryName}</span>
                      {story.location && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{story.location}</span>
                        </>
                      )}
                      {story.subAlbumCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{story.subAlbumCount} chapters</span>
                        </>
                      )}
                    </div>
                    <Link
                      to={`/story/${story.slug}`}
                      className="font-serif-en text-xl font-bold text-[#141414] group-hover:text-[#A97A1D] no-underline block leading-snug transition-colors py-1"
                    >
                      {story.title}
                    </Link>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}

          <div className="mt-12 text-center">
            <Link to="/portfolio" className="btn-outline">
              Explore Full Portfolio
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </Reveal>

      {/* ================= 5. PACKAGE TEASER (Grouped by Tab / Tier with Price) ================= */}
      {packages.length > 0 && (
        <Reveal as="section" className="bg-[#F6F6F3] border-y border-[#E3E3DD] py-16 sm:py-24 px-5">
          <div className="max-w-[1160px] mx-auto">
            <div className="text-center max-w-[680px] mx-auto">
              <h2 className="sec-title">{packagesTitle}</h2>
              <p className="sec-intro">{packagesIntro}</p>
            </div>

            {orderedPkgTabs.length > 0 && (
              <div
                className="flex flex-wrap items-center justify-center gap-2 mt-9"
                role="tablist"
                aria-label="Package categories"
              >
                {orderedPkgTabs.map((tab) => {
                  const isActive = activePkgTab?.key === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActivePkgTabKey(tab.key)}
                      className={`px-5 py-2.5 min-h-[44px] text-sm font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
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
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
              {teaserPackages.map((pkg) => {
                const isBnTitle = containsBengali(pkg.title);
                const topSpecs = pkg.highlights.slice(0, 4);
                return (
                  <article
                    key={pkg.id}
                    className="bg-white border border-[#E3E3DD] p-7 flex flex-col justify-between transition-shadow duration-200 hover:shadow-[0_14px_34px_rgba(20,20,20,0.06)]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#5F5F5A] mb-3">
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

                      {pkg.titleBn &&
                        pkg.titleBn.trim() &&
                        pkg.titleBn.trim() !== pkg.title.trim() && (
                          <p className="font-bn text-sm text-[#5F5F5A] mt-1 mb-0">{pkg.titleBn}</p>
                        )}

                      <p className="mt-3 mb-5 text-lg font-bold text-[#A97A1D] tabular-nums">
                        {pkg.priceDisplay}
                      </p>

                      {pkg.teamSummary && (
                        <p className="text-sm text-[#33322e] font-medium pb-3 mb-3 border-b border-[#E3E3DD]">
                          {pkg.teamSummary}
                        </p>
                      )}

                      {topSpecs.length > 0 && (
                        <ul className="list-none p-0 m-0 space-y-2 text-sm text-[#5F5F5A]">
                          {topSpecs.map((line, i) => (
                            <li
                              key={`${pkg.id}-h-${i}`}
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

                    <div className="pt-6 mt-6 border-t border-[#E3E3DD] grid grid-cols-2 gap-3">
                      <Link
                        to={pkg.category === 'outdoor' ? '/packages/outdoor' : '/packages/wedding'}
                        className="btn-outline !min-h-[44px] !px-4 !text-sm w-full"
                      >
                        Details
                      </Link>
                      <Link
                        to={buildPackageBookUrl(pkg)}
                        className="btn-solid !min-h-[44px] !px-4 !text-sm w-full"
                      >
                        Book
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="mt-11 text-center">
              <Link to="/packages" className="btn-outline">
                View All Packages &amp; Full Specs
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </Reveal>
      )}

      {/* ================= 6. WHY-US STRIP ================= */}
      <Reveal as="section" className="bg-white py-16 sm:py-20 px-5 border-b border-[#E3E3DD]">
        <div className="max-w-[1100px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-semibold tracking-[0.18em] text-[#A97A1D] m-0">
                Est. {BRAND.foundedYear} · {BRAND.city}
              </p>
              <h2 className="font-serif-en font-extrabold text-[clamp(1.85rem,3.6vw,2.5rem)] leading-tight text-[#141414] m-0">
                {whyUsTitle}
              </h2>
              <p className="text-[#5F5F5A] text-base leading-relaxed m-0">{whyUsIntro}</p>
              <div className="pt-2">
                <Link
                  to="/why-us"
                  className="inline-flex items-center gap-2 text-sm font-semibold text-[#141414] hover:text-[#A97A1D] border-b border-[#A97A1D] pb-1 min-h-[44px] no-underline transition-colors"
                >
                  Read All Answers
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div className="border-t border-[#141414] pt-4 space-y-1.5">
                <p className="font-serif-en text-2xl font-extrabold text-[#141414] tabular-nums m-0">
                  {BRAND.foundedYear}
                </p>
                <p className="text-sm font-semibold text-[#141414] m-0">In-House Studio Team</p>
                <p className="text-sm text-[#5F5F5A] leading-relaxed m-0">
                  Dedicated photographers, cinematographers, and editors working together on every wedding.
                </p>
              </div>

              <div className="border-t border-[#141414] pt-4 space-y-1.5">
                <p className="font-serif-en text-2xl font-extrabold text-[#141414] tabular-nums m-0">
                  {packages.length > 0 ? `${packages.length} Plans` : 'Clear Plans'}
                </p>
                <p className="text-sm font-semibold text-[#141414] m-0">Transparent Pricing</p>
                <p className="text-sm text-[#5F5F5A] leading-relaxed m-0">
                  Every wedding and outdoor tier published clearly with deliverables and team size upfront.
                </p>
              </div>

              <div className="border-t border-[#141414] pt-4 space-y-1.5">
                <p className="font-serif-en text-2xl font-extrabold text-[#141414] m-0">
                  Nationwide
                </p>
                <p className="text-sm font-semibold text-[#141414] m-0">Across Bangladesh</p>
                <p className="text-sm text-[#5F5F5A] leading-relaxed m-0">
                  Based in Sreemangal and available for multi-day celebrations and outdoor shoots nationwide.
                </p>
              </div>
            </div>
          </div>
        </div>
      </Reveal>

      {/* ================= 7. LIVE FAQ SECTION (From Phase 3A /api/faqs) ================= */}
      {homeFaqs.length > 0 && (
        <Reveal as="section" className="bg-white py-16 sm:py-24 px-5">
          <div className="max-w-[820px] mx-auto">
            <div className="text-center mb-10">
              <h2 className="sec-title">Frequently Asked Questions</h2>
              <p className="sec-intro">
                Live answers on booking, packages, pricing, and delivery.
              </p>
            </div>

            <div className="border-t border-[#E3E3DD]">
              {homeFaqs.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.id} className="border-b border-[#E3E3DD]">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full bg-transparent border-0 text-left py-5 px-1 min-h-[56px] flex items-center justify-between gap-4 cursor-pointer text-[#141414] hover:text-[#A97A1D] transition-colors"
                    >
                      <span className="font-serif-en text-lg font-bold leading-snug">
                        {item.questionEn}
                      </span>
                      <ChevronDown
                        className={`w-5 h-5 text-[#A97A1D] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <div className="pb-5 px-1 text-[#3c3b36] text-[0.98rem] leading-relaxed max-w-[68ch]">
                        {item.answerEn}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {faqs.length > homeFaqs.length && (
              <div className="mt-9 text-center">
                <Link to="/why-us" className="btn-outline">
                  View All {faqs.length} FAQs
                </Link>
              </div>
            )}
          </div>
        </Reveal>
      )}

      {/* ================= 8. BOOKING CTA BAND ================= */}
      <Reveal as="section" className="bg-[#101010] text-white py-16 sm:py-20 px-5">
        <div className="max-w-[860px] mx-auto text-center space-y-5">
          <p className="text-xs font-semibold tracking-[0.2em] text-[#E9B949] m-0">
            {BRAND.nameEn} · {BRAND.city}
          </p>
          <h2 className="font-serif-en font-extrabold text-[clamp(1.9rem,4vw,2.85rem)] leading-tight text-white m-0 [text-wrap:balance]">
            {bookTitle}
          </h2>
          <p className="text-[#cfcaba] text-base sm:text-lg max-w-[58ch] mx-auto leading-relaxed m-0">
            {bookIntro}
          </p>
          <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Link to="/book" className="btn-gold w-full sm:w-auto">
              {heroCtaLabel}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <a
              href={phoneHref}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 border border-white/35 rounded-[3px] text-white hover:border-[#E9B949] hover:text-[#E9B949] font-semibold text-[0.96rem] no-underline whitespace-nowrap transition-colors w-full sm:w-auto"
            >
              <Phone className="w-4 h-4" aria-hidden="true" />
              <span className="tabular-nums">{phoneDisplay}</span>
            </a>
          </div>
        </div>
      </Reveal>
    </div>
  );
}
