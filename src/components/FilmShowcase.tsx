import { Film, Play, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CmsAlbum, CmsMediaItem } from '../types/cms';

export function extractYouTubeId(url: string | null | undefined): string | null {
  const raw = String(url || '').trim();
  if (!raw) return null;

  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const vParam = parsed.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{6,20}$/.test(vParam)) return vParam;

      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'v')
      ) {
        const id = parts[1];
        return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
      }
    }
  } catch {
    // Fallback regex for partial URLs
    const match = raw.match(
      /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/|v\/))([a-zA-Z0-9_-]{6,20})/i
    );
    if (match?.[1]) return match[1];
  }
  return null;
}

export function buildNoCookieEmbedUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;

  const ytId = extractYouTubeId(trimmed);
  if (ytId) {
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(ytId)}?autoplay=1&rel=0&modestbranding=1`;
  }

  // Vimeo support if admin embeds a Vimeo link
  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
  if (vimeoMatch?.[1]) {
    return `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`;
  }

  if (/^https:\/\//i.test(trimmed)) {
    const sep = trimmed.includes('?') ? '&' : '?';
    return `${trimmed}${sep}autoplay=1&rel=0`;
  }

  return null;
}

export function getFilmThumbCandidates(album: CmsAlbum): string[] {
  const list: string[] = [];
  const pushUnique = (u?: string | null) => {
    const clean = String(u || '').trim();
    if (clean && !list.includes(clean)) list.push(clean);
  };

  // 1. Album cover first
  pushUnique(album.coverLargeUrl || album.coverMediumUrl || album.coverThumbUrl);

  // 2. Fallback: YouTube thumbnail from first video item (maxresdefault -> hqdefault)
  const firstVideo = (album.previewMedia || album.mediaItems || []).find((m) =>
    Boolean(m.videoEmbedUrl)
  );
  const ytId = extractYouTubeId(firstVideo?.videoEmbedUrl);
  if (ytId) {
    pushUnique(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`);
    pushUnique(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
  }

  // 3. Video item's own poster thumb if distinct
  if (firstVideo) {
    pushUnique(firstVideo.largeUrl || firstVideo.mediumUrl || firstVideo.thumbUrl);
  }

  return list;
}

function getVideoThumbCandidates(video: CmsMediaItem, albumFallback?: string): string[] {
  const list: string[] = [];
  const pushUnique = (u?: string | null) => {
    const clean = String(u || '').trim();
    if (clean && !list.includes(clean)) list.push(clean);
  };

  pushUnique(video.mediumUrl || video.thumbUrl || video.largeUrl);
  const ytId = extractYouTubeId(video.videoEmbedUrl);
  if (ytId) {
    pushUnique(`https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`);
    pushUnique(`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`);
  }
  pushUnique(albumFallback);
  return list;
}

function FallbackFilmThumb({
  candidates,
  alt,
  className = '',
}: {
  candidates: string[];
  alt: string;
  className?: string;
}) {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [candidates.join('|')]);

  const currentSrc = candidates[idx] || '';

  if (!currentSrc) {
    return (
      <div
        className={`w-full h-full flex flex-col items-center justify-center bg-[#141414] text-white/80 p-5 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Film className="w-8 h-8 text-[#E9B949] mb-2" strokeWidth={1.5} aria-hidden="true" />
        <span className="font-serif-en text-sm text-white/90 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={currentSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        // YouTube returns a 120x90 grey placeholder with HTTP 200 when maxresdefault does not exist
        if (
          currentSrc.includes('/maxresdefault.jpg') &&
          e.currentTarget.naturalWidth <= 120 &&
          idx + 1 < candidates.length
        ) {
          setIdx((prev) => prev + 1);
        }
      }}
      onError={() => {
        if (idx + 1 <= candidates.length) {
          setIdx((prev) => prev + 1);
        }
      }}
      className={className}
    />
  );
}

export function FilmCard({
  album,
  onPlay,
}: {
  album: CmsAlbum;
  onPlay: (album: CmsAlbum) => void;
}) {
  const thumbCandidates = useMemo(() => getFilmThumbCandidates(album), [album]);
  const videoCount = Math.max(
    album.mediaCount || 0,
    (album.previewMedia || []).filter((m) => m.type === 'video' || Boolean(m.videoEmbedUrl)).length
  );

  return (
    <article className="group bg-white border border-[#E3E3DD] flex flex-col h-full overflow-hidden transition-shadow duration-200 hover:shadow-[0_14px_34px_rgba(20,20,20,0.07)]">
      <button
        type="button"
        onClick={() => onPlay(album)}
        aria-label={`Play ${album.title}`}
        className="text-left flex flex-col flex-1 w-full p-0 border-0 bg-transparent cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A97A1D]"
      >
        {/* 16:9 Cinema Thumbnail */}
        <div className="relative w-full aspect-video bg-[#101010] overflow-hidden">
          <FallbackFilmThumb
            candidates={thumbCandidates}
            alt={album.title}
            className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          />
          <div className="absolute inset-0 bg-black/25 group-hover:bg-black/40 transition-colors flex items-center justify-center">
            <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-black/75 border-2 border-[#E9B949] text-[#E9B949] group-hover:bg-[#E9B949] group-hover:text-[#101010] transition-colors inline-flex items-center justify-center shadow-lg">
              <Play className="w-6 h-6 fill-current ml-0.5" aria-hidden="true" />
            </span>
          </div>
          {videoCount > 1 && (
            <span className="absolute bottom-2.5 right-2.5 bg-black/80 text-white text-[11px] font-semibold px-2.5 py-1 tabular-nums">
              {videoCount} Videos
            </span>
          )}
        </div>

        {/* Film Card Metadata */}
        <div className="p-5 flex flex-col flex-1 w-full">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A] mb-1.5">
            <span className="text-[#A97A1D] font-semibold">{album.categoryName || 'Wedding Film'}</span>
            {album.location && (
              <>
                <span aria-hidden="true">·</span>
                <span>{album.location}</span>
              </>
            )}
          </div>

          <h3 className="font-serif-en text-lg sm:text-xl font-bold text-[#141414] group-hover:text-[#A97A1D] transition-colors leading-snug m-0">
            {album.title}
          </h3>
          {album.titleBn && album.titleBn.trim() && album.titleBn.trim() !== album.title.trim() && (
            <p className="font-bn text-xs sm:text-sm text-[#5F5F5A] mt-0.5 mb-0">{album.titleBn}</p>
          )}

          {album.description && album.description.trim() && (
            <p className="mt-2.5 mb-0 text-sm text-[#5F5F5A] leading-relaxed line-clamp-2">
              {album.description.trim()}
            </p>
          )}

          <div className="mt-auto pt-4">
            <div className="pt-3 border-t border-[#E3E3DD]/80 flex items-center justify-between gap-2 text-xs text-[#5F5F5A]">
              <span className="tabular-nums font-medium">
                {videoCount > 0 ? `${videoCount} ${videoCount === 1 ? 'Film' : 'Films'}` : '4K Film'}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-[#141414] group-hover:text-[#A97A1D] transition-colors">
                Watch Film
                <Play className="w-3 h-3 fill-current" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </button>
    </article>
  );
}

export function FilmPlayerModal({
  album,
  onClose,
}: {
  album: CmsAlbum | null;
  onClose: () => void;
}) {
  const [fullAlbum, setFullAlbum] = useState<CmsAlbum | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeVideoIdx, setActiveVideoIdx] = useState(0);

  // Lock body scroll & Esc key close while modal is open
  useEffect(() => {
    if (!album) return;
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
  }, [album, onClose]);

  // Fetch full album mediaItems so multi-video albums show every video
  useEffect(() => {
    if (!album) {
      setFullAlbum(null);
      setActiveVideoIdx(0);
      return;
    }

    let active = true;
    setActiveVideoIdx(0);
    setFullAlbum(album);
    setLoading(true);

    fetch(`/api/albums/${encodeURIComponent(album.slug)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.album) {
          setFullAlbum(data.album as CmsAlbum);
        }
      })
      .catch(() => {
        // Keep preview album data
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [album]);

  const resolvedAlbum = fullAlbum || album;
  const videos = useMemo(() => {
    if (!resolvedAlbum) return [] as CmsMediaItem[];
    const source = Array.isArray(resolvedAlbum.mediaItems) && resolvedAlbum.mediaItems.length > 0
      ? resolvedAlbum.mediaItems
      : Array.isArray(resolvedAlbum.previewMedia)
      ? resolvedAlbum.previewMedia
      : [];
    return source.filter((item) => item.type === 'video' || Boolean(item.videoEmbedUrl));
  }, [resolvedAlbum]);

  // Returning null completely unmounts the iframe, immediately stopping playback
  if (!album || !resolvedAlbum || typeof document === 'undefined') return null;

  const safeIdx = activeVideoIdx < videos.length ? activeVideoIdx : 0;
  const activeVideo = videos[safeIdx] || null;
  const embedUrl = buildNoCookieEmbedUrl(activeVideo?.videoEmbedUrl);
  const displayTitle =
    videos.length > 1 && activeVideo?.title?.trim()
      ? activeVideo.title.trim()
      : resolvedAlbum.title;
  const displayDescription =
    (activeVideo?.description || '').trim() || (resolvedAlbum.description || '').trim();
  const albumCoverFallback =
    resolvedAlbum.coverMediumUrl || resolvedAlbum.coverLargeUrl || resolvedAlbum.coverThumbUrl || '';

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] bg-black/88 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="film-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-[#101010] text-white w-full max-w-[960px] max-h-[92vh] flex flex-col overflow-hidden border border-white/15 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#E9B949] m-0 truncate">
              {resolvedAlbum.categoryName || 'Wedding Film'}
              {resolvedAlbum.location ? ` · ${resolvedAlbum.location}` : ''}
            </p>
            <h2
              id="film-modal-title"
              className="font-serif-en text-base sm:text-lg font-bold text-white m-0 truncate"
            >
              {resolvedAlbum.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close video player"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center border border-white/20 bg-white/5 hover:bg-[#E9B949] hover:text-[#101010] hover:border-[#E9B949] text-white transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Player + Info + Multi-Video Switcher */}
        <div className="overflow-y-auto flex-1">
          {/* 16:9 Embedded YouTube-NoCookie Player */}
          <div className="w-full aspect-video bg-black relative">
            {embedUrl ? (
              <iframe
                key={`${resolvedAlbum.id}-${activeVideo?.id ?? safeIdx}-${embedUrl}`}
                src={embedUrl}
                title={displayTitle}
                className="w-full h-full border-0 block"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            ) : loading ? (
              <div className="w-full h-full flex items-center justify-center text-sm text-white/70">
                Loading film…
              </div>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-center p-6 text-white/75">
                <Film className="w-10 h-10 text-[#E9B949]" strokeWidth={1.5} aria-hidden="true" />
                <p className="m-0 text-sm">Video link is not available for this film yet.</p>
              </div>
            )}
          </div>

          {/* Title + Description below video */}
          <div className="p-5 sm:p-6 space-y-5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-serif-en text-xl sm:text-2xl font-bold text-white m-0">
                  {displayTitle}
                </h3>
                {resolvedAlbum.eventDate && (
                  <span className="text-xs text-white/60">{resolvedAlbum.eventDate}</span>
                )}
              </div>
              {resolvedAlbum.titleBn &&
                resolvedAlbum.titleBn.trim() &&
                resolvedAlbum.titleBn.trim() !== displayTitle && (
                  <p className="font-bn text-sm text-white/70 m-0">{resolvedAlbum.titleBn}</p>
                )}
              {displayDescription && (
                <p className="text-sm text-white/80 leading-relaxed pt-1 m-0 max-w-[72ch]">
                  {displayDescription}
                </p>
              )}
            </div>

            {/* Multi-video playlist switcher when album has > 1 video */}
            {videos.length > 1 && (
              <div className="pt-4 border-t border-white/10 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E9B949] m-0">
                  Films in This Collection ({videos.length})
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {videos.map((vid, idx) => {
                    const isActive = idx === safeIdx;
                    const vidThumbs = getVideoThumbCandidates(vid, albumCoverFallback);
                    return (
                      <button
                        key={vid.id}
                        type="button"
                        onClick={() => setActiveVideoIdx(idx)}
                        className={`flex items-center gap-3 p-2.5 text-left border transition-colors cursor-pointer min-h-[64px] ${
                          isActive
                            ? 'border-[#E9B949] bg-white/10 text-white'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/30 text-white/80 hover:text-white'
                        }`}
                      >
                        <div className="relative w-24 aspect-video bg-black shrink-0 overflow-hidden">
                          <FallbackFilmThumb
                            candidates={vidThumbs}
                            alt={vid.title || `Film ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/30 flex items-center justify-center">
                            <Play className="w-4 h-4 text-[#E9B949] fill-[#E9B949]" aria-hidden="true" />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#E9B949] m-0">
                            {isActive ? 'Now Playing' : `Film ${idx + 1}`}
                          </p>
                          <p className="text-sm font-medium m-0 truncate">
                            {vid.title?.trim() || `${resolvedAlbum.title} — Part ${idx + 1}`}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
