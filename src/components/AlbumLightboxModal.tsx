import { Camera, ChevronLeft, ChevronRight, MapPin, Play, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { CmsAlbum, CmsMediaItem } from '../types/cms';
import { ResilientImage } from './ResilientImage';

interface AlbumLightboxModalProps {
  albumSlug: string | null;
  initialMediaId?: number | null;
  onClose: () => void;
}

function formatExifSummary(exif: CmsMediaItem['exif']): string[] {
  if (!exif) return [];
  const parts: string[] = [];
  if (exif.camera) parts.push(exif.camera);
  if (exif.lens) parts.push(exif.lens);
  if (exif.aperture) parts.push(exif.aperture);
  if (exif.shutter) parts.push(exif.shutter);
  if (exif.iso) parts.push(`ISO ${exif.iso}`);
  return parts;
}

export function AlbumLightboxModal({
  albumSlug,
  initialMediaId = null,
  onClose,
}: AlbumLightboxModalProps) {
  const [album, setAlbum] = useState<CmsAlbum | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (!albumSlug) {
      setAlbum(null);
      return;
    }
    let active = true;
    setLoading(true);
    fetch(`/api/albums/${encodeURIComponent(albumSlug)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!active || !data?.album) return;
        const loaded: CmsAlbum = data.album;
        setAlbum(loaded);
        if (initialMediaId && Array.isArray(loaded.mediaItems)) {
          const foundIdx = loaded.mediaItems.findIndex((m) => m.id === initialMediaId);
          setActiveIndex(foundIdx >= 0 ? foundIdx : 0);
        } else {
          setActiveIndex(0);
        }
      })
      .catch(() => {
        if (active) setAlbum(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [albumSlug, initialMediaId]);

  const items = album?.mediaItems || [];

  useEffect(() => {
    if (!albumSlug) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (items.length > 1) {
        if (e.key === 'ArrowRight') {
          setActiveIndex((prev) => (prev + 1) % items.length);
        }
        if (e.key === 'ArrowLeft') {
          setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [albumSlug, items.length, onClose]);

  if (!albumSlug || typeof document === 'undefined') return null;

  const currentMedia = items[activeIndex] || null;
  const exifParts = currentMedia ? formatExifSummary(currentMedia.exif) : [];

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] w-screen h-dvh bg-black/94 backdrop-blur-xs flex flex-col justify-between p-4 sm:p-6 overflow-y-auto overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-label={album?.title || 'Album Lightbox'}
      onClick={onClose}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null || items.length <= 1) return;
        const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
        if (Math.abs(dx) > 42) {
          setActiveIndex((prev) => (prev + (dx < 0 ? 1 : -1) + items.length) % items.length);
        }
        touchStartX.current = null;
      }}
    >
      {/* Top Bar */}
      <div
        className="max-w-6xl w-full mx-auto flex items-center justify-between gap-4 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/70">
            <span className="text-[#E9B949] font-medium">{album?.categoryName || 'Portfolio'}</span>
            {album?.location && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {album.location}
                </span>
              </>
            )}
            {album?.eventDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>{album.eventDate}</span>
              </>
            )}
            {items.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {activeIndex + 1} / {items.length}
                </span>
              </>
            )}
          </div>
          <h2 className="font-serif-en text-xl sm:text-2xl text-white truncate mt-0.5">
            {album?.title || 'Loading album...'}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close lightbox"
          className="w-10 h-10 bg-white/10 hover:bg-white/20 text-white inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main High-Resolution Stage (largeUrl / video embed) */}
      <div
        className="relative max-w-5xl w-full mx-auto my-4 flex-1 flex items-center justify-center min-h-[280px]"
        onClick={(e) => e.stopPropagation()}
      >
        {loading ? (
          <div className="text-sm text-white/70 py-16">Loading high-resolution gallery...</div>
        ) : !currentMedia ? (
          <div className="text-sm text-white/70 py-16">
            This album does not have uploaded photos yet.
          </div>
        ) : currentMedia.type === 'video' && currentMedia.videoEmbedUrl ? (
          <div className="w-full aspect-video max-h-[68vh] bg-black border border-white/15 overflow-hidden">
            <iframe
              src={currentMedia.videoEmbedUrl}
              title={currentMedia.title || album?.title || 'Wedding Film'}
              className="w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : (
          <div className="relative w-full max-h-[66vh] aspect-[16/10] bg-[#0B0B0B] border border-white/10 overflow-hidden">
            <ResilientImage
              src={currentMedia.largeUrl || currentMedia.mediumUrl}
              alt={currentMedia.altText || currentMedia.title || album?.title || 'Wedding photograph'}
              loading="eager"
              className="w-full h-full object-contain bg-black"
            />
          </div>
        )}

        {items.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev - 1 + items.length) % items.length)}
              aria-label="Previous photo"
              className="absolute left-2 sm:-left-14 top-1/2 -translate-y-1/2 w-11 h-11 bg-black/75 hover:bg-[#E9B949] text-white hover:text-[#141414] border border-white/15 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % items.length)}
              aria-label="Next photo"
              className="absolute right-2 sm:-right-14 top-1/2 -translate-y-1/2 w-11 h-11 bg-black/75 hover:bg-[#E9B949] text-white hover:text-[#141414] border border-white/15 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}
      </div>

      {/* Bottom Info: EXIF Metadata + Thumb Strip + Book CTA */}
      <div
        className="max-w-5xl w-full mx-auto space-y-4 border-t border-white/10 pt-4 text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            {currentMedia?.title && (
              <p className="font-serif-en text-lg text-white">{currentMedia.title}</p>
            )}
            {exifParts.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#E9B949] tabular-nums">
                <Camera className="w-3.5 h-3.5 shrink-0" />
                {exifParts.map((part, i) => (
                  <span key={`${part}-${i}`}>
                    {i > 0 && <span className="text-white/35 mr-2">·</span>}
                    {part}
                  </span>
                ))}
              </div>
            )}
            {album?.description && (
              <p className="text-xs sm:text-sm text-white/70 max-w-3xl leading-relaxed">
                {album.description}
              </p>
            )}
          </div>

          <Link
            to={`/book?story=${encodeURIComponent(album?.title || '')}`}
            onClick={onClose}
            className="px-5 py-2.5 bg-[#E9B949] text-[#141414] text-xs sm:text-sm font-semibold hover:bg-white transition-colors whitespace-nowrap self-start md:self-auto shrink-0"
          >
            Book a Similar Story
          </Link>
        </div>

        {/* Thumbnail Strip (thumbUrl) */}
        {items.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`View item ${idx + 1}`}
                className={`relative w-16 h-11 shrink-0 overflow-hidden border-2 transition-all cursor-pointer ${
                  idx === activeIndex
                    ? 'border-[#E9B949] opacity-100'
                    : 'border-transparent opacity-55 hover:opacity-90'
                }`}
              >
                <ResilientImage
                  src={item.thumbUrl}
                  alt={item.altText || item.title}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                {item.type === 'video' && (
                  <span className="absolute inset-0 bg-black/35 flex items-center justify-center">
                    <Play className="w-3 h-3 text-[#E9B949] fill-[#E9B949]" />
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
