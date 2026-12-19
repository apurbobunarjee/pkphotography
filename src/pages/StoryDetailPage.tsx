import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PhotoLightbox, type LightboxPhoto } from '../components/PhotoLightbox';
import { ResilientImage } from '../components/ResilientImage';
import type { CmsAlbum, CmsAlbumSummaryRef } from '../types/cms';

export function StoryDetailPage() {
  const { slug = '', subSlug = '' } = useParams<{ slug: string; subSlug?: string }>();
  const [album, setAlbum] = useState<CmsAlbum | null>(null);
  const [parentAlbum, setParentAlbum] = useState<CmsAlbumSummaryRef | null>(null);
  const [featuredList, setFeaturedList] = useState<CmsAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  // Load live featured stories for Prev / Next navigation
  useEffect(() => {
    let active = true;
    fetch('/api/albums?featured=true', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.albums)) {
          setFeaturedList(data.albums as CmsAlbum[]);
        }
      })
      .catch(() => {
        if (active) setFeaturedList([]);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load current story or nested sub-album 100% from live DB API
  useEffect(() => {
    let active = true;
    setLoading(true);
    setNotFound(false);
    setAlbum(null);
    setParentAlbum(null);
    setLightboxIdx(null);

    const endpoint = subSlug
      ? `/api/albums/${encodeURIComponent(slug)}/${encodeURIComponent(subSlug)}`
      : `/api/albums/${encodeURIComponent(slug)}`;

    fetch(endpoint, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        if (!data?.album) {
          setNotFound(true);
          return;
        }
        setAlbum(data.album as CmsAlbum);
        setParentAlbum((data.parentAlbum || data.album.parentAlbum || null) as CmsAlbumSummaryRef | null);
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, subSlug]);

  // Prev / Next navigation across live DB featured stories
  const { prevStory, nextStory } = useMemo(() => {
    if (featuredList.length < 2) {
      return { prevStory: null, nextStory: null };
    }
    const targetSlug = parentAlbum?.slug || slug;
    const currentIdx = featuredList.findIndex((s) => s.slug === targetSlug);
    const safeIdx = currentIdx >= 0 ? currentIdx : 0;
    return {
      prevStory: featuredList[(safeIdx - 1 + featuredList.length) % featuredList.length],
      nextStory: featuredList[(safeIdx + 1) % featuredList.length],
    };
  }, [featuredList, parentAlbum, slug]);

  const photos = useMemo<LightboxPhoto[]>(() => {
    if (!album?.mediaItems?.length) return [];
    return album.mediaItems
      .filter((item) => item.type !== 'video')
      .map((item) => ({
        src: item.largeUrl || item.mediumUrl || item.thumbUrl,
        thumb: item.thumbUrl || item.mediumUrl,
        alt: item.altText || item.title || `${album.title} — by PK Photography`,
      }));
  }, [album]);

  // Loading state
  if (loading) {
    return (
      <div className="pk-page-animate">
        <div className="story-banner">
          <p className="sb-cat">Wedding Album</p>
          <h1>Loading Story…</h1>
          <p className="sb-couple">Photographed by PK Photography</p>
        </div>
        <p className="album-empty">Loading photographs…</p>
      </div>
    );
  }

  // Not found state (deleted or unpublished story/sub-album)
  if (notFound || !album) {
    return (
      <div className="pk-page-animate">
        <div className="story-banner">
          <p className="sb-cat">PK Photography</p>
          <h1>{subSlug ? 'Sub-Album Not Found' : 'Story Not Found'}</h1>
          <p className="sb-couple">This story or album is no longer available.</p>
        </div>
        <p className="album-back">
          {subSlug ? (
            <Link to={`/story/${slug}`}>← Back to Story</Link>
          ) : (
            <Link to="/#featured">← Featured Stories</Link>
          )}
        </p>
        <div className="story-book">
          <Link className="btn-outline" to="/">
            Return Home
          </Link>
        </div>
      </div>
    );
  }

  // Case 1: Sub-album view (e.g. /story/purnima-full-story/alta)
  if (subSlug || album.parentAlbumId !== null) {
    const parentTitle = parentAlbum?.title || 'Story';
    const parentRoute = parentAlbum ? `/story/${parentAlbum.slug}` : '/#featured';

    return (
      <div className="pk-page-animate">
        <div className="story-banner">
          <p className="sb-cat">{parentTitle}</p>
          <h1>{album.title}</h1>
          <p className="sb-couple">
            {photos.length > 0
              ? `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'} · Photographed by PK Photography`
              : 'No photos in this album yet'}
          </p>
        </div>

        <p className="album-back">
          <Link to={parentRoute}>← {parentTitle}</Link>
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
                    <ResilientImage src={photo.thumb || photo.src} alt={photo.alt} loading="lazy" />
                  </button>
                </figure>
              ))}
            </div>
          </>
        ) : (
          <p className="album-empty">No photos in this album yet.</p>
        )}

        {prevStory && nextStory && (
          <nav className="story-nav" aria-label="More stories">
            <Link to={`/story/${prevStory.slug}`}>← {prevStory.title}</Link>
            <Link to={`/story/${nextStory.slug}`}>{nextStory.title} →</Link>
          </nav>
        )}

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

  // Case 2: Grouped story landing page with live DB sub-albums (e.g. Purnima Full Story -> Wedding Story, Alta)
  const liveSubAlbums = album.subAlbums || [];
  if (liveSubAlbums.length > 0) {
    return (
      <div className="pk-page-animate">
        <div className="story-banner">
          <p className="sb-cat">{album.categoryName || 'Wedding'} Album</p>
          <h1>{album.title}</h1>
          <p className="sb-couple">
            {liveSubAlbums.map((sub) => sub.title).join(' · ')}
          </p>
        </div>

        <p className="album-back">
          <Link to="/#featured">← Featured Stories</Link>
        </p>

        <div className="story-photos subalbums">
          {liveSubAlbums.map((sub) => {
            const subCover = sub.coverLargeUrl || sub.coverMediumUrl || sub.coverThumbUrl;
            return (
              <figure className="story-card" key={sub.id}>
                <Link className="ph" to={`/story/${album.slug}/${sub.slug}`}>
                  {subCover ? (
                    <ResilientImage
                      src={subCover}
                      alt={`${album.title} — ${sub.title} by PK Photography`}
                      loading="lazy"
                    />
                  ) : (
                    <span className="empty-cover">
                      <span className="ec-name">{sub.title}</span>
                      <span className="ec-soon">Coming Soon</span>
                    </span>
                  )}
                </Link>
                <figcaption>
                  <Link className="st-title" to={`/story/${album.slug}/${sub.slug}`}>
                    {sub.title}
                  </Link>
                </figcaption>
              </figure>
            );
          })}
        </div>

        {prevStory && nextStory && (
          <nav className="story-nav" aria-label="More stories">
            <Link to={`/story/${prevStory.slug}`}>← {prevStory.title}</Link>
            <Link to={`/story/${nextStory.slug}`}>{nextStory.title} →</Link>
          </nav>
        )}

        <div className="story-book">
          <Link className="btn-outline" to="/book">
            Book us now!
          </Link>
        </div>
      </div>
    );
  }

  // Case 3: Direct album story (no sub-albums — e.g. Shawon & jui full story, Pritom & Mukta Full Story, or any custom story)
  return (
    <div className="pk-page-animate">
      <div className="story-banner">
        <p className="sb-cat">{album.categoryName || 'Wedding'} Album</p>
        <h1>{album.title}</h1>
        <p className="sb-couple">
          {photos.length > 0
            ? `${photos.length} ${photos.length === 1 ? 'photo' : 'photos'} · Photographed by PK Photography`
            : 'No photos in this album yet'}
        </p>
      </div>

      <p className="album-back">
        <Link to="/#featured">← Featured Stories</Link>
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
                  <ResilientImage src={photo.thumb || photo.src} alt={photo.alt} loading="lazy" />
                </button>
              </figure>
            ))}
          </div>
        </>
      ) : (
        <p className="album-empty">No photos in this album yet.</p>
      )}

      {prevStory && nextStory && (
        <nav className="story-nav" aria-label="More stories">
          <Link to={`/story/${prevStory.slug}`}>← {prevStory.title}</Link>
          <Link to={`/story/${nextStory.slug}`}>{nextStory.title} →</Link>
        </nav>
      )}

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
