import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandBoxLogo } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND, FEATURED_STORIES_SPEC, HERO_SLIDES } from '../data/brand';
import type { CmsAlbum, CmsHeroSlide } from '../types/cms';

interface DisplayHeroSlide {
  id: number | string;
  imageUrl: string;
  alt: string;
  objectPosition?: string;
}

interface HomeStoryCard {
  slug: string;
  title: string;
  cover: string;
  coverPos?: string;
  coverAlt: string;
}

export function HomePage() {
  const { settings } = useSiteSettings();
  const [heroSlides, setHeroSlides] = useState<DisplayHeroSlide[]>(() =>
    HERO_SLIDES.map((s) => ({
      id: s.id,
      imageUrl: s.image,
      alt: s.alt,
      objectPosition: s.objectPosition,
    }))
  );
  const [cmsAlbums, setCmsAlbums] = useState<CmsAlbum[]>([]);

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

    fetch('/api/hero-slides')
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

    fetch('/api/albums?featured=true')
      .then((res) => res.json())
      .then((data) => {
        if (!active || !Array.isArray(data?.albums)) return;
        setCmsAlbums(data.albums as CmsAlbum[]);
      })
      .catch(() => {
        /* keep bundled featured stories */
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

  // Merge exact 6 Featured Stories with live CMS featured albums (CMS cover overrides matching slug; extra admin featured albums appear cleanly after)
  const featuredStories = useMemo<HomeStoryCard[]>(() => {
    const cmsBySlug = new Map<string, CmsAlbum>();
    for (const album of cmsAlbums) {
      cmsBySlug.set(album.slug, album);
    }

    const officialSlugs = new Set<string>();
    const merged: HomeStoryCard[] = FEATURED_STORIES_SPEC.map((spec) => {
      officialSlugs.add(spec.id);
      // Also match slight slug variants from older seed (e.g. gitesh-and-purnima-full-story, shawon-and-jui-full-story, pritom-and-mukta-full-story)
      const altSlug = spec.id
        .replace('gitesh-purnima-full-story', 'gitesh-and-purnima-full-story')
        .replace(/^shawon-jui$/, 'shawon-and-jui-full-story')
        .replace(/^pritom-mukta$/, 'pritom-and-mukta-full-story');
      officialSlugs.add(altSlug);

      const cmsMatch = cmsBySlug.get(spec.id) || cmsBySlug.get(altSlug);
      return {
        slug: spec.id,
        title: spec.en,
        cover: cmsMatch?.coverLargeUrl || cmsMatch?.coverMediumUrl || spec.cover,
        coverPos: spec.coverPos,
        coverAlt: spec.coverAlt,
      };
    });

    // Append any newly created custom featured albums from Admin Portfolio CMS
    for (const album of cmsAlbums) {
      if (!officialSlugs.has(album.slug)) {
        merged.push({
          slug: album.slug,
          title: album.title,
          cover: album.coverLargeUrl || album.coverMediumUrl || album.coverThumbUrl,
          coverAlt: `${album.title} — photographed by PK Photography`,
        });
      }
    }

    return merged;
  }, [cmsAlbums]);

  const phoneDisplay = settings.phone || BRAND.phoneDisplay;
  const phoneHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '') || '01617666229'}`;
  const customLogoUrl = settings.logo_url?.trim() || '';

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
                  style={slide.objectPosition ? { objectPosition: slide.objectPosition } : undefined}
                />
              </div>
            ))}
          </div>

          <div className="hero-overlay">
            <div className="hero-overlay-in">
              <p className="hero-eyebrow">{BRAND.heroSubtitle}</p>
              <h2 className="hero-title">{BRAND.heroHeadline}</h2>
              <a
                className="book-pill"
                href={phoneHref}
                aria-label={`Book your date — call ${phoneDisplay}`}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
                </svg>
                <span>Book Your date — {phoneDisplay}</span>
              </a>
            </div>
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
        <div className="intro-logo flex justify-center">
          {customLogoUrl ? (
            <img
              src={customLogoUrl}
              alt="PK Photography logo — পিকে ফটোগ্রাফি"
              className="w-[76px] h-auto object-contain"
            />
          ) : (
            <BrandBoxLogo variant="light" size="lg" />
          )}
        </div>
        <p className="top-line">Wedding Photography &amp; Cinematography - Bangladesh</p>
        <h1>
          PK Photography <span className="bn">পিকে ফটোগ্রাফি</span>
        </h1>
        <p className="tagline">Others Capture Images, We Capture Emotions</p>
        <p className="body">
          Welcome to PK Photography, a wedding photography &amp; cinematography company from{' '}
          <b>Sreemangal, Bangladesh</b>. Since <b>2016</b>, our team has been telling the stories of
          weddings and celebrations — from the tea gardens of Sreemangal to wedding halls across the
          country. We believe every wedding is unique, and we tell that story honestly through our
          photographs and films, so the moments you live once can be treasured for a lifetime.
        </p>
      </div>

      {/* ================= FEATURED STORIES ================= */}
      <section className="stories-sec" id="featured">
        <h2 className="sec-title">Featured Stories</h2>
        <p className="sec-intro">Real weddings and celebrations, photographed by our own team.</p>
        <div className="story-grid">
          {featuredStories.map((story) => (
            <figure className="story-card" key={story.slug}>
              <Link className="ph" to={`/story/${story.slug}`}>
                <ResilientImage
                  src={story.cover}
                  alt={story.coverAlt}
                  loading="lazy"
                  style={story.coverPos ? { objectPosition: story.coverPos } : undefined}
                />
              </Link>
              <figcaption>
                <Link className="st-title" to={`/story/${story.slug}`}>
                  {story.title}
                </Link>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>
    </div>
  );
}
