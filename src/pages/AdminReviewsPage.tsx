import {
  AlertTriangle,
  Award,
  Check,
  Lock,
  Search,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import type { AdminReviewCounts, AdminReviewRecord, ReviewStatus } from '../types/cms';
import { formatCount } from '../utils/formatCount';

type StatusTab = 'pending' | 'approved' | 'rejected' | 'all';

const STATUS_TABS: Array<{ key: StatusTab; label: string }> = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All' },
];

const EMPTY_COUNTS: AdminReviewCounts = {
  pending: 0,
  approved: 0,
  rejected: 0,
  all: 0,
};

function hasBengali(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

function formatReviewDate(raw: string | null | undefined): string {
  if (!raw) return '—';
  const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function notifySidebarPendingCount(pending: number): void {
  window.dispatchEvent(new CustomEvent('pk-reviews-updated', { detail: { pending } }));
}

function ReviewStars({ rating }: { rating: number }) {
  const safe = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <div
      className="inline-flex items-center gap-0.5 shrink-0"
      aria-label={`${safe} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          className={`w-4 h-4 ${
            star <= safe ? 'fill-[#E9B949] text-[#A97A1D]' : 'text-[#D6D6CE]'
          }`}
          aria-hidden="true"
        />
      ))}
      <span className="ml-1.5 text-xs font-semibold text-[#141414] tabular-nums">
        {safe}/5
      </span>
    </div>
  );
}

export function AdminReviewsPage() {
  const { authFetch, user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  const [activeTab, setActiveTab] = useState<StatusTab>('pending');
  const [reviews, setReviews] = useState<AdminReviewRecord[]>([]);
  const [counts, setCounts] = useState<AdminReviewCounts>(EMPTY_COUNTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [busyId, setBusyId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminReviewRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadReviews = useCallback(
    async (tab: StatusTab) => {
      setLoading(true);
      setError('');
      try {
        const res = await authFetch(`/api/admin/reviews?status=${encodeURIComponent(tab)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Failed to load reviews.');
        const nextReviews: AdminReviewRecord[] = Array.isArray(data.reviews) ? data.reviews : [];
        const nextCounts: AdminReviewCounts = data.counts || EMPTY_COUNTS;
        setReviews(nextReviews);
        setCounts(nextCounts);
        notifySidebarPendingCount(nextCounts.pending);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load reviews.');
      } finally {
        setLoading(false);
      }
    },
    [authFetch]
  );

  useEffect(() => {
    void loadReviews(activeTab);
  }, [activeTab, loadReviews]);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        setPendingDelete(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDelete, deleting]);

  const filteredReviews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reviews;
    return reviews.filter((r) => {
      return (
        r.name.toLowerCase().includes(q) ||
        r.review_text.toLowerCase().includes(q) ||
        (r.event_type && r.event_type.toLowerCase().includes(q)) ||
        (r.contact && r.contact.toLowerCase().includes(q))
      );
    });
  }, [reviews, searchQuery]);

  const handleAction = async (
    review: AdminReviewRecord,
    action: 'approve' | 'reject' | 'toggle_featured'
  ) => {
    if (busyId !== null || deleting) return;
    setBusyId(review.id);
    setError('');
    setNotice('');
    try {
      const res = await authFetch(`/api/admin/reviews/${review.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Could not update review.');

      const updated: AdminReviewRecord | null = data.review || null;
      const nextCounts: AdminReviewCounts = data.counts || counts;
      setCounts(nextCounts);
      notifySidebarPendingCount(nextCounts.pending);

      if (updated) {
        setReviews((prev) => {
          if (activeTab !== 'all' && updated.status !== activeTab) {
            return prev.filter((item) => item.id !== review.id);
          }
          return prev.map((item) => (item.id === review.id ? updated : item));
        });
      }

      if (action === 'approve') {
        setNotice(`Approved review from ${review.name}.`);
      } else if (action === 'reject') {
        setNotice(`Rejected review from ${review.name}.`);
      } else {
        const nowFeatured = Boolean(updated?.is_featured);
        setNotice(
          nowFeatured
            ? `Marked review from ${review.name} as featured.`
            : `Removed featured status from ${review.name}'s review.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update review.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || deleting) return;
    const target = pendingDelete;
    setDeleting(true);
    setError('');
    setNotice('');
    try {
      const res = await authFetch(`/api/admin/reviews/${target.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not delete review.');
        setPendingDelete(null);
        return;
      }

      const nextCounts: AdminReviewCounts = data.counts || counts;
      setCounts(nextCounts);
      notifySidebarPendingCount(nextCounts.pending);
      setReviews((prev) => prev.filter((item) => item.id !== target.id));
      setPendingDelete(null);
      setNotice(`Permanently deleted review from ${target.name}.`);
    } catch {
      setError('Network error while deleting review. No changes were saved.');
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const getStatusBadgeClasses = (status: ReviewStatus) => {
    switch (status) {
      case 'approved':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'rejected':
        return 'bg-red-50 text-red-700 border-red-200';
      default:
        return 'bg-amber-50 text-amber-800 border-amber-200';
    }
  };

  const getEmptyMessage = () => {
    if (searchQuery.trim()) {
      return `No reviews match "${searchQuery.trim()}" in this view.`;
    }
    switch (activeTab) {
      case 'pending':
        return 'No pending reviews waiting for verification.';
      case 'approved':
        return 'No approved reviews yet.';
      case 'rejected':
        return 'No rejected reviews.';
      default:
        return 'No client reviews have been submitted yet.';
    }
  };

  return (
    <div className="space-y-6 min-w-0 max-w-full overflow-x-hidden">
      {/* Page Header */}
      <div className="border-b border-[#E3E3DD] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
            Client Feedback Moderation
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414] mt-1">Client Reviews</h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Verify submitted client reviews before they appear publicly, feature standout stories,
            or reject spam.
          </p>
        </div>
        {!loading && (
          <p className="text-xs uppercase tracking-[0.14em] text-[#5F5F5A] tabular-nums shrink-0">
            Showing <strong className="text-[#141414]">{filteredReviews.length}</strong> of{' '}
            <strong className="text-[#141414]">{formatCount(counts[activeTab], 'review')}</strong>
          </p>
        )}
      </div>

      {/* Tabs + Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Review status filters">
          {STATUS_TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.key)}
                className={`px-3.5 py-2 text-xs uppercase tracking-[0.12em] border transition-colors cursor-pointer tabular-nums ${
                  isActive
                    ? 'bg-[#101010] text-[#E9B949] border-[#101010] font-semibold'
                    : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#141414] hover:text-[#141414]'
                }`}
              >
                {tab.label} ({counts[tab.key]})
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72 shrink-0">
          <Search
            className="w-4 h-4 text-[#5F5F5A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name or review..."
            aria-label="Search reviews"
            className="w-full bg-white border border-[#E3E3DD] pl-9 pr-3 py-2 text-xs text-[#141414] focus:outline-none focus:border-[#141414]"
          />
        </div>
      </div>

      {notice && (
        <div className="bg-[#F6F6F3] border border-[#E3E3DD] px-4 py-3 flex items-center justify-between gap-3 text-sm text-[#141414]">
          <span className="min-w-0 break-words">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Dismiss notice"
            className="text-[#5F5F5A] hover:text-[#141414] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 text-sm break-words">
          {error}
        </div>
      )}

      {/* Review List */}
      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-center text-sm text-[#5F5F5A]">
          Loading reviews...
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="bg-white border border-[#E3E3DD] p-12 text-center space-y-2">
          <p className="text-sm text-[#5F5F5A] m-0">{getEmptyMessage()}</p>
          {searchQuery.trim() && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs uppercase tracking-[0.14em] text-[#A97A1D] hover:text-[#141414] underline cursor-pointer bg-transparent border-0 pt-1"
            >
              Clear Search
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredReviews.map((review) => {
            const isBusy = busyId === review.id || (deleting && pendingDelete?.id === review.id);
            const nameIsBn = hasBengali(review.name);
            const textIsBn = hasBengali(review.review_text);

            return (
              <article
                key={review.id}
                className="bg-white border border-[#E3E3DD] p-4 sm:p-6 space-y-4 min-w-0"
              >
                {/* Card Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2
                        className={`${
                          nameIsBn ? 'font-bn font-semibold' : 'font-serif-en'
                        } text-xl text-[#141414] m-0 break-words`}
                      >
                        {review.name}
                      </h2>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] font-semibold border ${getStatusBadgeClasses(
                          review.status
                        )}`}
                      >
                        {review.status}
                      </span>
                      {review.is_featured && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] font-semibold bg-[#101010] text-[#E9B949]">
                          <Award className="w-3 h-3" aria-hidden="true" />
                          Featured
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5F5F5A]">
                      <ReviewStars rating={review.rating} />
                      {review.event_type && (
                        <span className="text-[#A97A1D] font-medium break-words">
                          {review.event_type}
                        </span>
                      )}
                      <span className="tabular-nums">
                        Submitted {formatReviewDate(review.created_at)}
                      </span>
                      {review.approved_at && review.status === 'approved' && (
                        <span className="tabular-nums">
                          · Approved {formatReviewDate(review.approved_at)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Review Text */}
                <p
                  className={`${
                    textIsBn ? 'font-bn leading-relaxed' : 'leading-relaxed'
                  } text-sm text-[#141414] whitespace-pre-line break-words m-0 bg-[#F6F6F3] border border-[#E3E3DD] p-4`}
                >
                  {review.review_text}
                </p>

                {/* Private Contact (Admin Only) */}
                {review.contact && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A] bg-white border border-dashed border-[#D6D6CE] px-3 py-2">
                    <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.14em] font-semibold text-[#141414] shrink-0">
                      <Lock className="w-3 h-3 text-[#A97A1D]" aria-hidden="true" />
                      Private Contact (Admin Only):
                    </span>
                    <span className="text-[#141414] break-all tabular-nums">{review.contact}</span>
                  </div>
                )}

                {/* Moderation Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#E3E3DD]">
                  <div className="flex flex-wrap items-center gap-2">
                    {review.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAction(review, 'approve')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs uppercase tracking-[0.12em] font-semibold bg-[#101010] text-white hover:bg-[#A97A1D] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5 text-[#E9B949]" aria-hidden="true" />
                        Approve
                      </button>
                    )}

                    {review.status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAction(review, 'reject')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs uppercase tracking-[0.12em] border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#141414] hover:text-[#141414] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Reject
                      </button>
                    )}

                    {review.status !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAction(review, 'toggle_featured')}
                        aria-pressed={review.is_featured}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs uppercase tracking-[0.12em] border transition-colors cursor-pointer disabled:opacity-50 ${
                          review.is_featured
                            ? 'bg-[#E9B949]/20 border-[#A97A1D] text-[#141414] font-semibold'
                            : 'bg-white border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#141414]'
                        }`}
                      >
                        <Award className="w-3.5 h-3.5 text-[#A97A1D]" aria-hidden="true" />
                        {review.is_featured ? 'Unfeature' : 'Feature'}
                      </button>
                    )}
                  </div>

                  {isSuperAdmin && (
                    <button
                      type="button"
                      disabled={isBusy || deleting}
                      onClick={() => setPendingDelete(review)}
                      aria-label={`Delete review from ${review.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-2 border border-red-200 text-red-700 hover:bg-red-600 hover:text-white hover:border-red-600 text-[11px] uppercase tracking-[0.12em] transition-colors cursor-pointer disabled:opacity-50"
                      title="Delete review permanently"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Delete
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* PERMANENT REVIEW DELETE CONFIRMATION POPUP */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-review-modal-title"
          onClick={() => {
            if (!deleting) setPendingDelete(null);
          }}
        >
          <div
            className="bg-white border border-[#E3E3DD] w-full max-w-md shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#101010] text-white px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" aria-hidden="true" />
                <h3
                  id="delete-review-modal-title"
                  className="font-serif-en text-xl m-0 text-white"
                >
                  Delete this review permanently?
                </h3>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                aria-label="Close confirmation dialog"
                className="text-white/70 hover:text-white cursor-pointer disabled:opacity-40 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 space-y-2 text-sm">
                <p className="m-0">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] block">
                    Reviewer
                  </span>
                  <span className="font-semibold text-[#141414] break-words">
                    {pendingDelete.name}
                  </span>
                </p>
                <div className="pt-0.5">
                  <ReviewStars rating={pendingDelete.rating} />
                </div>
                <p className="text-xs text-[#5F5F5A] line-clamp-3 break-words m-0">
                  {pendingDelete.review_text}
                </p>
              </div>

              <p className="text-sm text-red-800 bg-red-50 border border-red-200 p-3.5 leading-relaxed m-0">
                This will <strong>permanently delete</strong> this review from the database. This
                action cannot be undone.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setPendingDelete(null)}
                  className="px-4 py-2 min-h-[44px] text-xs uppercase tracking-[0.14em] border border-[#E3E3DD] text-[#141414] hover:border-[#141414] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                  className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] text-xs uppercase tracking-[0.14em] font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
