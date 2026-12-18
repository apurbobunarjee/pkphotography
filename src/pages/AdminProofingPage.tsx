import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Heart,
  KeyRound,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ResilientImage } from '../components/ResilientImage';
import { useAuth } from '../context/AuthContext';
import type {
  AdminProofingGallery,
  AdminProofingPhoto,
  CmsAlbum,
  ProofingDownloadPermission,
  ProofingSelectionStatus,
} from '../types/cms';

const DOWNLOAD_MODE_LABELS: Record<ProofingDownloadPermission, string> = {
  none: 'View & Select Only',
  low_res_watermarked: 'Watermarked Preview',
  full_res_zip: 'Full-Res ZIP',
};

function generateRandomPassword(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz';
  const arr = new Uint32Array(length);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) arr[i] = Math.floor(Math.random() * chars.length);
  }
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

function slugifyClient(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function toDateInputValue(stored: string | null): string {
  if (!stored) return '';
  return stored.slice(0, 10);
}

interface GalleryFormState {
  albumId: string;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  accessSlug: string;
  password: string;
  downloadPermission: ProofingDownloadPermission;
  paymentCleared: boolean;
  selectionLimit: string;
  selectionStatus: ProofingSelectionStatus;
  expiryMode: '30' | '90' | 'custom' | 'never';
  customExpiryDate: string;
  isArchived: boolean;
}

const DEFAULT_FORM: GalleryFormState = {
  albumId: '',
  clientName: '',
  clientEmail: '',
  clientPhone: '',
  accessSlug: '',
  password: '',
  downloadPermission: 'none',
  paymentCleared: false,
  selectionLimit: '80',
  selectionStatus: 'open',
  expiryMode: '30',
  customExpiryDate: '',
  isArchived: false,
};

export function AdminProofingPage() {
  const { authFetch } = useAuth();
  const [galleries, setGalleries] = useState<AdminProofingGallery[]>([]);
  const [albums, setAlbums] = useState<CmsAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGallery, setEditingGallery] = useState<AdminProofingGallery | null>(null);
  const [form, setForm] = useState<GalleryFormState>(DEFAULT_FORM);
  const [slugTouched, setSlugTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  // Inline delete confirmation
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [togglingPaymentId, setTogglingPaymentId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [gRes, aRes] = await Promise.all([
        authFetch('/api/admin/proofing'),
        authFetch('/api/admin/albums'),
      ]);
      const gData = await gRes.json();
      const aData = await aRes.json();
      if (!gRes.ok) throw new Error(gData?.error || 'Failed to load private galleries.');
      setGalleries(gData.galleries || []);
      if (aRes.ok) setAlbums(aData.albums || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load client proofing data.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const copyToClipboard = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2200);
    } catch {
      setNotice('Copy failed — please copy manually from the address bar.');
    }
  };

  const openCreateModal = () => {
    setEditingGallery(null);
    setSlugTouched(false);
    setModalError('');
    setForm({
      ...DEFAULT_FORM,
      albumId: albums[0] ? String(albums[0].id) : '',
      password: generateRandomPassword(8),
    });
    setModalOpen(true);
  };

  const openEditModal = (g: AdminProofingGallery) => {
    setEditingGallery(g);
    setSlugTouched(true);
    setModalError('');
    setForm({
      albumId: String(g.albumId),
      clientName: g.clientName,
      clientEmail: g.clientEmail || '',
      clientPhone: g.clientPhone || '',
      accessSlug: g.accessSlug,
      password: '',
      downloadPermission: g.downloadPermission,
      paymentCleared: g.paymentCleared,
      selectionLimit: g.selectionLimit !== null ? String(g.selectionLimit) : '',
      selectionStatus: g.selectionStatus,
      expiryMode: g.expiresAt ? 'custom' : 'never',
      customExpiryDate: toDateInputValue(g.expiresAt),
      isArchived: g.isArchived,
    });
    setModalOpen(true);
  };

  const handleClientNameChange = (value: string) => {
    setForm((prev) => {
      const next = { ...prev, clientName: value };
      if (!editingGallery && !slugTouched) {
        const base = slugifyClient(value);
        next.accessSlug = base ? `${base}-${new Date().getFullYear()}` : '';
      }
      return next;
    });
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');

    if (!form.albumId) {
      setModalError('Please choose a portfolio album to link.');
      return;
    }
    if (form.clientName.trim().length < 2) {
      setModalError('Please enter the couple or client name.');
      return;
    }
    if (!editingGallery && form.password.trim().length < 4) {
      setModalError('Password must be at least 4 characters.');
      return;
    }
    if (form.expiryMode === 'custom' && !form.customExpiryDate) {
      setModalError('Please pick a custom expiry date or select another expiry option.');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        albumId: Number(form.albumId),
        clientName: form.clientName.trim(),
        clientEmail: form.clientEmail.trim(),
        clientPhone: form.clientPhone.trim(),
        downloadPermission: form.downloadPermission,
        paymentCleared: form.paymentCleared,
        selectionLimit: form.selectionLimit.trim() ? Number(form.selectionLimit) : null,
      };

      if (!editingGallery) {
        payload.accessSlug = form.accessSlug.trim();
        payload.password = form.password.trim();
      } else {
        payload.selectionStatus = form.selectionStatus;
        payload.isArchived = form.isArchived;
        if (form.password.trim()) {
          payload.password = form.password.trim();
        }
      }

      if (form.expiryMode === '30') {
        payload.expiryPresetDays = 30;
      } else if (form.expiryMode === '90') {
        payload.expiryPresetDays = 90;
      } else if (form.expiryMode === 'custom') {
        payload.expiresAt = `${form.customExpiryDate}T23:59:59Z`;
      } else {
        payload.expiresAt = null;
      }

      const endpoint = editingGallery
        ? `/api/admin/proofing/${editingGallery.id}`
        : '/api/admin/proofing';
      const res = await authFetch(endpoint, {
        method: editingGallery ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data?.error || 'Could not save private gallery.');
        return;
      }

      setModalOpen(false);
      setNotice(
        editingGallery
          ? `Updated proofing gallery for ${form.clientName.trim()}.`
          : `Created private gallery /client/${data.accessSlug}. Share the link and password with your client.`
      );
      await loadData();
    } catch {
      setModalError('Network error while saving private gallery.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePayment = async (g: AdminProofingGallery) => {
    setTogglingPaymentId(g.id);
    setNotice('');
    try {
      const res = await authFetch(`/api/admin/proofing/${g.id}`, {
        method: 'PUT',
        body: JSON.stringify({ paymentCleared: !g.paymentCleared }),
      });
      if (res.ok) {
        setGalleries((prev) =>
          prev.map((item) =>
            item.id === g.id ? { ...item, paymentCleared: !g.paymentCleared } : item
          )
        );
      }
    } finally {
      setTogglingPaymentId(null);
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    try {
      const res = await authFetch(`/api/admin/proofing/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setGalleries((prev) => prev.filter((g) => g.id !== id));
        setConfirmDeleteId(null);
        setNotice('Private gallery removed. Underlying portfolio album remains untouched.');
      }
    } finally {
      setDeletingId(null);
    }
  };

  const summary = useMemo(() => {
    const active = galleries.filter((g) => g.expiryStatus === 'Active' || g.expiryStatus === 'Expiring Soon').length;
    const submitted = galleries.filter((g) => g.selectionStatus === 'submitted').length;
    const unresolved = galleries.reduce((acc, g) => acc + (g.unresolvedComments || 0), 0);
    return { total: galleries.length, active, submitted, unresolved };
  }, [galleries]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E3E3DD] pb-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
            Private Client Delivery
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414] mt-1">
            Client Proofing Galleries
          </h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Password-protected couple galleries for photo selection, retouching notes, and payment-gated full-res delivery.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 bg-[#000000] hover:bg-[#141414] text-white px-5 py-3 text-xs uppercase tracking-[0.16em] font-medium transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4 text-[#E9B949]" />
          Create Private Gallery
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E3E3DD] p-5">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#5F5F5A]">Total Galleries</p>
          <p className="font-serif-en text-3xl text-[#141414] mt-2 tabular-nums">{summary.total}</p>
        </div>
        <div className="bg-white border border-[#E3E3DD] p-5">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#5F5F5A]">Active Links</p>
          <p className="font-serif-en text-3xl text-[#141414] mt-2 tabular-nums">{summary.active}</p>
        </div>
        <div className="bg-white border border-[#E3E3DD] p-5">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#5F5F5A]">Submitted Lists</p>
          <p className="font-serif-en text-3xl text-[#A97A1D] mt-2 tabular-nums">{summary.submitted}</p>
        </div>
        <div className="bg-white border border-[#E3E3DD] p-5">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#5F5F5A]">Open Edit Notes</p>
          <p className="font-serif-en text-3xl text-[#141414] mt-2 tabular-nums">{summary.unresolved}</p>
        </div>
      </div>

      {notice && (
        <div className="bg-[#F6F6F3] border border-[#E3E3DD] px-4 py-3 flex items-center justify-between gap-4 text-sm text-[#141414]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-[#5F5F5A] hover:text-[#141414] cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {/* Overview Table */}
      <div className="bg-white border border-[#E3E3DD] overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-[#5F5F5A]">
            Loading private galleries...
          </div>
        ) : galleries.length === 0 ? (
          <div className="p-14 text-center space-y-4">
            <Lock className="w-8 h-8 text-[#A97A1D] mx-auto" strokeWidth={1.5} />
            <div>
              <h2 className="font-serif-en text-xl text-[#141414]">No Private Galleries Yet</h2>
              <p className="text-sm text-[#5F5F5A] mt-1 max-w-md mx-auto">
                Link any album from your Portfolio CMS to create a password-protected couple proofing room.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 bg-[#000000] text-white px-5 py-2.5 text-xs uppercase tracking-[0.16em] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#E9B949]" />
              Create First Gallery
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E3E3DD] bg-[#F6F6F3] text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                  <th className="py-3.5 px-5 font-semibold">Client & Album</th>
                  <th className="py-3.5 px-4 font-semibold">Share Link</th>
                  <th className="py-3.5 px-4 font-semibold">Expiry & Status</th>
                  <th className="py-3.5 px-4 font-semibold">Delivery & Payment</th>
                  <th className="py-3.5 px-4 font-semibold">Selections</th>
                  <th className="py-3.5 px-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E3DD] text-sm">
                {galleries.map((g) => {
                  const fullShareUrl =
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/client/${g.accessSlug}`
                      : `/client/${g.accessSlug}`;
                  const isCopied = copiedKey === `link-${g.id}`;

                  return (
                    <tr key={g.id} className="hover:bg-[#F6F6F3]/60 transition-colors align-top">
                      <td className="py-4 px-5">
                        <p className="font-semibold text-[#141414]">{g.clientName}</p>
                        <p className="text-xs text-[#5F5F5A] mt-0.5">{g.albumTitle}</p>
                        {g.albumTitleBn && (
                          <p className="font-bn text-xs text-[#5F5F5A]">{g.albumTitleBn}</p>
                        )}
                        {(g.clientPhone || g.clientEmail) && (
                          <p className="text-[11px] text-[#5F5F5A] mt-1 tabular-nums">
                            {[g.clientPhone, g.clientEmail].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>

                      <td className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          <code className="text-xs text-[#141414] bg-[#F6F6F3] px-2 py-1 border border-[#E3E3DD]">
                            /client/{g.accessSlug}
                          </code>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(fullShareUrl, `link-${g.id}`)}
                            className="p-1.5 text-[#5F5F5A] hover:text-[#141414] border border-[#E3E3DD] hover:border-[#141414] transition-colors cursor-pointer"
                            title="Copy client gallery link"
                          >
                            {isCopied ? (
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <Link
                            to={`/client/${g.accessSlug}`}
                            className="p-1.5 text-[#5F5F5A] hover:text-[#A97A1D] border border-[#E3E3DD] hover:border-[#A97A1D] transition-colors"
                            title="Open client proofing view"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Link>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <p
                          className={`text-xs font-semibold uppercase tracking-[0.12em] ${
                            g.expiryStatus === 'Expired' || g.expiryStatus === 'Archived'
                              ? 'text-red-700'
                              : g.expiryStatus === 'Expiring Soon'
                              ? 'text-[#A97A1D]'
                              : 'text-emerald-800'
                          }`}
                        >
                          {g.expiryStatus}
                        </p>
                        <p className="text-xs text-[#5F5F5A] mt-0.5 tabular-nums">
                          {g.isArchived
                            ? 'Manually archived'
                            : g.expiresAt
                            ? g.isExpired
                              ? `Ended ${g.expiresAt.slice(0, 10)}`
                              : `${g.daysRemaining ?? 0}d left · ${g.expiresAt.slice(0, 10)}`
                            : 'No expiry set'}
                        </p>
                        <p className="text-[11px] uppercase tracking-[0.12em] text-[#5F5F5A] mt-1">
                          Selection: <span className="text-[#141414] font-medium">{g.selectionStatus}</span>
                        </p>
                      </td>

                      <td className="py-4 px-4">
                        <p className="text-xs font-medium text-[#141414]">
                          {DOWNLOAD_MODE_LABELS[g.downloadPermission]}
                        </p>
                        <button
                          type="button"
                          disabled={togglingPaymentId === g.id}
                          onClick={() => handleTogglePayment(g)}
                          className={`mt-2 inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 border transition-colors cursor-pointer ${
                            g.paymentCleared
                              ? 'border-emerald-700 text-emerald-800 bg-emerald-50/70'
                              : 'border-[#E3E3DD] text-[#5F5F5A] hover:border-[#141414] hover:text-[#141414]'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          {g.paymentCleared ? 'Payment Cleared' : 'Payment Pending'}
                        </button>
                      </td>

                      <td className="py-4 px-4 tabular-nums">
                        <p className="text-sm font-semibold text-[#141414]">
                          {g.selectedCount || 0}
                          {g.selectionLimit ? ` / ${g.selectionLimit}` : ''} selected
                        </p>
                        <p className="text-xs text-[#5F5F5A] mt-0.5">
                          {g.favoriteCount || 0} favorites · {g.totalPhotos || 0} photos
                        </p>
                        {(g.totalComments || 0) > 0 && (
                          <p className="text-xs text-[#A97A1D] mt-0.5 font-medium">
                            {g.totalComments} notes
                            {(g.unresolvedComments || 0) > 0
                              ? ` · ${g.unresolvedComments} open`
                              : ' · all resolved'}
                          </p>
                        )}
                      </td>

                      <td className="py-4 px-5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <Link
                            to={`/admin/proofing/${g.id}`}
                            className="inline-flex items-center gap-1.5 bg-[#000000] hover:bg-[#141414] text-white px-3 py-1.5 text-[11px] uppercase tracking-[0.14em]"
                          >
                            Review
                          </Link>
                          <button
                            type="button"
                            onClick={() => openEditModal(g)}
                            className="p-1.5 border border-[#E3E3DD] text-[#141414] hover:border-[#141414] cursor-pointer"
                            title="Edit gallery settings"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === g.id ? (
                            <div className="inline-flex items-center gap-1 border border-red-300 bg-red-50 px-2 py-1">
                              <button
                                type="button"
                                disabled={deletingId === g.id}
                                onClick={() => handleDelete(g.id)}
                                className="text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                              >
                                Confirm
                              </button>
                              <span className="text-red-300">|</span>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[11px] text-[#5F5F5A] hover:text-[#141414] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(g.id)}
                              className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-red-700 hover:border-red-300 cursor-pointer"
                              title="Delete private gallery"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E3E3DD] w-full max-w-2xl my-8">
            <div className="bg-[#101010] text-white px-6 py-5 flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.22em] text-[#E9B949]">
                  PK Photography Proofing
                </p>
                <h2 className="font-serif-en text-2xl mt-0.5">
                  {editingGallery ? 'Edit Private Gallery' : 'Create Private Gallery'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-white/70 hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
              {modalError && (
                <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-2.5 text-sm">
                  {modalError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mb-1.5">
                    Linked Portfolio Album *
                  </label>
                  <select
                    value={form.albumId}
                    onChange={(e) => setForm((p) => ({ ...p, albumId: e.target.value }))}
                    className="w-full border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] bg-white focus:outline-none focus:border-[#141414]"
                    required
                  >
                    <option value="">Select an album...</option>
                    {albums.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.mediaCount} items)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mb-1.5">
                    Client / Couple Name *
                  </label>
                  <input
                    type="text"
                    value={form.clientName}
                    onChange={(e) => handleClientNameChange(e.target.value)}
                    placeholder="e.g., Rafi & Tania"
                    className="w-full border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] focus:outline-none focus:border-[#141414]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mb-1.5">
                    Shareable URL Slug
                  </label>
                  <div className="flex items-center border border-[#E3E3DD] focus-within:border-[#141414]">
                    <span className="text-xs text-[#5F5F5A] pl-3 pr-1 select-none">/client/</span>
                    <input
                      type="text"
                      value={form.accessSlug}
                      disabled={Boolean(editingGallery)}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setForm((p) => ({ ...p, accessSlug: slugifyClient(e.target.value) }));
                      }}
                      placeholder="rafi-and-tania-2026"
                      className="w-full py-2.5 pr-3 text-sm text-[#141414] focus:outline-none disabled:bg-[#F6F6F3] disabled:text-[#5F5F5A]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mb-1.5">
                    Client Phone
                  </label>
                  <input
                    type="text"
                    value={form.clientPhone}
                    onChange={(e) => setForm((p) => ({ ...p, clientPhone: e.target.value }))}
                    placeholder="017XX-XXXXXX"
                    className="w-full border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] focus:outline-none focus:border-[#141414]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mb-1.5">
                    Client Email
                  </label>
                  <input
                    type="email"
                    value={form.clientEmail}
                    onChange={(e) => setForm((p) => ({ ...p, clientEmail: e.target.value }))}
                    placeholder="couple@example.com"
                    className="w-full border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] focus:outline-none focus:border-[#141414]"
                  />
                </div>
              </div>

              {/* Password with Random Generator */}
              <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 space-y-2">
                <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                  {editingGallery ? 'Reset Gallery Password (Leave blank to keep current)' : 'Gallery Password *'}
                </label>
                <div className="flex flex-wrap sm:flex-nowrap gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <KeyRound className="w-4 h-4 text-[#A97A1D] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={form.password}
                      onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                      placeholder={editingGallery ? 'Enter new password to rotate' : 'Minimum 4 characters'}
                      className="w-full bg-white border border-[#E3E3DD] pl-9 pr-3 py-2 text-sm font-mono text-[#141414] focus:outline-none focus:border-[#141414]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, password: generateRandomPassword(8) }))}
                    className="inline-flex items-center gap-1.5 bg-white border border-[#E3E3DD] hover:border-[#141414] px-3 py-2 text-xs font-medium text-[#141414] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Generate
                  </button>
                  {form.password && (
                    <button
                      type="button"
                      onClick={() => copyToClipboard(form.password, 'modal-pwd')}
                      className="inline-flex items-center gap-1.5 bg-[#000000] text-white px-3 py-2 text-xs font-medium cursor-pointer"
                    >
                      {copiedKey === 'modal-pwd' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#E9B949]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-[#E9B949]" />
                          Copy
                        </>
                      )}
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-[#5F5F5A]">
                  Stored securely with bcrypt hashing — copy the password now before sharing with the couple.
                </p>
              </div>

              {/* Download Permission, Selection Limit & Payment */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mb-1.5">
                    Download Permission
                  </label>
                  <select
                    value={form.downloadPermission}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        downloadPermission: e.target.value as ProofingDownloadPermission,
                      }))
                    }
                    className="w-full border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] bg-white focus:outline-none focus:border-[#141414]"
                  >
                    <option value="none">None — View & Select Only (Right-click disabled)</option>
                    <option value="low_res_watermarked">Low-Res Watermarked Previews</option>
                    <option value="full_res_zip">Full-Res Single + ZIP (Requires Payment Cleared)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mb-1.5">
                    Album Selection Limit (Optional)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={2000}
                    value={form.selectionLimit}
                    onChange={(e) => setForm((p) => ({ ...p, selectionLimit: e.target.value }))}
                    placeholder="e.g., 80 (blank = unlimited)"
                    className="w-full border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] tabular-nums focus:outline-none focus:border-[#141414]"
                  />
                </div>
              </div>

              {/* Expiry Presets */}
              <div className="space-y-2.5">
                <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                  Gallery Auto-Expiry
                </label>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['30', '30 Days'],
                      ['90', '90 Days'],
                      ['custom', 'Custom Date'],
                      ['never', 'No Expiry'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, expiryMode: val }))}
                      className={`px-3.5 py-2 text-xs uppercase tracking-[0.12em] border transition-colors cursor-pointer ${
                        form.expiryMode === val
                          ? 'bg-[#000000] text-white border-[#000000]'
                          : 'bg-white text-[#141414] border-[#E3E3DD] hover:border-[#141414]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {form.expiryMode === 'custom' && (
                  <input
                    type="date"
                    value={form.customExpiryDate}
                    onChange={(e) => setForm((p) => ({ ...p, customExpiryDate: e.target.value }))}
                    className="border border-[#E3E3DD] px-3.5 py-2 text-sm text-[#141414] focus:outline-none focus:border-[#141414]"
                  />
                )}
              </div>

              {/* Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E3E3DD]">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.paymentCleared}
                    onChange={(e) => setForm((p) => ({ ...p, paymentCleared: e.target.checked }))}
                    className="mt-1 accent-[#000000] w-4 h-4"
                  />
                  <span>
                    <span className="block text-sm font-medium text-[#141414]">Payment Cleared</span>
                    <span className="block text-xs text-[#5F5F5A]">
                      Unlocks Full-Res ZIP downloads when Full-Res mode is enabled.
                    </span>
                  </span>
                </label>

                {editingGallery && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mb-1">
                        Selection Status
                      </label>
                      <select
                        value={form.selectionStatus}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            selectionStatus: e.target.value as ProofingSelectionStatus,
                          }))
                        }
                        className="w-full border border-[#E3E3DD] px-3 py-1.5 text-sm bg-white"
                      >
                        <option value="open">Open — Client can edit selections</option>
                        <option value="submitted">Submitted — Client completed selection</option>
                        <option value="locked">Locked — Frozen for album printing</option>
                      </select>
                    </div>
                    <label className="flex items-center gap-2.5 cursor-pointer text-sm text-[#141414]">
                      <input
                        type="checkbox"
                        checked={form.isArchived}
                        onChange={(e) => setForm((p) => ({ ...p, isArchived: e.target.checked }))}
                        className="accent-[#000000] w-4 h-4"
                      />
                      Archive gallery (blocks client access immediately)
                    </label>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-5 py-2.5 text-xs uppercase tracking-[0.14em] border border-[#E3E3DD] text-[#141414] hover:border-[#141414] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2.5 text-xs uppercase tracking-[0.16em] bg-[#000000] hover:bg-[#141414] text-white disabled:opacity-60 cursor-pointer"
                >
                  {saving
                    ? 'Saving...'
                    : editingGallery
                    ? 'Save Changes'
                    : 'Create Gallery'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   ADMIN CLIENT REVIEW PAGE (/admin/proofing/:id)
   ============================================================================ */

type AdminFilterTab = 'selected' | 'favorites' | 'comments' | 'all';

export function AdminProofingReviewPage() {
  const { id } = useParams<{ id: string }>();
  const { authFetch } = useAuth();

  const [gallery, setGallery] = useState<AdminProofingGallery | null>(null);
  const [photos, setPhotos] = useState<AdminProofingPhoto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<AdminFilterTab>('selected');
  const [notice, setNotice] = useState('');

  // Reply box state keyed by commentId
  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [updatingMeta, setUpdatingMeta] = useState(false);

  const loadReview = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/proofing/${id}/selections`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to load client selections.');
      setGallery(data.gallery);
      setPhotos(data.photos || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load review workspace.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, id]);

  useEffect(() => {
    loadReview();
  }, [loadReview]);

  const counts = useMemo(() => {
    const selected = photos.filter((p) => p.isSelected).length;
    const favorites = photos.filter((p) => p.isFavorite).length;
    const commented = photos.filter((p) => p.comments.length > 0).length;
    return { selected, favorites, commented, all: photos.length };
  }, [photos]);

  const filteredPhotos = useMemo(() => {
    if (filter === 'selected') return photos.filter((p) => p.isSelected);
    if (filter === 'favorites') return photos.filter((p) => p.isFavorite);
    if (filter === 'comments') return photos.filter((p) => p.comments.length > 0);
    return photos;
  }, [photos, filter]);

  const handleUpdateGalleryField = async (patch: Record<string, unknown>) => {
    if (!gallery) return;
    setUpdatingMeta(true);
    try {
      const res = await authFetch(`/api/admin/proofing/${gallery.id}`, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        setGallery((prev) => (prev ? { ...prev, ...patch } : prev));
        setNotice('Gallery status updated.');
      }
    } finally {
      setUpdatingMeta(false);
    }
  };

  const handleResolveComment = async (
    mediaId: number,
    commentId: number,
    nextResolved: boolean,
    withReply = false
  ) => {
    if (!gallery) return;
    const replyText = withReply ? (replyDrafts[commentId] || '').trim() : '';
    if (withReply && !replyText) return;

    setResolvingId(commentId);
    try {
      const res = await authFetch(
        `/api/admin/proofing/${gallery.id}/comments/${commentId}/resolve`,
        {
          method: 'POST',
          body: JSON.stringify({
            isResolved: nextResolved,
            replyText: replyText || undefined,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to update comment.');

      setPhotos((prev) =>
        prev.map((photo) => {
          if (photo.id !== mediaId) return photo;
          const updatedComments = photo.comments.map((c) =>
            c.id === commentId ? { ...c, isResolved: Boolean(data.isResolved) } : c
          );
          if (data.reply) {
            updatedComments.push(data.reply);
          }
          return { ...photo, comments: updatedComments };
        })
      );
      if (withReply) {
        setReplyDrafts((prev) => ({ ...prev, [commentId]: '' }));
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to update comment.');
    } finally {
      setResolvingId(null);
    }
  };

  const handleCopySelectedFilenames = async () => {
    const selected = photos.filter((p) => p.isSelected);
    if (selected.length === 0) {
      setNotice('No photos have been selected by the client yet.');
      return;
    }
    const text = selected.map((p) => p.originalFilename).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`Copied ${selected.length} selected filenames to clipboard for Lightroom / Photoshop.`);
    } catch {
      setNotice('Clipboard unavailable — use Download CSV instead.');
    }
  };

  const handleExportCsv = () => {
    const selected = photos.filter((p) => p.isSelected || p.isFavorite || p.comments.length > 0);
    const rows = selected.length > 0 ? selected : photos;
    const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const header = ['Filename', 'SelectedForAlbum', 'Favorited', 'ClientEditingNotes'];
    const lines = [
      header.join(','),
      ...rows.map((p) => {
        const notes = p.comments
          .filter((c) => c.authorType === 'client')
          .map((c) => c.commentText)
          .join(' | ');
        return [
          escapeCsv(p.originalFilename),
          p.isSelected ? 'YES' : 'NO',
          p.isFavorite ? 'YES' : 'NO',
          escapeCsv(notes),
        ].join(',');
      }),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${gallery?.accessSlug || 'proofing'}-selections.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${rows.length} rows to CSV.`);
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-sm text-[#5F5F5A]">
        Loading client proofing review...
      </div>
    );
  }

  if (error || !gallery) {
    return (
      <div className="space-y-4">
        <Link
          to="/admin/proofing"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-[#5F5F5A] hover:text-[#141414]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Proofing Galleries
        </Link>
        <div className="bg-red-50 border border-red-200 text-red-800 p-5 text-sm">
          {error || 'Private gallery not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Top Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#E3E3DD] pb-6">
        <div className="space-y-1.5">
          <Link
            to="/admin/proofing"
            className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-[#5F5F5A] hover:text-[#141414]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Private Galleries
          </Link>
          <h1 className="font-serif-en text-3xl text-[#141414]">{gallery.clientName}</h1>
          <p className="text-sm text-[#5F5F5A]">
            {gallery.albumTitle}
            {gallery.albumTitleBn ? (
              <span className="font-bn"> · {gallery.albumTitleBn}</span>
            ) : null}
            {' · '}
            <span className="tabular-nums">
              {counts.selected}
              {gallery.selectionLimit ? ` / ${gallery.selectionLimit}` : ''} selected
            </span>
            {' · '}
            <span className="tabular-nums">{counts.favorites} favorites</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            disabled={updatingMeta}
            value={gallery.selectionStatus}
            onChange={(e) =>
              handleUpdateGalleryField({
                selectionStatus: e.target.value as ProofingSelectionStatus,
              })
            }
            className="border border-[#E3E3DD] bg-white px-3 py-2 text-xs uppercase tracking-[0.12em] text-[#141414]"
          >
            <option value="open">Status: Open</option>
            <option value="submitted">Status: Submitted</option>
            <option value="locked">Status: Locked</option>
          </select>

          <button
            type="button"
            disabled={updatingMeta}
            onClick={() => handleUpdateGalleryField({ paymentCleared: !gallery.paymentCleared })}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs uppercase tracking-[0.12em] border cursor-pointer ${
              gallery.paymentCleared
                ? 'border-emerald-700 text-emerald-800 bg-emerald-50'
                : 'border-[#E3E3DD] bg-white text-[#5F5F5A] hover:border-[#141414] hover:text-[#141414]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {gallery.paymentCleared ? 'Payment Cleared' : 'Mark Payment Cleared'}
          </button>

          <button
            type="button"
            onClick={handleCopySelectedFilenames}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs uppercase tracking-[0.12em] border border-[#141414] text-[#141414] hover:bg-[#141414] hover:text-white transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Filenames
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase tracking-[0.14em] bg-[#000000] hover:bg-[#141414] text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#E9B949]" />
            Export CSV
          </button>
        </div>
      </div>

      {notice && (
        <div className="bg-[#F6F6F3] border border-[#E3E3DD] px-4 py-3 flex items-center justify-between text-sm text-[#141414]">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-[#5F5F5A] hover:text-[#141414] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E3E3DD] pb-4">
        {(
          [
            ['selected', `All Selected (${counts.selected})`],
            ['favorites', `Favorites (${counts.favorites})`],
            ['comments', `With Comments (${counts.commented})`],
            ['all', `All Photos (${counts.all})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`px-4 py-2 text-xs uppercase tracking-[0.14em] border transition-colors tabular-nums cursor-pointer ${
              filter === key
                ? 'bg-[#000000] text-white border-[#000000]'
                : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#141414] hover:text-[#141414]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Photo Review Cards */}
      {filteredPhotos.length === 0 ? (
        <div className="bg-white border border-[#E3E3DD] p-12 text-center text-sm text-[#5F5F5A]">
          No photos match this filter yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredPhotos.map((photo) => (
            <div key={photo.id} className="bg-white border border-[#E3E3DD] flex flex-col">
              <div className="aspect-[4/3] bg-[#101010] overflow-hidden relative">
                <ResilientImage
                  src={photo.thumbUrl}
                  alt={photo.title || photo.originalFilename}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-mono text-xs text-[#141414] break-all font-medium">
                      {photo.originalFilename}
                    </p>
                    <div className="flex items-center gap-2 shrink-0 text-xs">
                      {photo.isSelected && (
                        <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Selected
                        </span>
                      )}
                      {photo.isFavorite && (
                        <span className="inline-flex items-center gap-1 text-[#A97A1D] font-semibold">
                          <Heart className="w-3.5 h-3.5 fill-[#E9B949] text-[#A97A1D]" />
                        </span>
                      )}
                    </div>
                  </div>
                  {photo.title && (
                    <p className="text-xs text-[#5F5F5A] mt-0.5">{photo.title}</p>
                  )}
                </div>

                {/* Comment Thread */}
                {photo.comments.length > 0 ? (
                  <div className="space-y-3 border-t border-[#E3E3DD] pt-3">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-[#A97A1D]" />
                      Editing Notes ({photo.comments.length})
                    </p>
                    {photo.comments.map((c) => (
                      <div
                        key={c.id}
                        className={`p-3 text-xs space-y-2 border ${
                          c.authorType === 'admin'
                            ? 'bg-[#101010] text-white border-[#101010]'
                            : c.isResolved
                            ? 'bg-[#F6F6F3] text-[#5F5F5A] border-[#E3E3DD]'
                            : 'bg-amber-50/50 text-[#141414] border-[#E9B949]/60'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">
                            {c.authorName}
                            {c.authorType === 'admin' ? ' · Studio' : ''}
                          </span>
                          {c.authorType === 'client' && (
                            <button
                              type="button"
                              disabled={resolvingId === c.id}
                              onClick={() =>
                                handleResolveComment(photo.id, c.id, !c.isResolved, false)
                              }
                              className="text-[11px] underline hover:text-[#A97A1D] cursor-pointer"
                            >
                              {c.isResolved ? 'Reopen' : 'Mark Resolved'}
                            </button>
                          )}
                        </div>
                        <p className="font-bn leading-relaxed whitespace-pre-wrap">
                          {c.commentText}
                        </p>

                        {c.authorType === 'client' && (
                          <div className="flex gap-1.5 pt-1">
                            <input
                              type="text"
                              value={replyDrafts[c.id] || ''}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                              }
                              placeholder="Reply to client..."
                              className="flex-1 bg-white border border-[#E3E3DD] px-2.5 py-1 text-xs text-[#141414] focus:outline-none focus:border-[#141414]"
                            />
                            <button
                              type="button"
                              disabled={resolvingId === c.id || !(replyDrafts[c.id] || '').trim()}
                              onClick={() => handleResolveComment(photo.id, c.id, true, true)}
                              className="bg-[#000000] text-white px-2.5 py-1 text-xs inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                              title="Send studio reply and mark resolved"
                            >
                              <Send className="w-3 h-3 text-[#E9B949]" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#5F5F5A] border-t border-[#E3E3DD] pt-3">
                    No editing notes on this frame.
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
