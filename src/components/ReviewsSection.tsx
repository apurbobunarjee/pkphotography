import { CheckCircle2, Lock, PenLine, RefreshCw, Star, X } from 'lucide-react';
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { PublicReviewRecord } from '../types/cms';
import { formatCount } from '../utils/formatCount';

const EVENT_TYPE_OPTIONS = [
  'Wedding',
  'Outdoor',
  'Pre-Wedding',
  'Post-Wedding',
  'Other',
] as const;

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

const INITIAL_VISIBLE_COUNT = 6;

function hasBengali(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

function containsBlockedLink(text: string): boolean {
  if (!text) return false;
  return /(?:https?|ftp):\/\/|\bwww\.|javascript:/i.test(text);
}

function formatReviewDate(raw: string | null | undefined): string {
  if (!raw) return '';
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Syncs AggregateRating inside the existing homepage LocalBusiness JSON-LD node ONLY
 * when approvedCount >= 1. Omits it cleanly when 0 and never creates a duplicate node.
 */
function syncAggregateRatingJsonLd(approvedCount: number, averageRating: number): void {
  if (typeof document === 'undefined') return;
  const scriptEl =
    (document.head.querySelector('script[data-pk-jsonld="ssr"]') as HTMLScriptElement | null) ||
    (document.head.querySelector('script[data-pk-jsonld="true"]') as HTMLScriptElement | null);
  if (!scriptEl || !scriptEl.textContent) return;

  try {
    const parsed = JSON.parse(scriptEl.textContent);
    const nodes: Array<Record<string, unknown>> = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object'
      ? [parsed as Record<string, unknown>]
      : [];

    const businessNode = nodes.find((node) => {
      if (!node || typeof node !== 'object') return false;
      const idStr = typeof node['@id'] === 'string' ? node['@id'] : '';
      if (idStr.endsWith('/#organization')) return true;
      const typeVal = node['@type'];
      if (Array.isArray(typeVal)) return typeVal.includes('LocalBusiness');
      return typeVal === 'LocalBusiness';
    });

    if (!businessNode) return;

    if (approvedCount >= 1 && Number.isFinite(averageRating) && averageRating > 0) {
      businessNode.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Math.round(averageRating * 10) / 10,
        reviewCount: approvedCount,
        bestRating: 5,
        worstRating: 1,
      };
    } else if ('aggregateRating' in businessNode) {
      delete businessNode.aggregateRating;
    } else {
      return;
    }

    scriptEl.textContent = JSON.stringify(Array.isArray(parsed) ? nodes : businessNode);
  } catch {
    // Preserve existing JSON-LD untouched if unparseable
  }
}

function StaticStars({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'md' }) {
  const safe = Math.max(0, Math.min(5, Math.round(rating)));
  const iconClass = size === 'md' ? 'w-5 h-5' : 'w-4 h-4';
  return (
    <div
      className="inline-flex items-center gap-0.5 shrink-0"
      role="img"
      aria-label={`${safe} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          className={`${iconClass} ${
            n <= safe ? 'fill-[#E9B949] text-[#A97A1D]' : 'text-[#D6D6CE]'
          }`}
          aria-hidden="true"
        />
      ))}
    </div>
  );
}

interface WriteReviewModalProps {
  open: boolean;
  onClose: () => void;
}

const WriteReviewModal = memo(function WriteReviewModal({ open, onClose }: WriteReviewModalProps) {
  const [name, setName] = useState('');
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [reviewText, setReviewText] = useState('');
  const [eventType, setEventType] = useState('');
  const [contact, setContact] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);
  const starRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  const handleClose = useCallback(() => {
    if (submitting) return;
    setError('');
    setSuccessMessage('');
    onClose();
  }, [submitting, onClose]);

  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;

  // Body scroll lock, Escape close, initial focus & restoration — runs ONLY when `open` toggles
  // so parent re-renders (e.g. HomePage hero carousel ticks) never re-run cleanup or yank focus back to Your Name
  useEffect(() => {
    if (!open) return;

    prevFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      if (nameInputRef.current) {
        nameInputRef.current.focus();
      } else {
        closeBtnRef.current?.focus();
      }
    }, 20);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      prevFocusedRef.current?.focus();
    };
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  const handleStarKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, currentVal: number) => {
    let nextVal: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      nextVal = Math.min(5, currentVal + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      nextVal = Math.max(1, currentVal - 1);
    } else if (e.key === 'Home') {
      nextVal = 1;
    } else if (e.key === 'End') {
      nextVal = 5;
    }
    if (nextVal !== null) {
      e.preventDefault();
      setRating(nextVal);
      starRefs.current[nextVal]?.focus();
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const trimmedName = name.trim();
    const trimmedReview = reviewText.trim();
    const trimmedContact = contact.trim();

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setError('Please enter your name (2 to 80 characters).');
      return;
    }
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setError('Please select a star rating between 1 and 5.');
      return;
    }
    if (trimmedReview.length < 10 || trimmedReview.length > 1000) {
      setError('Please write a review between 10 and 1000 characters.');
      return;
    }
    if (trimmedContact.length > 120) {
      setError('Contact details must be 120 characters or fewer.');
      return;
    }
    if (
      containsBlockedLink(trimmedName) ||
      containsBlockedLink(trimmedReview) ||
      containsBlockedLink(trimmedContact)
    ) {
      setError('Links and website URLs are not allowed in reviews.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmedName,
          rating,
          review_text: trimmedReview,
          event_type: eventType,
          contact: trimmedContact,
          website,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data?.error || 'Unable to submit your review right now. Please try again.');
        return;
      }

      // Reset entered fields strictly on 201 Created
      if (res.status === 201) {
        setName('');
        setRating(5);
        setHoverRating(0);
        setReviewText('');
        setEventType('');
        setContact('');
        setWebsite('');
      }
      setSuccessMessage(
        typeof data?.message === 'string' && data.message.trim()
          ? data.message.trim()
          : 'Thank you for your review! It will be published after verification.'
      );
    } catch {
      setError('Network error while submitting your review. Your text has been kept — please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const activeStarDisplay = hoverRating || rating;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="write-review-modal-title"
      onClick={handleClose}
    >
      <div
        ref={dialogRef}
        className="bg-white border border-[#E3E3DD] w-full max-w-[560px] max-h-[90dvh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="shrink-0 bg-[#101010] text-white px-5 sm:px-7 py-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#E9B949] m-0">
              Client Feedback
            </p>
            <h3
              id="write-review-modal-title"
              className="font-serif-en text-2xl font-bold text-white m-0 mt-1"
            >
              Write a Review
            </h3>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            disabled={submitting}
            onClick={handleClose}
            aria-label="Close review form"
            className="w-10 h-10 -mr-1 inline-flex items-center justify-center text-white/75 hover:text-[#E9B949] transition-colors bg-transparent border-0 cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Body & Sticky Footer */}
        {successMessage ? (
          <div className="flex-1 overflow-y-auto p-5 sm:p-7">
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 mx-auto bg-[#F6F6F3] border border-[#E3E3DD] flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6 text-[#A97A1D]" aria-hidden="true" />
              </div>
              <h4 className="font-serif-en text-2xl font-bold text-[#141414] m-0">
                Thank You
              </h4>
              <p className="text-sm sm:text-base text-[#3c3b36] leading-relaxed max-w-[42ch] mx-auto m-0">
                {successMessage}
              </p>
              <div className="pt-3">
                <button
                  type="button"
                  onClick={handleClose}
                  className="btn-solid min-w-[140px]"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0" noValidate>
            <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-5">
              {error && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 text-sm leading-snug"
                >
                  {error}
                </div>
              )}

              {/* Hidden Honeypot */}
              <div
                aria-hidden="true"
                className="absolute -left-[9999px] w-px h-px overflow-hidden opacity-0 pointer-events-none"
              >
                <label htmlFor="write-review-website">Website</label>
                <input
                  id="write-review-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              {/* Star Rating */}
              <fieldset className="border-0 p-0 m-0 space-y-2">
                <legend className="text-xs font-semibold uppercase tracking-[0.14em] text-[#141414] p-0">
                  Your Rating <span className="text-[#A97A1D]">*</span>
                </legend>
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="radiogroup"
                    aria-label="Star rating"
                    className="inline-flex items-center gap-0.5"
                    onMouseLeave={() => setHoverRating(0)}
                  >
                    {[1, 2, 3, 4, 5].map((starVal) => {
                      const isFilled = starVal <= activeStarDisplay;
                      const isChecked = starVal === rating;
                      return (
                        <button
                          key={starVal}
                          ref={(el) => {
                            starRefs.current[starVal] = el;
                          }}
                          type="button"
                          role="radio"
                          aria-checked={isChecked}
                          aria-label={`${starVal} ${starVal === 1 ? 'star' : 'stars'} — ${RATING_LABELS[starVal]}`}
                          tabIndex={isChecked ? 0 : -1}
                          onMouseEnter={() => setHoverRating(starVal)}
                          onClick={() => setRating(starVal)}
                          onKeyDown={(e) => handleStarKeyDown(e, starVal)}
                          className="w-11 h-11 inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A97A1D]"
                        >
                          <Star
                            className={`w-7 h-7 transition-transform ${
                              isFilled
                                ? 'fill-[#E9B949] text-[#A97A1D] scale-105'
                                : 'text-[#D6D6CE]'
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                  <span className="text-xs font-semibold text-[#5F5F5A] tabular-nums">
                    {activeStarDisplay}/5 — {RATING_LABELS[activeStarDisplay]}
                  </span>
                </div>
              </fieldset>

              {/* Reviewer Name */}
              <div className="space-y-1.5">
                <label
                  htmlFor="write-review-name"
                  className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#141414]"
                >
                  Your Name <span className="text-[#A97A1D]">*</span>
                </label>
                <input
                  ref={nameInputRef}
                  id="write-review-name"
                  name="reviewer_name"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Tanvir & Nusrat"
                  className={`w-full bg-white border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] focus:outline-none focus:border-[#141414] ${
                    hasBengali(name) ? 'font-bn' : ''
                  }`}
                />
              </div>

              {/* Event Type */}
              <div className="space-y-1.5">
                <label
                  htmlFor="write-review-event-type"
                  className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#141414]"
                >
                  Event Type <span className="text-[#5F5F5A] font-normal">(Optional)</span>
                </label>
                <select
                  id="write-review-event-type"
                  name="event_type"
                  autoComplete="off"
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value)}
                  className="w-full bg-white border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] focus:outline-none focus:border-[#141414]"
                >
                  <option value="">Select event type</option>
                  {EVENT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {/* Review Text */}
              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="write-review-experience"
                    className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#141414]"
                  >
                    Your Experience <span className="text-[#A97A1D]">*</span>
                  </label>
                  <span className="text-[11px] text-[#5F5F5A] tabular-nums">
                    {reviewText.trim().length}/1000
                  </span>
                </div>
                <textarea
                  id="write-review-experience"
                  name="review_text"
                  autoComplete="off"
                  required
                  rows={4}
                  minLength={10}
                  maxLength={1000}
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder="Share how our photography or cinematography team captured your day..."
                  className={`w-full bg-white border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] leading-relaxed focus:outline-none focus:border-[#141414] resize-y ${
                    hasBengali(reviewText) ? 'font-bn' : ''
                  }`}
                />
              </div>

              {/* Optional Private Contact */}
              <div className="space-y-1.5">
                <label
                  htmlFor="write-review-contact"
                  className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#141414]"
                >
                  <Lock className="w-3.5 h-3.5 text-[#A97A1D] shrink-0" aria-hidden="true" />
                  <span>Phone or Email (Optional — Private)</span>
                </label>
                <input
                  id="write-review-contact"
                  name="reviewer_contact"
                  type="text"
                  autoComplete="off"
                  maxLength={120}
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="01XXX-XXXXXX or email@example.com"
                  className="w-full bg-white border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] focus:outline-none focus:border-[#141414]"
                />
                <p className="text-xs text-[#5F5F5A] m-0">
                  Private for booking verification only — never displayed publicly.
                </p>
              </div>

            </div>

            {/* Sticky / Always-Visible Footer */}
            <div className="shrink-0 bg-white border-t border-[#E3E3DD] px-5 sm:px-7 py-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={handleClose}
                className="px-5 py-2.5 min-h-[44px] text-xs font-semibold uppercase tracking-[0.14em] border border-[#E3E3DD] text-[#141414] hover:border-[#141414] bg-white cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-solid !min-h-[44px] !px-6 disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit Review'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
});

export function ReviewsSection() {
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [reviews, setReviews] = useState<PublicReviewRecord[]>([]);
  const [averageRating, setAverageRating] = useState(0);
  const [approvedCount, setApprovedCount] = useState(0);
  const [showAll, setShowAll] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const activeAbortRef = useRef<AbortController | null>(null);
  const handleCloseModal = useCallback(() => setModalOpen(false), []);

  const loadReviews = useCallback(() => {
    activeAbortRef.current?.abort();
    const controller = new AbortController();
    activeAbortRef.current = controller;

    setLoading(true);
    setFetchError(false);

    fetch('/api/reviews?limit=50', {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error('Failed to fetch reviews');
        return res.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        const list: PublicReviewRecord[] = Array.isArray(data?.reviews) ? data.reviews : [];
        const avg = typeof data?.averageRating === 'number' ? data.averageRating : 0;
        const cnt = typeof data?.approvedCount === 'number' ? data.approvedCount : list.length;
        setReviews(list);
        setAverageRating(avg);
        setApprovedCount(cnt);
        syncAggregateRatingJsonLd(cnt, avg);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setFetchError(true);
        syncAggregateRatingJsonLd(0, 0);
        setLoading(false);
      });
  }, []);

  // Fetch immediately on mount (page load) with AbortController cleanup on unmount
  useEffect(() => {
    loadReviews();
    return () => {
      activeAbortRef.current?.abort();
      syncAggregateRatingJsonLd(0, 0);
    };
  }, [loadReviews]);

  const visibleReviews = showAll ? reviews : reviews.slice(0, INITIAL_VISIBLE_COUNT);
  const hasMore = reviews.length > INITIAL_VISIBLE_COUNT;
  const showEmptyState = !loading && !fetchError && (approvedCount === 0 || reviews.length === 0);

  return (
    <section
      id="reviews"
      aria-labelledby="client-reviews-heading"
      className="bg-[#F6F6F3] border-t border-[#E3E3DD] py-16 sm:py-24 px-5 overflow-x-hidden"
    >
      <div className="max-w-[1160px] mx-auto min-w-0">
        {/* Section Heading */}
        <div className="text-center max-w-[680px] mx-auto">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#A97A1D] m-0 mb-2">
            CLIENT REVIEWS
          </p>
          <h2
            id="client-reviews-heading"
            className="font-serif-en font-extrabold uppercase tracking-[0.04em] text-[clamp(1.7rem,3.4vw,2.4rem)] leading-tight text-[#141414] m-0"
          >
            WORDS FROM OUR COUPLES
          </h2>
          <p className="sec-intro mt-3">
            Honest feedback from weddings, receptions, and outdoor stories photographed across
            Bangladesh.
          </p>
        </div>

        {/* Summary & Write a Review Action (rendered immediately on load/error/populated; empty state carries the CTA button directly) */}
        {!showEmptyState && (
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6">
            {!loading && !fetchError && approvedCount >= 1 && (
              <div className="inline-flex flex-wrap items-center justify-center gap-2.5 bg-white border border-[#E3E3DD] px-5 py-2.5">
                <StaticStars rating={averageRating} size="md" />
                <span className="font-serif-en text-xl font-extrabold text-[#141414] tabular-nums">
                  {averageRating.toFixed(1)}
                </span>
                <span className="text-xs text-[#5F5F5A] tabular-nums">
                  ({formatCount(approvedCount, 'Verified Review')})
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="btn-outline !min-h-[44px] !px-5 !text-sm"
            >
              <PenLine className="w-4 h-4 text-[#A97A1D]" aria-hidden="true" />
              Write a Review
            </button>
          </div>
        )}

        {/* Content Body (stable min-height prevents layout shift while loading) */}
        <div className="mt-10 min-h-[240px]">
          {loading ? (
            <div
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
              aria-busy="true"
              aria-label="Loading client reviews"
            >
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="bg-white border border-[#E3E3DD] p-6 space-y-4 min-h-[210px] animate-pulse"
                >
                  <div className="h-4 w-28 bg-[#F6F6F3]" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-full bg-[#F6F6F3]" />
                    <div className="h-3.5 w-5/6 bg-[#F6F6F3]" />
                    <div className="h-3.5 w-3/4 bg-[#F6F6F3]" />
                  </div>
                  <div className="pt-4 border-t border-[#E3E3DD] flex justify-between">
                    <div className="h-4 w-28 bg-[#F6F6F3]" />
                    <div className="h-3.5 w-20 bg-[#F6F6F3]" />
                  </div>
                </div>
              ))}
            </div>
          ) : fetchError ? (
            <div className="max-w-[560px] mx-auto bg-white border border-[#E3E3DD] px-6 py-10 sm:p-10 text-center space-y-4">
              <p className="font-serif-en text-xl sm:text-2xl font-bold text-[#141414] m-0">
                Could not load reviews right now
              </p>
              <p className="text-sm text-[#5F5F5A] leading-relaxed max-w-[44ch] mx-auto m-0">
                Please try again in a moment, or share your experience using the button above.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={loadReviews}
                  className="btn-outline !min-h-[44px] !px-5"
                >
                  <RefreshCw className="w-4 h-4 text-[#A97A1D]" aria-hidden="true" />
                  Retry
                </button>
              </div>
            </div>
          ) : showEmptyState ? (
            /* Clean Empty State — NO 0.0 badge, NO fake reviews */
            <div className="max-w-[560px] mx-auto bg-white border border-[#E3E3DD] px-6 py-10 sm:p-10 text-center space-y-4">
              <p className="font-serif-en text-xl sm:text-2xl font-bold text-[#141414] m-0">
                Be the first to share your experience
              </p>
              <p className="text-sm text-[#5F5F5A] leading-relaxed max-w-[44ch] mx-auto m-0">
                Have we photographed your wedding or outdoor session? Share a few words about your
                experience with our team.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(true)}
                  className="btn-solid !min-h-[46px] !px-6"
                >
                  <PenLine className="w-4 h-4 text-[#E9B949]" aria-hidden="true" />
                  Write a Review
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
                {visibleReviews.map((review) => {
                  const nameIsBn = hasBengali(review.name);
                  const textIsBn = hasBengali(review.review_text);
                  const dateLabel = formatReviewDate(review.approved_at || review.created_at);

                  return (
                    <article
                      key={review.id}
                      className="bg-white border border-[#E3E3DD] p-6 flex flex-col h-full min-w-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <StaticStars rating={review.rating} />
                        {review.event_type && (
                          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A97A1D] break-words">
                            {review.event_type}
                          </span>
                        )}
                      </div>

                      <p
                        className={`${
                          textIsBn ? 'font-bn leading-[1.82]' : 'leading-[1.78]'
                        } text-[0.95rem] text-[#2d2c28] whitespace-pre-line break-words m-0 flex-1`}
                      >
                        {review.review_text}
                      </p>

                      <footer className="mt-5 pt-4 border-t border-[#E3E3DD] flex items-baseline justify-between gap-3">
                        <span
                          className={`${
                            nameIsBn
                              ? 'font-bn font-semibold text-base'
                              : 'font-serif-en font-bold text-base'
                          } text-[#141414] break-words min-w-0`}
                        >
                          {review.name}
                        </span>
                        {dateLabel && (
                          <time
                            dateTime={review.approved_at || review.created_at}
                            className="text-xs text-[#5F5F5A] tabular-nums shrink-0"
                          >
                            {dateLabel}
                          </time>
                        )}
                      </footer>
                    </article>
                  );
                })}
              </div>

              {hasMore && (
                <div className="mt-10 text-center">
                  <button
                    type="button"
                    onClick={() => setShowAll((prev) => !prev)}
                    className="btn-outline !min-h-[44px]"
                  >
                    {showAll
                      ? 'Show Fewer Reviews'
                      : `Show More Reviews (${reviews.length - INITIAL_VISIBLE_COUNT} more)`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <WriteReviewModal open={modalOpen} onClose={handleCloseModal} />
    </section>
  );
}
