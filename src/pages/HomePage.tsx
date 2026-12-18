import { ArrowRight, ChevronLeft, ChevronRight, Phone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlbumLightboxModal } from '../components/AlbumLightboxModal';
import { BrandBoxLogo } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { BRAND, HERO_SLIDES } from '../data/brand';
import type { CmsAlbum, CmsHeroSlide } from '../types/cms';

export function HomePage() {
  const [slides, setSlides] = useState<CmsHeroSlide[]>([]);
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const [featuredAlbums, setFeaturedAlbums] = useState<CmsAlbum[]>([]);
  const [loadingAlbums, setLoadingAlbums] = useState(true);
  const [selectedAlbumSlug, setSelectedAlbumSlug] = useState<string | null>(null);

  // Load live Hero Slides from /api/hero-slides
  useEffect(() => {
    let active = true;
    fetch('/api/hero-slides')
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data.slides) && data.slides.length > 0) {
          setSlides(data.slides);
        } else {
          setSlides(
            HERO_SLIDES.map((s, idx) => ({
              id: s.id,
              mediaItemId: null,
              imageUrl: s.image,
              subtitle: BRAND.heroSubtitle,
              title: BRAND.heroHeadline,
              ctaText: BRAND.ctaLabel,
              ctaLink: BRAND.phoneHref,
              sortOrder: idx + 1,
              isActive: true,
            }))
          );
        }
      })
      .catch(() => {
        if (!active) return;
        setSlides(
          HERO_SLIDES.map((s, idx) => ({
            id: s.id,
            mediaItemId: null,
            imageUrl: s.image,
            subtitle: BRAND.heroSubtitle,
            title: BRAND.heroHeadline,
            ctaText: BRAND.ctaLabel,
            ctaLink: BRAND.phoneHref,
            sortOrder: idx + 1,
            isActive: true,
          }))
        );
      });
    return () => {
      active = false;
    };
  }, []);

  // Load live Featured Stories from /api/albums?featured=true
  useEffect(() => {
    let active = true;
    fetch('/api/albums?featured=true')
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.albums)) {
          setFeaturedAlbums(data.albums);
        }
      })
      .catch(() => {
        if (active) setFeaturedAlbums([]);
      })
      .finally(() => {
        if (active) setLoadingAlbums(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Keep slideIndex valid if slides length changes
  useEffect(() => {
    if (slides.length > 0 && slideIndex >= slides.length) {
      setSlideIndex(0);
    }
  }, [slides.length, slideIndex]);

  useEffect(() => {
    if (paused || slides.length <= 1) return;
    const timer = window.setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  const activeSlide = slides[slideIndex] || {
    id: 0,
    mediaItemId: null,
    imageUrl: HERO_SLIDES[0].image,
    subtitle: BRAND.heroSubtitle,
    title: BRAND.heroHeadline,
    ctaText: BRAND.ctaLabel,
    ctaLink: BRAND.phoneHref,
    sortOrder: 1,
    isActive: true,
  };

  const handlePrev = () => {
    if (slides.length === 0) return;
    setSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleNext = () => {
    if (slides.length === 0) return;
    setSlideIndex((prev) => (prev + 1) % slides.length);
  };

  const isInternalCta = activeSlide.ctaLink.startsWith('/');

  return (
    <div className="bg-white">
      {/* 1. Dynamic Full-Width Luxury Hero Carousel (from /api/hero-slides) */}
      <section
        className="relative w-full h-[78vh] min-h-[540px] max-h-[820px] bg-black overflow-hidden"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        aria-label="Featured wedding photography showcase"
      >
        {(slides.length > 0 ? slides : [activeSlide]).map((slide, idx) => (
          <div
            key={slide.id}
            className={`absolute inset-0 transition-opacity duration-700 ease-out ${
              idx === slideIndex ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
            }`}
          >
            <ResilientImage
              src={slide.imageUrl}
              alt={slide.title || BRAND.nameEn}
              loading="eager"
              className="w-full h-full object-cover scale-[1.01]"
              style={{ objectPosition: 'center 30%' }}
            />
          </div>
        ))}

        {/* Measured Contrast Scrim */}
        <div
          className="absolute inset-0 z-20 bg-gradient-to-t from-black/85 via-black/45 to-black/35"
          aria-hidden="true"
        />

        {/* Hero Copy & Primary Gold CTA */}
        <div className="relative z-30 h-full max-w-[1160px] mx-auto px-6 sm:px-12 flex flex-col items-center justify-center text-center">
          <p className="text-[11px] sm:text-xs font-medium tracking-[0.26em] text-[#E9B949] mb-4 max-w-2xl">
            {activeSlide.subtitle || BRAND.heroSubtitle}
          </p>

          <h1
            className="font-serif-en text-white text-3xl sm:text-5xl lg:text-[58px] font-medium leading-[1.15] tracking-tight max-w-3xl"
            style={{ textWrap: 'balance' }}
          >
            {activeSlide.title || BRAND.heroHeadline}
          </h1>

          <div className="mt-8 sm:mt-10 flex flex-col sm:flex-row items-center gap-4">
            {isInternalCta ? (
              <Link
                to={activeSlide.ctaLink}
                className="inline-flex items-center gap-2.5 px-7 py-3.5 bg-[#E9B949] text-[#141414] font-medium text-sm sm:text-[15px] hover:bg-white transition-colors whitespace-nowrap tabular-nums"
              >
                {activeSlide.ctaText || BRAND.ctaLabel}
              </Link>
            ) : (
              <a
                href={activeSlide.ctaLink || BRAND.phoneHref}
                className="inline-flex items-center gap-2.5 px-7 py-3.5 bg-[#E9B949] text-[#141414] font-medium text-sm sm:text-[15px] hover:bg-white transition-colors whitespace-nowrap tabular-nums"
              >
                <Phone className="w-4 h-4" />
                {activeSlide.ctaText || BRAND.ctaLabel}
              </a>
            )}
          </div>
        </div>

        {/* Left & Right Carousel Arrows */}
        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous slide"
              className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-30 w-11 h-11 bg-black/45 hover:bg-black/80 text-white hover:text-[#E9B949] border border-white/15 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleNext}
              aria-label="Next slide"
              className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-30 w-11 h-11 bg-black/45 hover:bg-black/80 text-white hover:text-[#E9B949] border border-white/15 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            {/* Dynamic Dot Indicators */}
            <div
              className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5"
              role="tablist"
              aria-label="Hero slide indicators"
            >
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === slideIndex}
                  aria-label={`Go to slide ${idx + 1}`}
                  onClick={() => setSlideIndex(idx)}
                  className={`h-2 rounded-full transition-all duration-200 cursor-pointer ${
                    idx === slideIndex
                      ? 'w-7 bg-[#E9B949]'
                      : 'w-2 bg-white/45 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </section>

      {/* 2. Brand Intro Section */}
      <section className="py-20 sm:py-24 px-6 bg-white">
        <div className="max-w-3xl mx-auto text-center space-y-6">
          <div className="flex justify-center">
            <BrandBoxLogo variant="light" size="lg" />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl sm:text-4xl text-[#141414] flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
              <span className="font-serif-en font-medium">{BRAND.nameEn}</span>
              <span className="font-bn font-semibold text-[#141414]">{BRAND.nameBn}</span>
            </h2>
            <p className="font-serif-en italic text-lg sm:text-xl text-[#A97A1D]">
              “{BRAND.heroHeadline}”
            </p>
          </div>

          <p className="text-[15px] sm:text-base leading-relaxed text-[#5F5F5A] max-w-2xl mx-auto">
            Founded in {BRAND.foundedYear} in the misty tea valley of Sreemangal, PK Photography
            crafts heirloom wedding photography and documentary cinematography across Bangladesh.
            We focus on quiet unscripted honesty—the trembling hands during shubhodrishti, warm
            family blessings, and the joyous rhythm of Gaye Holud—preserved with timeless editorial
            restraint.
          </p>

          <div className="pt-2 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm">
            <Link
              to="/about"
              className="inline-flex items-center gap-1.5 text-[#141414] font-medium border-b border-[#141414] pb-0.5 hover:text-[#A97A1D] hover:border-[#A97A1D] transition-colors"
            >
              Our Story Since 2016
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/packages"
              className="inline-flex items-center gap-1.5 text-[#5F5F5A] hover:text-[#A97A1D] transition-colors"
            >
              Explore Packages
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* 3. Dynamic Featured Stories Grid (from /api/albums?featured=true) */}
      <section className="py-20 sm:py-24 px-6 bg-[#F6F6F3] border-t border-[#E3E3DD]">
        <div className="max-w-[1160px] mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
            <div className="space-y-2">
              <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-medium">
                SELECTED ARCHIVE
              </p>
              <h2 className="font-serif-en text-3xl sm:text-4xl text-[#141414]">
                Featured Wedding Stories
              </h2>
            </div>
            <Link
              to="/stories"
              className="inline-flex items-center gap-2 text-sm font-medium text-[#141414] hover:text-[#A97A1D] transition-colors whitespace-nowrap"
            >
              View All Stories &amp; Films
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {loadingAlbums ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {[1, 2, 3, 4].map((skeleton) => (
                <div key={skeleton} className="aspect-[4/3] bg-[#E3E3DD]/70 animate-pulse" />
              ))}
            </div>
          ) : featuredAlbums.length === 0 ? (
            <div className="bg-white border border-[#E3E3DD] p-12 text-center text-sm text-[#5F5F5A]">
              No featured albums selected yet. Mark albums as Featured inside the Admin Portfolio
              CMS.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10">
              {featuredAlbums.map((album) => (
                <article
                  key={album.id}
                  className="group bg-white border border-[#E3E3DD] overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedAlbumSlug(album.slug)}
                    className="text-left flex flex-col flex-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A97A1D]"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#141414]">
                      <ResilientImage
                        src={album.coverMediumUrl || album.coverThumbUrl}
                        alt={album.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                      />
                    </div>
                    <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between space-y-3">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A]">
                          <span className="text-[#A97A1D] font-medium">{album.categoryName}</span>
                          {album.location && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{album.location}</span>
                            </>
                          )}
                          {album.eventDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{album.eventDate}</span>
                            </>
                          )}
                        </div>
                        <h3 className="font-serif-en text-2xl text-[#141414] group-hover:text-[#A97A1D] transition-colors">
                          {album.title}
                        </h3>
                        {album.titleBn && (
                          <p className="font-bn text-sm text-[#5F5F5A]">{album.titleBn}</p>
                        )}
                        <p className="text-sm text-[#5F5F5A] leading-relaxed line-clamp-2">
                          {album.description}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wider text-[#141414] group-hover:text-[#A97A1D] pt-2">
                        OPEN FULL GALLERY ({album.mediaCount})
                        <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                      </span>
                    </div>
                  </button>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 4. Editorial Consultation Strip */}
      <section className="py-20 px-6 bg-[#101010] text-white">
        <div className="max-w-[1160px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="space-y-2 max-w-xl">
            <p className="text-xs tracking-[0.2em] text-[#E9B949]">RESERVE YOUR CELEBRATION</p>
            <h2 className="font-serif-en text-3xl sm:text-4xl text-white">
              Planning your 2026–2027 wedding in Bangladesh?
            </h2>
            <p className="text-sm sm:text-base text-white/70">
              Review our curated Wedding &amp; Outdoor packages or share your event dates directly
              with our Sreemangal team.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Link
              to="/book"
              className="px-7 py-3.5 bg-[#E9B949] text-[#141414] font-medium text-sm hover:bg-white transition-colors whitespace-nowrap"
            >
              Book Your Date
            </Link>
            <Link
              to="/packages"
              className="px-7 py-3.5 border border-white/30 text-white font-medium text-sm hover:border-[#E9B949] hover:text-[#E9B949] transition-colors whitespace-nowrap"
            >
              View Packages
            </Link>
          </div>
        </div>
      </section>

      <AlbumLightboxModal
        albumSlug={selectedAlbumSlug}
        onClose={() => setSelectedAlbumSlug(null)}
      />
    </div>
  );
}
