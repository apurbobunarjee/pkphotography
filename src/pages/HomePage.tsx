import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { HERO_SLIDES } from '../data/brand';
import type { CmsAlbum, CmsHeroSlide } from '../types/cms';

interface DisplayHeroSlide {
  id: number | string;
  imageUrl: string;
  alt: string;
  objectPosition?: string;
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

  // Infinite-loop horizontal carousel state (matches index.html exactly)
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

  // 100% live database-driven featured stories (zero hardcoded fallbacks)
  const featuredStories = useMemo(
    () =>
      cmsAlbums.map((album) => ({
        id: album.id,
        slug: album.slug,
        title: album.title,
        cover: album.coverLargeUrl || album.coverMediumUrl || album.coverThumbUrl || '',
        coverAlt: `${album.title} — photographed by PK Photography`,
      })),
    [cmsAlbums]
  );

  const customLogoUrl = settings.logo_url?.trim() || '';
  const introEyebrow = getBlock(
    'home.intro.eyebrow',
    'Wedding Photography & Cinematography - Bangladesh'
  );
  const introTitleEn = getBlock('home.intro.title', 'PK Photography', 'en');
  const introTitleBn = getBlock('home.intro.title', 'পিকে ফটোগ্রাফি', 'bn');
  const introTagline = getBlock('home.intro.tagline', 'Others Capture Images, We Capture Emotions');
  const introBody = getBlock(
    'home.intro.body',
    'Welcome to PK Photography, a wedding photography & cinematography company from Sreemangal, Bangladesh. Since 2016, our team has been telling the stories of weddings and celebrations — from the tea gardens of Sreemangal to wedding halls across the country. We believe every wedding is unique, and we tell that story honestly through our photographs and films, so the moments you live once can be treasured for a lifetime.'
  );
  const featuredHeading = getBlock('home.featured.heading', 'Featured Stories');
  const featuredSubtext = getBlock(
    'home.featured.subtext',
    'Real weddings and celebrations, photographed by our own team.'
  );
  const promoImageUrl = getBlock('home.media.promo_image', '').trim();
  const showreelVideoUrl = getBlock('home.media.showreel_video', '').trim();
  const ambientAudioUrl = getBlock('home.media.ambient_audio', '').trim();

  return (
    <div className="pk-page-animate">
      {/* ================= HERO : 3-Photo Infinite Carousel ================= */}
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

      {/* ================= BRAND INTRO ================= */}
      <div className="intro wrap-narrow">
        <div className="intro-logo">
          <BrandLogo
            src={customLogoUrl}
            alt={`${settings.brand_name?.trim() || 'PK Photography'} logo`}
            imgClassName="max-h-[82px] w-auto object-contain"
            fallbackVariant="light"
            fallbackSize="lg"
          />
        </div>
        <p className="top-line">{introEyebrow}</p>
        <h1>
          {introTitleEn}{' '}
          {introTitleBn && introTitleBn !== introTitleEn && (
            <span className="bn">{introTitleBn}</span>
          )}
        </h1>
        <p className="tagline">{introTagline}</p>
        <p className="body">{introBody}</p>

        {(promoImageUrl || showreelVideoUrl || ambientAudioUrl) && (
          <div className="mt-6 space-y-4">
            {promoImageUrl && (
              <div className="max-w-2xl mx-auto overflow-hidden border border-[#E3E3DD]">
                <ResilientImage
                  src={promoImageUrl}
                  alt={introTitleEn}
                  className="w-full h-auto object-cover"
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
      </div>

      {/* ================= FEATURED STORIES ================= */}
      <section className="stories-sec" id="featured">
        <h2 className="sec-title">{featuredHeading}</h2>
        <p className="sec-intro">{featuredSubtext}</p>

        {loadingStories ? (
          <div className="story-grid" aria-busy="true">
            {[1, 2, 3].map((n) => (
              <div key={n} className="story-card">
                <div className="ph bg-[#F6F6F3] animate-pulse" />
              </div>
            ))}
          </div>
        ) : featuredStories.length === 0 ? (
          <p className="album-empty">No stories published yet.</p>
        ) : (
          <div className="story-grid">
            {featuredStories.map((story) => (
              <figure className="story-card" key={story.id}>
                <Link className="ph" to={`/story/${story.slug}`}>
                  {story.cover ? (
                    <ResilientImage
                      src={story.cover}
                      alt={story.coverAlt}
                      loading="lazy"
                    />
                  ) : (
                    <span className="empty-cover">
                      <span className="ec-name">{story.title}</span>
                      <span className="ec-soon">Coming Soon</span>
                    </span>
                  )}
                </Link>
                <figcaption>
                  <Link className="st-title" to={`/story/${story.slug}`}>
                    {story.title}
                  </Link>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
