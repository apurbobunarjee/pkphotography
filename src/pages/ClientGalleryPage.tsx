import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Heart,
  Lock,
  MessageSquare,
  Phone,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ResilientImage } from '../components/ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND } from '../data/brand';
import type {
  ClientGalleryMeta,
  ClientGallerySession,
  ClientProofingPhoto,
} from '../types/cms';

type ClientFilter = 'all' | 'favorites' | 'selected' | 'commented';

function extractFilenameFromHeader(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const match = header.match(/filename="?([^";]+)"?/i);
  return match?.[1] || fallback;
}

export function ClientGalleryPage() {
  const { slug } = useParams<{ slug: string }>();
  const { settings } = useSiteSettings();
  const customLogoUrl = settings.logo_url?.trim() || '';
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => {
    setLogoFailed(false);
  }, [customLogoUrl]);
  const hasWorkingLogo = Boolean(customLogoUrl) && !logoFailed;
  const brandName = settings.brand_name?.trim() || BRAND.nameEn;
  const brandNameBn = settings.brand_name_bn?.trim() || BRAND.nameBn;
  const isBanglaBrand = /[\u0980-\u09FF]/.test(brandName);

  // Public metadata before unlock
  const [meta, setMeta] = useState<ClientGalleryMeta | null>(null);
  const [metaLoading, setMetaLoading] = useState(true);
  const [notFoundError, setNotFoundError] = useState('');

  // In-memory gallery-scoped JWT (never stored in localStorage/sessionStorage)
  const [galleryToken, setGalleryToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  // Unlocked proofing workspace state
  const [session, setSession] = useState<ClientGallerySession | null>(null);
  const [photos, setPhotos] = useState<ClientProofingPhoto[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [filter, setFilter] = useState<ClientFilter>('all');
  const [toast, setToast] = useState('');

  // Action busy states
  const [busyPhotoId, setBusyPhotoId] = useState<number | null>(null);
  const [submittingFinal, setSubmittingFinal] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [downloadingPhotoId, setDownloadingPhotoId] = useState<number | null>(null);

  // Lightbox + Comments
  const [lightboxPhotoId, setLightboxPhotoId] = useState<number | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  // Expired mid-session fallback
  const [expiredBanner, setExpiredBanner] = useState<{ en: string; bn: string } | null>(null);

  const loadMeta = useCallback(async () => {
    if (!slug) return;
    setMetaLoading(true);
    setNotFoundError('');
    try {
      const res = await fetch(`/api/client-gallery/${encodeURIComponent(slug)}/meta`);
      const data = await res.json();
      if (!res.ok) {
        setNotFoundError(data?.error || 'This private gallery link could not be found.');
        return;
      }
      setMeta(data.gallery);
      if (data.gallery?.isExpired || data.gallery?.isArchived) {
        setExpiredBanner({
          en: data.gallery.expiredMessageEn || 'This private gallery link has expired.',
          bn:
            data.gallery.expiredMessageBn ||
            'এই প্রাইভেট গ্যালারি লিঙ্কটির মেয়াদ শেষ হয়ে গেছে।',
        });
      }
    } catch {
      setNotFoundError('Unable to reach PK Photography gallery server.');
    } finally {
      setMetaLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  const loadUnlockedPhotos = useCallback(
    async (token: string) => {
      if (!slug) return;
      setWorkspaceLoading(true);
      try {
        const res = await fetch(`/api/client-gallery/${encodeURIComponent(slug)}/photos`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.status === 410) {
          setGalleryToken(null);
          setExpiredBanner({
            en: data.messageEn || data.error,
            bn: data.messageBn || 'এই প্রাইভেট গ্যালারি লিঙ্কটির মেয়াদ শেষ হয়ে গেছে।',
          });
          return;
        }
        if (res.status === 401) {
          setGalleryToken(null);
          setUnlockError('Your viewing session expired. Please enter the password again.');
          return;
        }
        if (!res.ok) {
          setToast(data?.error || 'Could not load gallery photos.');
          return;
        }
        setSession(data.gallery);
        setPhotos(data.photos || []);
      } catch {
        setToast('Network error while loading your photos.');
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [slug]
  );

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug) return;
    setUnlockError('');
    if (!password.trim()) {
      setUnlockError('Please enter the gallery password provided by PK Photography.');
      return;
    }

    setUnlocking(true);
    try {
      const res = await fetch(`/api/client-gallery/${encodeURIComponent(slug)}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = await res.json();
      if (res.status === 410) {
        setExpiredBanner({
          en: data.messageEn || data.error,
          bn: data.messageBn || 'এই প্রাইভেট গ্যালারি লিঙ্কটির মেয়াদ শেষ হয়ে গেছে।',
        });
        return;
      }
      if (!res.ok) {
        setUnlockError(data?.error || 'Incorrect password.');
        return;
      }
      setPassword('');
      setGalleryToken(data.galleryToken);
      await loadUnlockedPhotos(data.galleryToken);
    } catch {
      setUnlockError('Unable to verify password right now. Please try again.');
    } finally {
      setUnlocking(false);
    }
  };

  const counts = useMemo(() => {
    const favorites = photos.filter((p) => p.isFavorite).length;
    const selected = photos.filter((p) => p.isSelected).length;
    const commented = photos.filter((p) => p.comments.length > 0).length;
    return { all: photos.length, favorites, selected, commented };
  }, [photos]);

  const filteredPhotos = useMemo(() => {
    if (filter === 'favorites') return photos.filter((p) => p.isFavorite);
    if (filter === 'selected') return photos.filter((p) => p.isSelected);
    if (filter === 'commented') return photos.filter((p) => p.comments.length > 0);
    return photos;
  }, [photos, filter]);

  const lightboxIndex = useMemo(() => {
    if (lightboxPhotoId === null) return -1;
    return filteredPhotos.findIndex((p) => p.id === lightboxPhotoId);
  }, [filteredPhotos, lightboxPhotoId]);

  const activePhoto = lightboxIndex >= 0 ? filteredPhotos[lightboxIndex] : null;

  const stepLightbox = useCallback(
    (delta: number) => {
      if (filteredPhotos.length === 0 || lightboxIndex < 0) return;
      const nextIdx = (lightboxIndex + delta + filteredPhotos.length) % filteredPhotos.length;
      setLightboxPhotoId(filteredPhotos[nextIdx].id);
    },
    [filteredPhotos, lightboxIndex]
  );

  // Keyboard navigation in Lightbox
  useEffect(() => {
    if (!activePhoto) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT');
      if (e.key === 'Escape') {
        setLightboxPhotoId(null);
      } else if (!isTyping && e.key === 'ArrowRight') {
        stepLightbox(1);
      } else if (!isTyping && e.key === 'ArrowLeft') {
        stepLightbox(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePhoto, stepLightbox]);

  const handleTogglePhotoState = async (
    photo: ClientProofingPhoto,
    field: 'isFavorite' | 'isSelected'
  ) => {
    if (!slug || !galleryToken || !session) return;
    if (session.selectionStatus === 'locked') {
      setToast('Selection has been locked by PK Photography for final album production.');
      return;
    }

    const nextValue = !photo[field];
    setBusyPhotoId(photo.id);
    setToast('');
    try {
      const res = await fetch(`/api/client-gallery/${encodeURIComponent(slug)}/select`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${galleryToken}`,
        },
        body: JSON.stringify({
          mediaItemId: photo.id,
          [field]: nextValue,
        }),
      });
      const data = await res.json();
      if (res.status === 410) {
        setGalleryToken(null);
        setExpiredBanner({
          en: data.messageEn || data.error,
          bn: data.messageBn || 'এই প্রাইভেট গ্যালারি লিঙ্কটির মেয়াদ শেষ হয়ে গেছে।',
        });
        return;
      }
      if (!res.ok) {
        setToast(data?.error || 'Could not save selection.');
        return;
      }
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === photo.id
            ? { ...p, isFavorite: Boolean(data.isFavorite), isSelected: Boolean(data.isSelected) }
            : p
        )
      );
    } catch {
      setToast('Network error while saving selection.');
    } finally {
      setBusyPhotoId(null);
    }
  };

  const handleSubmitFinalSelection = async () => {
    if (!slug || !galleryToken || !session) return;
    setSubmittingFinal(true);
    setToast('');
    try {
      const res = await fetch(
        `/api/client-gallery/${encodeURIComponent(slug)}/submit-selection`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${galleryToken}` },
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setToast(data?.error || 'Could not submit selection.');
        return;
      }
      setSession((prev) => (prev ? { ...prev, selectionStatus: 'submitted' } : prev));
      setToast('Your final photo selection has been sent to PK Photography!');
    } catch {
      setToast('Network error while submitting final selection.');
    } finally {
      setSubmittingFinal(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug || !galleryToken || !activePhoto) return;
    const text = commentInput.trim();
    if (text.length < 2) return;

    setPostingComment(true);
    setToast('');
    try {
      const res = await fetch(`/api/client-gallery/${encodeURIComponent(slug)}/comments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${galleryToken}`,
        },
        body: JSON.stringify({
          mediaItemId: activePhoto.id,
          commentText: text,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast(data?.error || 'Could not add comment.');
        return;
      }
      setPhotos((prev) =>
        prev.map((p) =>
          p.id === activePhoto.id ? { ...p, comments: [...p.comments, data.comment] } : p
        )
      );
      setCommentInput('');
    } catch {
      setToast('Network error while posting note.');
    } finally {
      setPostingComment(false);
    }
  };

  const triggerAuthenticatedDownload = async (url: string, fallbackName: string) => {
    if (!galleryToken) return;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${galleryToken}` },
    });
    if (!res.ok) {
      let errMsg = 'Download is not available for this gallery.';
      try {
        const d = await res.json();
        if (d?.error) errMsg = d.error;
      } catch {
        // non-JSON error
      }
      setToast(errMsg);
      return;
    }
    const blob = await res.blob();
    const filename = extractFilenameFromHeader(
      res.headers.get('Content-Disposition'),
      fallbackName
    );
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objUrl);
  };

  const handleDownloadSingle = async (photo: ClientProofingPhoto) => {
    if (!slug || !session?.canDownloadSingle) return;
    setDownloadingPhotoId(photo.id);
    setToast('');
    try {
      await triggerAuthenticatedDownload(
        `/api/client-gallery/${encodeURIComponent(slug)}/download/${photo.id}`,
        photo.originalFilename || `pk-photo-${photo.id}.jpg`
      );
    } finally {
      setDownloadingPhotoId(null);
    }
  };

  const handleDownloadZip = async () => {
    if (!slug || !session?.canDownloadFullZip) return;
    setDownloadingZip(true);
    setToast('');
    try {
      await triggerAuthenticatedDownload(
        `/api/client-gallery/${encodeURIComponent(slug)}/download-zip`,
        `PK-Photography-${slug}.zip`
      );
    } finally {
      setDownloadingZip(false);
    }
  };

  const disableRightClick = session?.downloadPermission === 'none';

  /* ---------------- 1. LOADING / NOT FOUND ---------------- */
  if (metaLoading) {
    return (
      <div className="min-h-screen bg-[#101010] text-white flex flex-col items-center justify-center p-6">
        {hasWorkingLogo ? (
          <img
            src={customLogoUrl}
            alt={brandName}
            onError={() => setLogoFailed(true)}
            className="max-h-10 w-auto max-w-[180px] object-contain mb-2"
          />
        ) : (
          <p className="text-xs uppercase tracking-[0.26em] text-[#E9B949]">{brandName}</p>
        )}
        <p className="text-sm text-white/70 mt-3">Opening your private gallery...</p>
      </div>
    );
  }

  if (notFoundError || !meta) {
    return (
      <div className="min-h-screen bg-[#101010] text-white flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md space-y-5 border border-white/15 bg-black/50 p-10">
          {hasWorkingLogo ? (
            <img
              src={customLogoUrl}
              alt={brandName}
              onError={() => setLogoFailed(true)}
              className="max-h-10 w-auto max-w-[180px] object-contain mx-auto"
            />
          ) : (
            <p className="text-[11px] uppercase tracking-[0.26em] text-[#E9B949]">
              {brandName} · Sreemangal
            </p>
          )}
          <h1 className="font-serif-en text-3xl text-white">Gallery Not Found</h1>
          <p className="text-sm text-white/70 leading-relaxed">
            {notFoundError || 'Please double-check the private gallery link shared by our studio.'}
          </p>
          <p className="font-bn text-sm text-white/70">
            সঠিক লিঙ্কের জন্য অনুগ্রহ করে পিকে ফটোগ্রাফির সাথে যোগাযোগ করুন: 01617-666229
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 border border-[#E9B949] text-[#E9B949] hover:bg-[#E9B949] hover:text-black px-5 py-2.5 text-xs uppercase tracking-[0.16em] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to {brandName}
          </Link>
        </div>
      </div>
    );
  }

  /* ---------------- 2. EXPIRED / ARCHIVED SCREEN ---------------- */
  if (expiredBanner) {
    return (
      <div className="min-h-screen bg-[#101010] text-white flex flex-col items-center justify-center p-6">
        <div className="max-w-lg w-full border border-[#E9B949]/35 bg-[#000000] p-10 text-center space-y-6">
          <div className="space-y-1.5">
            {hasWorkingLogo ? (
              <img
                src={customLogoUrl}
                alt={brandName}
                onError={() => setLogoFailed(true)}
                className="max-h-10 w-auto max-w-[180px] object-contain mx-auto"
              />
            ) : (
              <p className="text-[11px] uppercase tracking-[0.28em] text-[#E9B949]">
                {brandName}
              </p>
            )}
            <p className="font-bn text-xs text-white/60">{brandNameBn} · শ্রীমঙ্গল</p>
          </div>

          <Clock className="w-9 h-9 text-[#E9B949] mx-auto" strokeWidth={1.4} />

          <div className="space-y-2">
            <h1 className="font-serif-en text-3xl text-white">{meta.clientName}</h1>
            <p className="text-xs uppercase tracking-[0.18em] text-white/55">{meta.albumTitle}</p>
          </div>

          <div className="border-t border-b border-white/10 py-5 space-y-3">
            <p className="font-bn text-base text-white/95 leading-relaxed">{expiredBanner.bn}</p>
            <p className="text-sm text-white/65 leading-relaxed">{expiredBanner.en}</p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <a
              href="tel:+8801617666229"
              className="inline-flex items-center gap-2 bg-[#E9B949] text-black px-5 py-2.5 text-xs uppercase tracking-[0.16em] font-semibold"
            >
              <Phone className="w-3.5 h-3.5" />
              01617-666229
            </a>
            <Link
              to="/"
              className="inline-flex items-center gap-2 border border-white/25 text-white/80 hover:text-white hover:border-white px-5 py-2.5 text-xs uppercase tracking-[0.16em]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Visit Homepage
            </Link>
          </div>
        </div>
      </div>
    );
  }

  /* ---------------- 3. PASSWORD GATE SCREEN ---------------- */
  if (!galleryToken || !session) {
    return (
      <div className="min-h-screen bg-[#101010] text-white flex flex-col justify-between">
        <header className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4 antialiased">
          <Link to="/" className="flex items-center gap-3 min-w-0">
            {hasWorkingLogo ? (
              <img
                src={customLogoUrl}
                alt={brandName}
                onError={() => setLogoFailed(true)}
                className="max-h-9 w-auto max-w-[160px] object-contain shrink-0"
              />
            ) : (
              <span
                className={`${
                  isBanglaBrand ? 'font-bn font-semibold' : 'font-serif-en tracking-[0.14em] uppercase'
                } text-lg text-white truncate`}
              >
                {brandName}
              </span>
            )}
            {!hasWorkingLogo && (
              <>
                <span className="hidden sm:inline text-white/30">·</span>
                <span className="hidden sm:inline font-bn text-xs text-[#E9B949]">{brandNameBn}</span>
              </>
            )}
          </Link>
          <span className="text-[11px] uppercase tracking-[0.2em] text-white/50 shrink-0">
            Private Client Proofing
          </span>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-[#000000] border border-[#E9B949]/35 p-8 sm:p-10 space-y-7">
            <div className="text-center space-y-2">
              <Lock className="w-7 h-7 text-[#E9B949] mx-auto" strokeWidth={1.5} />
              <p className="text-[11px] uppercase tracking-[0.24em] text-[#E9B949] pt-1">
                Private Couple Gallery
              </p>
              <h1 className="font-serif-en text-3xl sm:text-4xl text-white leading-tight">
                {meta.clientName}
              </h1>
              <p className="text-sm text-white/70">{meta.albumTitle}</p>
              {meta.albumTitleBn && (
                <p className="font-bn text-sm text-white/60">{meta.albumTitleBn}</p>
              )}
              {(meta.location || meta.eventDate) && (
                <p className="text-xs text-white/45 pt-1">
                  {[meta.location, meta.eventDate].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>

            <form onSubmit={handleUnlock} className="space-y-4">
              <div>
                <label
                  htmlFor="gallery-password"
                  className="block text-[11px] uppercase tracking-[0.18em] text-white/65 mb-2"
                >
                  Enter Gallery Password
                </label>
                <input
                  id="gallery-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#101010] border border-white/20 focus:border-[#E9B949] px-4 py-3 text-sm text-white placeholder:text-white/30 focus:outline-none"
                  required
                />
              </div>

              {unlockError && (
                <p className="text-xs text-red-400 leading-relaxed">{unlockError}</p>
              )}

              <button
                type="submit"
                disabled={unlocking || workspaceLoading}
                className="w-full bg-[#E9B949] hover:bg-[#d8a634] text-black font-semibold py-3 text-xs uppercase tracking-[0.2em] transition-colors disabled:opacity-60 cursor-pointer"
              >
                {unlocking || workspaceLoading ? 'Unlocking Gallery...' : 'Unlock Private Gallery'}
              </button>
            </form>

            <p className="font-bn text-xs text-center text-white/50 leading-relaxed">
              পাসওয়ার্ড ভুলে গেলে বা সাহায্যের জন্য পিকে ফটোগ্রাফিতে কল করুন: 01617-666229
            </p>
          </div>
        </main>

        <footer className="px-6 py-4 border-t border-white/10 text-center text-[11px] text-white/40">
          {brandName} · Sreemangal, Bangladesh
        </footer>
      </div>
    );
  }

  /* ---------------- 4. UNLOCKED PROOFING WORKSPACE ---------------- */
  return (
    <div className="min-h-screen bg-[#FFFFFF] text-[#141414]">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-[#000000] text-white border-b border-white/10 antialiased">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {hasWorkingLogo && (
              <Link to="/" className="shrink-0 hidden sm:flex items-center pr-3 border-r border-white/15">
                <img
                  src={customLogoUrl}
                  alt={brandName}
                  onError={() => setLogoFailed(true)}
                  className="max-h-9 w-auto max-w-[140px] object-contain"
                />
              </Link>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 text-[11px] uppercase tracking-[0.22em] text-[#E9B949]">
                <span>{brandName} Proofing</span>
                {session.daysRemaining !== null && (
                  <>
                    <span className="text-white/30">·</span>
                    <span className="text-white/65 tabular-nums">
                      {session.daysRemaining}d remaining
                    </span>
                  </>
                )}
              </div>
              <h1 className="font-serif-en text-xl sm:text-2xl text-white truncate mt-0.5">
                {session.clientName} — {session.albumTitle}
              </h1>
              {session.albumTitleBn && (
                <p className="font-bn text-xs text-white/65 truncate">{session.albumTitleBn}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Selection Counter */}
            <div className="px-3.5 py-2 border border-white/20 text-xs tabular-nums">
              <span className="text-white/65">Selected: </span>
              <span className="font-semibold text-[#E9B949]">
                {counts.selected}
                {session.selectionLimit ? ` / ${session.selectionLimit}` : ''}
              </span>
            </div>

            {/* Submit Final Selection */}
            {session.selectionStatus === 'locked' ? (
              <div className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-white/20 text-xs text-white/75 uppercase tracking-[0.14em]">
                <Lock className="w-3.5 h-3.5 text-[#E9B949]" />
                Selection Locked
              </div>
            ) : (
              <button
                type="button"
                disabled={submittingFinal}
                onClick={handleSubmitFinalSelection}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase tracking-[0.16em] font-semibold transition-colors cursor-pointer ${
                  session.selectionStatus === 'submitted'
                    ? 'bg-emerald-700 hover:bg-emerald-600 text-white'
                    : 'bg-[#E9B949] hover:bg-[#d8a634] text-black'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {submittingFinal
                  ? 'Submitting...'
                  : session.selectionStatus === 'submitted'
                  ? 'Selection Submitted (Update)'
                  : 'Submit Final Selection'}
              </button>
            )}

            {/* Conditional Full-Res ZIP Download (ONLY when full_res_zip && paymentCleared) */}
            {session.canDownloadFullZip && (
              <button
                type="button"
                disabled={downloadingZip}
                onClick={handleDownloadZip}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase tracking-[0.16em] border border-[#E9B949] text-[#E9B949] hover:bg-[#E9B949] hover:text-black transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {downloadingZip ? 'Preparing ZIP...' : 'Download Full-Res ZIP'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Sub-bar: Filters & Download Policy Note */}
      <div className="bg-[#F6F6F3] border-b border-[#E3E3DD]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', `All (${counts.all})`],
                ['favorites', `Favorites (${counts.favorites})`],
                ['selected', `Selected (${counts.selected})`],
                ['commented', `Commented (${counts.commented})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3.5 py-1.5 text-xs uppercase tracking-[0.14em] border transition-colors tabular-nums cursor-pointer ${
                  filter === key
                    ? 'bg-[#000000] text-white border-[#000000]'
                    : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#141414] hover:text-[#141414]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="text-xs text-[#5F5F5A] flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#A97A1D] shrink-0" />
            {session.canDownloadFullZip ? (
              <span>Full-resolution downloads unlocked.</span>
            ) : session.downloadPermission === 'low_res_watermarked' ? (
              <span>Watermarked preview downloads enabled.</span>
            ) : session.downloadPermission === 'full_res_zip' && !session.paymentCleared ? (
              <span>Full-resolution ZIP unlocks automatically once payment is cleared.</span>
            ) : (
              <span>Proofing mode — click any photo to inspect or leave editing notes.</span>
            )}
          </div>
        </div>
      </div>

      {/* Inline Toast Notification */}
      {toast && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="bg-[#101010] text-white px-4 py-3 text-sm flex items-center justify-between gap-4">
            <span>{toast}</span>
            <button
              type="button"
              onClick={() => setToast('')}
              className="text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Photo Grid */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {filteredPhotos.length === 0 ? (
          <div className="border border-[#E3E3DD] bg-[#F6F6F3] p-14 text-center space-y-2">
            <p className="font-serif-en text-xl text-[#141414]">No Photos in This View</p>
            <p className="text-sm text-[#5F5F5A]">
              Switch back to All photos to heart favorites, choose prints, or leave retouching instructions.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredPhotos.map((photo) => {
              const isBusy = busyPhotoId === photo.id;
              return (
                <div
                  key={photo.id}
                  className={`group bg-white border transition-colors ${
                    photo.isSelected ? 'border-[#A97A1D]' : 'border-[#E3E3DD]'
                  }`}
                >
                  {/* Image Canvas */}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setLightboxPhotoId(photo.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setLightboxPhotoId(photo.id);
                      }
                    }}
                    onContextMenu={disableRightClick ? (e) => e.preventDefault() : undefined}
                    className={`aspect-[4/3] bg-[#101010] overflow-hidden relative cursor-pointer ${
                      disableRightClick ? 'select-none' : ''
                    }`}
                  >
                    <ResilientImage
                      src={photo.thumbUrl}
                      alt={photo.altText || photo.originalFilename}
                      loading="lazy"
                      className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ${
                        disableRightClick ? 'pointer-events-none select-none' : ''
                      }`}
                    />
                    {photo.isSelected && (
                      <div className="absolute top-2.5 left-2.5 bg-[#000000]/85 text-[#E9B949] px-2.5 py-1 text-[10px] uppercase tracking-[0.16em] font-semibold flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        Selected
                      </div>
                    )}
                    {photo.comments.length > 0 && (
                      <div className="absolute top-2.5 right-2.5 bg-[#000000]/80 text-white px-2 py-1 text-[11px] tabular-nums flex items-center gap-1">
                        <MessageSquare className="w-3 h-3 text-[#E9B949]" />
                        {photo.comments.length}
                      </div>
                    )}
                  </div>

                  {/* Action Footer */}
                  <div className="px-3.5 py-3 flex items-center justify-between gap-2">
                    <span
                      className="text-[11px] font-mono text-[#5F5F5A] truncate"
                      title={photo.originalFilename}
                    >
                      {photo.originalFilename}
                    </span>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleTogglePhotoState(photo, 'isFavorite')}
                        className={`p-1.5 border transition-colors cursor-pointer ${
                          photo.isFavorite
                            ? 'border-[#A97A1D] bg-[#E9B949]/15 text-[#A97A1D]'
                            : 'border-[#E3E3DD] text-[#5F5F5A] hover:border-[#141414] hover:text-[#141414]'
                        }`}
                        title={photo.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}
                        aria-label="Toggle favorite"
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${
                            photo.isFavorite ? 'fill-[#E9B949] text-[#A97A1D]' : ''
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleTogglePhotoState(photo, 'isSelected')}
                        className={`px-2 py-1.5 border text-[11px] uppercase tracking-[0.1em] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer ${
                          photo.isSelected
                            ? 'bg-[#000000] text-[#E9B949] border-[#000000]'
                            : 'border-[#E3E3DD] text-[#141414] hover:border-[#141414]'
                        }`}
                        title={photo.isSelected ? 'Unselect for album' : 'Select for album'}
                      >
                        <Check className="w-3 h-3" />
                        {photo.isSelected ? 'Picked' : 'Select'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setLightboxPhotoId(photo.id)}
                        className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#141414] hover:text-[#141414] cursor-pointer"
                        title="Add editing note"
                        aria-label="Open editing comments"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>

                      {session.canDownloadSingle && (
                        <button
                          type="button"
                          disabled={downloadingPhotoId === photo.id}
                          onClick={() => handleDownloadSingle(photo)}
                          className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                          title="Download photo"
                          aria-label="Download photo"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Fullscreen Proofing Lightbox + Right-Side Comment Panel */}
      {activePhoto && (
        <div
          className="fixed inset-0 z-50 bg-[#000000]/95 text-white flex flex-col lg:flex-row"
          role="dialog"
          aria-modal="true"
        >
          {/* Left: Photo Stage */}
          <div className="flex-1 flex flex-col min-h-0">
            {/* Lightbox Header */}
            <div className="px-4 sm:px-6 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-mono text-xs text-white/80 truncate">
                  {activePhoto.originalFilename}
                </p>
                <p className="text-[11px] text-white/45 tabular-nums">
                  Photo {lightboxIndex + 1} of {filteredPhotos.length}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyPhotoId === activePhoto.id}
                  onClick={() => handleTogglePhotoState(activePhoto, 'isFavorite')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border transition-colors cursor-pointer ${
                    activePhoto.isFavorite
                      ? 'border-[#E9B949] bg-[#E9B949]/15 text-[#E9B949]'
                      : 'border-white/20 text-white/80 hover:border-white'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${activePhoto.isFavorite ? 'fill-[#E9B949]' : ''}`}
                  />
                  Favorite
                </button>

                <button
                  type="button"
                  disabled={busyPhotoId === activePhoto.id}
                  onClick={() => handleTogglePhotoState(activePhoto, 'isSelected')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs uppercase tracking-[0.12em] font-semibold transition-colors cursor-pointer ${
                    activePhoto.isSelected
                      ? 'bg-[#E9B949] text-black'
                      : 'border border-white/25 text-white hover:border-[#E9B949]'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  {activePhoto.isSelected ? 'Selected' : 'Select'}
                </button>

                {session.canDownloadSingle && (
                  <button
                    type="button"
                    disabled={downloadingPhotoId === activePhoto.id}
                    onClick={() => handleDownloadSingle(activePhoto)}
                    className="p-2 border border-white/20 text-white/85 hover:border-[#E9B949] hover:text-[#E9B949] cursor-pointer"
                    title="Download this photo"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setLightboxPhotoId(null)}
                  className="p-2 border border-white/20 text-white/80 hover:text-white hover:border-white cursor-pointer"
                  aria-label="Close lightbox"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Image Display with Arrows */}
            <div
              onContextMenu={disableRightClick ? (e) => e.preventDefault() : undefined}
              className={`flex-1 relative flex items-center justify-center p-4 sm:p-8 min-h-0 ${
                disableRightClick ? 'select-none' : ''
              }`}
            >
              {filteredPhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() => stepLightbox(-1)}
                  className="absolute left-3 sm:left-5 z-10 p-2.5 bg-black/70 border border-white/20 hover:border-[#E9B949] text-white cursor-pointer"
                  aria-label="Previous photo"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <ResilientImage
                src={activePhoto.viewUrl}
                alt={activePhoto.altText || activePhoto.originalFilename}
                loading="eager"
                className={`max-h-full max-w-full object-contain ${
                  disableRightClick ? 'pointer-events-none select-none' : ''
                }`}
              />

              {filteredPhotos.length > 1 && (
                <button
                  type="button"
                  onClick={() => stepLightbox(1)}
                  className="absolute right-3 sm:right-5 z-10 p-2.5 bg-black/70 border border-white/20 hover:border-[#E9B949] text-white cursor-pointer"
                  aria-label="Next photo"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: Editing Comments Panel */}
          <aside className="w-full lg:w-96 bg-[#101010] border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col max-h-[42vh] lg:max-h-none">
            <div className="px-5 py-4 border-b border-white/10">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#E9B949]">
                Retouching & Editing Notes
              </p>
              <p className="font-bn text-xs text-white/60 mt-0.5">
                এই ছবি সম্পর্কে যেকোনো এডিটিং নির্দেশনা এখানে লিখুন
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {activePhoto.comments.length === 0 ? (
                <p className="text-xs text-white/45 leading-relaxed">
                  No notes yet for this frame. Leave an instruction below if you would like retouching, skin tone adjustments, or background cleanup.
                </p>
              ) : (
                activePhoto.comments.map((c) => (
                  <div
                    key={c.id}
                    className={`p-3.5 text-xs space-y-1.5 border ${
                      c.authorType === 'admin'
                        ? 'bg-[#E9B949]/10 border-[#E9B949]/40 text-white'
                        : 'bg-black/50 border-white/10 text-white/90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#E9B949]">
                        {c.authorName}
                        {c.authorType === 'admin' ? ' · Studio' : ''}
                      </span>
                      {c.isResolved && c.authorType === 'client' && (
                        <span className="text-[10px] uppercase tracking-[0.12em] text-emerald-400">
                          Resolved
                        </span>
                      )}
                    </div>
                    <p className="font-bn leading-relaxed whitespace-pre-wrap">{c.commentText}</p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handlePostComment}
              className="p-4 border-t border-white/10 bg-black/40 space-y-2.5"
            >
              <textarea
                rows={2}
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="যেমন: এই ছবির ব্যাকগ্রাউন্ড একটু হালকা করবেন"
                className="w-full bg-[#101010] border border-white/20 focus:border-[#E9B949] px-3 py-2 text-xs text-white font-bn placeholder:text-white/40 focus:outline-none resize-none"
              />
              <button
                type="submit"
                disabled={postingComment || commentInput.trim().length < 2}
                className="w-full inline-flex items-center justify-center gap-2 bg-[#E9B949] hover:bg-[#d8a634] text-black font-semibold py-2.5 text-xs uppercase tracking-[0.16em] disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {postingComment ? 'Saving Note...' : 'Send Editing Note'}
              </button>
            </form>
          </aside>
        </div>
      )}
    </div>
  );
}
