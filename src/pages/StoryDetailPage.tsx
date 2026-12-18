import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PhotoLightbox, type LightboxPhoto } from '../components/PhotoLightbox';
import { ResilientImage } from '../components/ResilientImage';
import { FEATURED_STORIES_SPEC } from '../data/brand';
import type { CmsAlbum } from '../types/cms';

export function StoryDetailPage() {
  const { slug = '', subSlug = '' } = useParams<{ slug: string; subSlug?: string }>();
  const [cmsAlbum, setCmsAlbum] = useState<CmsAlbum | null>(null);
  const [loadingCms, setLoadingCms] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const specIndex = useMemo(
    () => FEATURED_STORIES_SPEC.findIndex((s) => s.id === slug),
    [slug]
  );
  const specStory = specIndex >= 0 ? FEATURED_STORIES_SPEC[specIndex] : null;

  // Map official slug to seeded CMS slug variant when querying live uploaded photos
  const cmsQuerySlug = useMemo(() => {
    if (slug === 'gitesh-purnima-full-story') return 'gitesh-and-purnima-full-story';
    if (slug === 'shawon-jui') return 'shawon-and-jui-full-story';
    if (slug === 'pritom-mukta') return 'pritom-and-mukta-full-story';
    return slug;
  }, [slug]);

  useEffect(() => {
    let active = true;
    setLoadingCms(true);
    setLightboxIdx(null);

    fetch(`/api/albums/${encodeURIComponent(cmsQuerySlug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setCmsAlbum(data?.album || null);
      })
      .catch(() => {
        if (active) setCmsAlbum(null);
      })
      .finally(() => {
        if (active) setLoadingCms(false);
      });

    return () => {
      active = false;
    };
  }, [cmsQuerySlug]);

  // Prev / Next navigation across Featured Stories
  const currentNavIdx = specIndex >= 0 ? specIndex : 0;
  const prevStory =
    FEATURED_STORIES_SPEC[
      (currentNavIdx - 1 + FEATURED_STORIES_SPEC.length) % FEATURED_STORIES_SPEC.length
    ];
  const nextStory =
    FEATURED_STORIES_SPEC[(currentNavIdx + 1) % FEATURED_STORIES_SPEC.length];

  const activeSubAlbum = useMemo(() => {
    if (!specStory?.subAlbums || !subSlug) return null;
    return specStory.subAlbums.find((sub) => sub.id === subSlug) || null;
  }, [specStory, subSlug]);

  // Merge live CMS photos with bundled fallback photos cleanly
  const cmsPhotoItems = useMemo<LightboxPhoto[]>(() => {
    if (!cmsAlbum?.mediaItems?.length) return [];
    return cmsAlbum.mediaItems
      .filter((item) => item.type !== 'video')
      .map((item) => ({
        src: item.largeUrl || item.mediumUrl,
        thumb: item.thumbUrl || item.mediumUrl,
        alt: item.altText || item.title || `${cmsAlbum.title} — by PK Photography`,
      }));
  }, [cmsAlbum]);

  // Case 1: Sub-album view (e.g. /story/purnima-full-story/wedding-story)
  if (specStory && activeSubAlbum) {
    const photos: LightboxPhoto[] =
      activeSubAlbum.photos.length > 0
        ? activeSubAlbum.photos.map((p) => ({ src: p.src, alt: p.alt }))
        : cmsPhotoItems;

    return (
      <div className="pk-page-animate">
        <div className="story-banner">
          <p className="sb-cat">{specStory.en}</p>
          <h1>{activeSubAlbum.name}</h1>
          <p className="sb-couple">
            {photos.length > 0
              ? `${photos.length} photos · Photographed by PK Photography`
              : 'Photos coming soon'}
          </p>
        </div>

        <p className="album-back">
          <Link to={`/story/${specStory.id}`}>← {specStory.en}</Link>
        </p>

        {photos.length > 0 ? (
          <>
            <p className="album-hint">Tap any photo to view it full screen.</p>
            <div className="story-photos album">
              {photos.map((photo, idx) => (
                <figure key={`${photo.src}-${idx}`}>
                  <button
                    type="button"
                    aria-label={`View photo ${idx + 1} of ${photos.length} full screen`}
                    onClick={() => setLightboxIdx(idx)}
                  >
                    <ResilientImage src={photo.src} alt={photo.alt} loading="lazy" />
                  </button>
                </figure>
              ))}
            </div>
          </>
        ) : (
          <p className="album-empty">
            The {activeSubAlbum.name} photos will be added here soon.
          </p>
        )}

        <nav className="story-nav" aria-label="More stories">
          <Link to={`/story/${prevStory.id}`}>← {prevStory.en}</Link>
          <Link to={`/story/${nextStory.id}`}>{nextStory.en} →</Link>
        </nav>

        <div className="story-book">
          <Link className="btn-outline" to="/book">
            Book us now!
          </Link>
        </div>

        <PhotoLightbox
          photos={photos}
          currentIndex={lightboxIdx}
          onChangeIndex={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      </div>
    );
  }

  // Case 2: Grouped story landing page (sub-album cards)
  if (specStory && specStory.group && specStory.subAlbums?.length) {
    return (
      <div className="pk-page-animate">
        <div className="story-banner">
          <p className="sb-cat">{specStory.cat} Album</p>
          <h1>{specStory.en}</h1>
          <p className="sb-couple">
            {specStory.subAlbums.map((sub) => sub.name).join(' · ')}
          </p>
        </div>

        <p className="album-back">
          <Link to="/#featured">← Featured Stories</Link>
        </p>

        <div className="story-photos subalbums">
          {specStory.subAlbums.map((sub) => (
            <figure className="story-card" key={sub.id}>
              <Link className="ph" to={`/story/${specStory.id}/${sub.id}`}>
                {sub.cover ? (
                  <ResilientImage
                    src={sub.cover}
                    alt={sub.coverAlt}
                    loading="lazy"
                    style={sub.coverPos ? { objectPosition: sub.coverPos } : undefined}
                  />
                ) : (
                  <span className="empty-cover">
                    <span className="ec-name">{sub.name}</span>
                    <span className="ec-soon">Coming Soon</span>
                  </span>
                )}
              </Link>
              <figcaption>
                <Link className="st-title" to={`/story/${specStory.id}/${sub.id}`}>
                  {sub.name}
                </Link>
              </figcaption>
            </figure>
          ))}
        </div>

        <nav className="story-nav" aria-label="More stories">
          <Link to={`/story/${prevStory.id}`}>← {prevStory.en}</Link>
          <Link to={`/story/${nextStory.id}`}>{nextStory.en} →</Link>
        </nav>

        <div className="story-book">
          <Link className="btn-outline" to="/book">
            Book us now!
          </Link>
        </div>
      </div>
    );
  }

  // Case 3: Direct album story (e.g. shawon-jui, pritom-mukta, or custom CMS album created in Admin)
  const directTitle = specStory?.en || cmsAlbum?.title || 'Wedding Story';
  const directCat = specStory
    ? `${specStory.cat} Album`
    : `${cmsAlbum?.categoryName || 'Wedding'} Album`;

  const directPhotos: LightboxPhoto[] =
    cmsPhotoItems.length > 0
      ? cmsPhotoItems
      : specStory?.photos.map((p) => ({ src: p.src, alt: p.alt })) || [];

  return (
    <div className="pk-page-animate">
      <div className="story-banner">
        <p className="sb-cat">{directCat}</p>
        <h1>{directTitle}</h1>
        <p className="sb-couple">
          {loadingCms && directPhotos.length === 0
            ? 'Loading photographs…'
            : `${directPhotos.length} photos · Photographed by PK Photography`}
        </p>
      </div>

      <p className="album-back">
        <Link to="/#featured">← Featured Stories</Link>
      </p>

      {directPhotos.length > 0 ? (
        <>
          <p className="album-hint">Tap any photo to view it full screen.</p>
          <div className="story-photos album">
            {directPhotos.map((photo, idx) => (
              <figure key={`${photo.src}-${idx}`}>
                <button
                  type="button"
                  aria-label={`View photo ${idx + 1} of ${directPhotos.length} full screen`}
                  onClick={() => setLightboxIdx(idx)}
                >
                  <ResilientImage src={photo.src} alt={photo.alt} loading="lazy" />
                </button>
              </figure>
            ))}
          </div>
        </>
      ) : (
        <p className="album-empty">
          {loadingCms ? 'Loading album…' : 'Photos for this story will be added here soon.'}
        </p>
      )}

      <nav className="story-nav" aria-label="More stories">
        <Link to={`/story/${prevStory.id}`}>← {prevStory.en}</Link>
        <Link to={`/story/${nextStory.id}`}>{nextStory.en} →</Link>
      </nav>

      <div className="story-book">
        <Link className="btn-outline" to="/book">
          Book us now!
        </Link>
      </div>

      <PhotoLightbox
        photos={directPhotos}
        currentIndex={lightboxIdx}
        onChangeIndex={setLightboxIdx}
        onClose={() => setLightboxIdx(null)}
      />
    </div>
  );
}
