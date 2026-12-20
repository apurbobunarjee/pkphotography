import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BrandLogo } from './PublicLayout';
import { ResilientImage } from './ResilientImage';

export interface LightboxPhoto {
  src: string;
  alt: string;
  thumb?: string;
}

interface PhotoLightboxProps {
  photos: LightboxPhoto[];
  currentIndex: number | null;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}

function padTwo(n: number): string {
  return (n < 10 ? '0' : '') + n;
}

export function PhotoLightbox({
  photos,
  currentIndex,
  onChangeIndex,
  onClose,
}: PhotoLightboxProps) {
  const { settings } = useSiteSettings();
  const touchStartX = useRef<number | null>(null);
  const activeThumbRef = useRef<HTMLButtonElement | null>(null);

  const isOpen = currentIndex !== null && photos.length > 0;
  const safeIndex = isOpen ? ((currentIndex % photos.length) + photos.length) % photos.length : 0;

  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') {
        onChangeIndex((safeIndex - 1 + photos.length) % photos.length);
      }
      if (e.key === 'ArrowRight') {
        onChangeIndex((safeIndex + 1) % photos.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, safeIndex, photos.length, onChangeIndex, onClose]);

  useEffect(() => {
    if (isOpen && activeThumbRef.current?.scrollIntoView) {
      activeThumbRef.current.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  }, [isOpen, safeIndex]);

  if (!isOpen || typeof document === 'undefined') return null;

  const activePhoto = photos[safeIndex];
  const customLogoUrl = settings.logo_url?.trim() || '';

  return createPortal(
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
        if (Math.abs(dx) > 42) {
          onChangeIndex((safeIndex + (dx < 0 ? 1 : -1) + photos.length) % photos.length);
        }
        touchStartX.current = null;
      }}
    >
      <button className="lb-x" type="button" onClick={onClose} aria-label="Close viewer">
        ✕
      </button>

      <div className="lb-watermark">
        <BrandLogo
          src={customLogoUrl}
          alt=""
          fallbackVariant="dark"
          fallbackSize="xs"
        />
        <span>{settings.brand_name?.trim() || 'PK Photography'}</span>
      </div>

      <div
        className="lb-stage"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <ResilientImage
          src={activePhoto.src}
          alt={activePhoto.alt}
          loading="eager"
          className="max-w-full max-h-full object-contain"
        />

        {photos.length > 1 && (
          <>
            <button
              className="lb-arrow prev"
              type="button"
              onClick={() => onChangeIndex((safeIndex - 1 + photos.length) % photos.length)}
              aria-label="Previous photo"
            >
              ‹
            </button>
            <button
              className="lb-arrow next"
              type="button"
              onClick={() => onChangeIndex((safeIndex + 1) % photos.length)}
              aria-label="Next photo"
            >
              ›
            </button>
          </>
        )}

        <span className="lb-counter tabular-nums">
          {padTwo(safeIndex + 1)} / {padTwo(photos.length)}
        </span>
      </div>

      <div className="lb-thumbs">
        {photos.map((photo, idx) => (
          <button
            key={`${photo.src}-${idx}`}
            ref={idx === safeIndex ? activeThumbRef : null}
            type="button"
            className={idx === safeIndex ? 'active' : ''}
            aria-label={`Photo ${idx + 1}`}
            onClick={() => onChangeIndex(idx)}
          >
            <ResilientImage
              src={photo.thumb || photo.src}
              alt=""
              loading="lazy"
              className="w-[74px] h-[52px] object-cover block"
            />
          </button>
        ))}
      </div>
    </div>,
    document.body
  );
}

