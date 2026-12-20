import { ChevronLeft, ChevronRight, MapPin, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { StoryItem } from '../data/brand';
import { ResilientImage } from './ResilientImage';

interface StoryModalProps {
  story: StoryItem | null;
  onClose: () => void;
}

export function StoryModal({ story, onClose }: StoryModalProps) {
  const [photoIndex, setPhotoIndex] = useState(0);

  useEffect(() => {
    setPhotoIndex(0);
  }, [story?.id]);

  useEffect(() => {
    if (!story) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        setPhotoIndex((prev) => (prev + 1) % Math.max(story.gallery.length, 1));
      }
      if (e.key === 'ArrowLeft') {
        setPhotoIndex(
          (prev) => (prev - 1 + Math.max(story.gallery.length, 1)) % Math.max(story.gallery.length, 1)
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [story, onClose]);

  if (!story || typeof document === 'undefined') return null;

  const images = story.gallery.length > 0 ? story.gallery : [story.coverImage];
  const currentImg = images[photoIndex] || story.coverImage;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] w-screen h-dvh flex items-center justify-center bg-black/80 backdrop-blur-[2px] p-4 sm:p-6 overflow-y-auto overscroll-contain"
      role="dialog"
      aria-modal="true"
      aria-label={story.title}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl bg-white border border-[#E3E3DD] overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close story"
          className="absolute top-4 right-4 z-20 w-10 h-10 bg-black/75 text-white hover:text-[#E9B949] inline-flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Main Story Frame */}
        <div className="relative aspect-[16/10] bg-[#101010] overflow-hidden">
          <ResilientImage
            src={currentImg}
            alt={story.title}
            className="w-full h-full object-cover"
          />
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setPhotoIndex((prev) => (prev - 1 + images.length) % images.length)}
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-black/60 text-white hover:text-[#E9B949] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setPhotoIndex((prev) => (prev + 1) % images.length)}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 bg-black/60 text-white hover:text-[#E9B949] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {/* Thumbnail Strip */}
        {images.length > 1 && (
          <div className="flex items-center gap-2 px-6 py-3 bg-[#F6F6F3] border-b border-[#E3E3DD]">
            {images.map((imgUrl, idx) => (
              <button
                key={`${story.slug}-${idx}`}
                type="button"
                onClick={() => setPhotoIndex(idx)}
                className={`relative w-16 h-11 overflow-hidden border-2 transition-colors cursor-pointer ${
                  idx === photoIndex ? 'border-[#A97A1D]' : 'border-transparent opacity-65 hover:opacity-100'
                }`}
                aria-label={`View frame ${idx + 1}`}
              >
                <ResilientImage src={imgUrl} alt="" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}

        {/* Editorial Details */}
        <div className="p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A]">
            <span className="text-[#A97A1D] font-medium">{story.eventType}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#5F5F5A]" />
              {story.location}
            </span>
            <span aria-hidden="true">·</span>
            <span>{story.eventDate}</span>
          </div>

          <h3 className="font-serif-en text-2xl sm:text-3xl text-[#141414]">{story.title}</h3>
          <p className="text-[15px] leading-relaxed text-[#5F5F5A] max-w-3xl">{story.storyBody}</p>

          <div className="pt-4 border-t border-[#E3E3DD] flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs text-[#5F5F5A]">
              Photographed by PK Photography · Sreemangal
            </span>
            <Link
              to={`/book?story=${encodeURIComponent(story.title)}`}
              onClick={onClose}
              className="inline-flex items-center justify-center px-6 py-2.5 bg-[#141414] text-white text-sm font-medium hover:bg-[#A97A1D] transition-colors whitespace-nowrap"
            >
              Book a Similar Story
            </Link>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
