import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type { AdminFaqItemRecord, FaqPackageToken } from '../types/cms';

interface FaqFormState {
  id: number | null;
  questionEn: string;
  questionBn: string;
  answerEn: string;
  answerBn: string;
  sortOrder: number;
  isActive: boolean;
}

const EMPTY_FORM: FaqFormState = {
  id: null,
  questionEn: '',
  questionBn: '',
  answerEn: '',
  answerBn: '',
  sortOrder: 1,
  isActive: true,
};

export function AdminFaqPage() {
  const { authFetch } = useAuth();
  const [faqs, setFaqs] = useState<AdminFaqItemRecord[]>([]);
  const [tokens, setTokens] = useState<FaqPackageToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FaqFormState>(EMPTY_FORM);
  const [activeField, setActiveField] = useState<'answerEn' | 'answerBn'>('answerEn');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const flash = (type: 'ok' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const loadFaqs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/faqs', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data?.error || 'Could not load FAQs.');
        return;
      }
      setFaqs(Array.isArray(data.faqs) ? (data.faqs as AdminFaqItemRecord[]) : []);
      setTokens(Array.isArray(data.packageTokens) ? (data.packageTokens as FaqPackageToken[]) : []);
    } catch {
      flash('error', 'Network error loading FAQs.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadFaqs();
  }, [loadFaqs]);

  function openCreate() {
    const nextOrder = faqs.reduce((m, f) => Math.max(m, f.sortOrder), 0) + 1;
    setForm({ ...EMPTY_FORM, sortOrder: nextOrder });
    setActiveField('answerEn');
    setModalOpen(true);
  }

  function openEdit(item: AdminFaqItemRecord) {
    setForm({
      id: item.id,
      questionEn: item.questionEn,
      questionBn: item.questionBn,
      answerEn: item.answerEn,
      answerBn: item.answerBn,
      sortOrder: item.sortOrder,
      isActive: item.isActive,
    });
    setActiveField('answerEn');
    setModalOpen(true);
  }

  function insertToken(token: string) {
    setForm((prev) => ({
      ...prev,
      [activeField]: `${prev[activeField]}${prev[activeField] && !prev[activeField].endsWith(' ') ? ' ' : ''}${token}`,
    }));
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const isEdit = form.id !== null;
      const url = isEdit ? `/api/admin/faqs/${form.id}` : '/api/admin/faqs';
      const res = await authFetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionEn: form.questionEn.trim(),
          questionBn: form.questionBn.trim(),
          answerEn: form.answerEn.trim(),
          answerBn: form.answerBn.trim(),
          sortOrder: Number(form.sortOrder) || 0,
          isActive: form.isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data?.error || 'Could not save FAQ.');
        return;
      }
      setModalOpen(false);
      await loadFaqs();
      flash('ok', isEdit ? 'FAQ updated successfully.' : 'New FAQ created.');
    } catch {
      flash('error', 'Network error saving FAQ.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(item: AdminFaqItemRecord) {
    try {
      const res = await authFetch(`/api/admin/faqs/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      if (res.ok) {
        await loadFaqs();
      }
    } catch {
      flash('error', 'Could not update FAQ visibility.');
    }
  }

  async function handleDelete(id: number) {
    try {
      const res = await authFetch(`/api/admin/faqs/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        flash('error', data?.error || 'Could not delete FAQ.');
        return;
      }
      setConfirmDeleteId(null);
      setFaqs((prev) => prev.filter((f) => f.id !== id));
      flash('ok', 'FAQ deleted.');
    } catch {
      flash('error', 'Network error deleting FAQ.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
            Live Package-Synced Answers
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414] mt-1">FAQs Manager</h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Manage Why Us &amp; Wedding FAQs. Use dynamic price placeholders so FAQ answers
            automatically stay synced whenever you edit package prices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/why-us"
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#E3E3DD] bg-white text-xs uppercase tracking-[0.14em] text-[#141414] hover:border-[#A97A1D]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Why Us
          </Link>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add FAQ
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 text-xs border ${
            notice.type === 'ok'
              ? 'bg-[#FDFBF5] border-[#A97A1D]/50 text-[#141414]'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Live Dynamic Price Reference */}
      {tokens.length > 0 && (
        <div className="bg-[#101010] text-white p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-[#E9B949]">
            <Sparkles className="w-3.5 h-3.5" />
            Live Synced Price Placeholders
          </div>
          <p className="text-xs text-white/75">
            Any FAQ answer using these tokens resolves automatically from the live Packages table —
            never stale or contradictory.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {tokens.slice(0, 8).map((t) => (
              <span
                key={t.token}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-white/15 bg-white/5 text-[11px]"
              >
                <code className="font-mono text-[#E9B949]">{t.token}</code>
                <span className="text-white/60">→</span>
                <span className="text-white font-medium">{t.currentValue}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-center text-sm text-[#5F5F5A]">
          Loading FAQs...
        </div>
      ) : faqs.length === 0 ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-center text-sm text-[#5F5F5A]">
          No FAQs yet. Click &ldquo;Add FAQ&rdquo; to publish your first question.
        </div>
      ) : (
        <div className="bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
          {faqs.map((faq) => {
            const hasDynamicTokens = faq.answerEn.includes('{{') || faq.answerBn.includes('{{');
            return (
              <div key={faq.id} className="p-5 flex flex-col md:flex-row justify-between gap-4">
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.14em]">
                    <span className="font-mono text-[#5F5F5A]">#{faq.sortOrder}</span>
                    <span className={faq.isActive ? 'text-emerald-700 font-semibold' : 'text-[#5F5F5A]'}>
                      {faq.isActive ? 'Active' : 'Hidden'}
                    </span>
                    {hasDynamicTokens && (
                      <span className="inline-flex items-center gap-1 text-[#A97A1D] font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        Live Price Synced
                      </span>
                    )}
                  </div>
                  <h3 className="font-serif-en text-lg text-[#141414]">{faq.questionEn}</h3>
                  {faq.questionBn && (
                    <p className="font-bn text-xs text-[#5F5F5A]">{faq.questionBn}</p>
                  )}
                  <p className="text-sm text-[#444] leading-relaxed">{faq.resolvedAnswerEn}</p>
                  {hasDynamicTokens && (
                    <p className="text-[11px] font-mono text-[#5F5F5A] bg-[#F6F6F3] px-2.5 py-1.5 border border-[#E3E3DD]">
                      Template: {faq.answerEn}
                    </p>
                  )}
                </div>

                <div className="flex items-start gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void toggleActive(faq)}
                    className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#141414] cursor-pointer"
                    title={faq.isActive ? 'Hide FAQ' : 'Show FAQ'}
                    aria-label={faq.isActive ? 'Hide FAQ' : 'Show FAQ'}
                  >
                    {faq.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(faq)}
                    className="p-2 border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                    aria-label="Edit FAQ"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {confirmDeleteId === faq.id ? (
                    <div className="flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => void handleDelete(faq.id)}
                        className="px-2.5 py-1.5 bg-red-700 text-white cursor-pointer"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1.5 border border-[#E3E3DD] text-[#5F5F5A] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(faq.id)}
                      className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:border-red-400 hover:text-red-700 cursor-pointer"
                      aria-label="Delete FAQ"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit FAQ Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="bg-white border border-[#E3E3DD] w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
              <h2 className="font-serif-en text-2xl text-[#141414]">
                {form.id ? 'Edit FAQ' : 'Add New FAQ'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-[#5F5F5A] hover:text-[#141414] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-sm">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Question (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.questionEn}
                    onChange={(e) => setForm((p) => ({ ...p, questionEn: e.target.value }))}
                    className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Question (Bengali · বাংলা)
                  </label>
                  <input
                    type="text"
                    value={form.questionBn}
                    onChange={(e) => setForm((p) => ({ ...p, questionBn: e.target.value }))}
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-bn focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
              </div>

              {/* Clickable Dynamic Price Tokens */}
              {tokens.length > 0 && (
                <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-3 space-y-2">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
                    Click to insert live price into{' '}
                    <strong className="text-[#141414]">
                      {activeField === 'answerEn' ? 'English Answer' : 'Bengali Answer'}
                    </strong>
                    :
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {tokens.map((t) => (
                      <button
                        key={t.token}
                        type="button"
                        onClick={() => insertToken(t.token)}
                        className="px-2 py-1 bg-white border border-[#E3E3DD] hover:border-[#A97A1D] text-[11px] text-[#141414] cursor-pointer"
                        title={`Inserts ${t.token} (currently ${t.currentValue})`}
                      >
                        {t.label}: <span className="text-[#A97A1D] font-semibold">{t.currentValue}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Answer (English) *
                </label>
                <textarea
                  rows={4}
                  required
                  value={form.answerEn}
                  onFocus={() => setActiveField('answerEn')}
                  onChange={(e) => setForm((p) => ({ ...p, answerEn: e.target.value }))}
                  className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Answer (Bengali · বাংলা)
                </label>
                <textarea
                  rows={4}
                  value={form.answerBn}
                  onFocus={() => setActiveField('answerBn')}
                  onChange={(e) => setForm((p) => ({ ...p, answerBn: e.target.value }))}
                  className="w-full border border-[#E3E3DD] px-3 py-2 font-bn focus:outline-none focus:border-[#A97A1D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    value={form.sortOrder}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, sortOrder: Number(e.target.value) || 0 }))
                    }
                    className="w-32 border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-[#141414] cursor-pointer pt-4">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                  />
                  Show this FAQ on the public Why Us page
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 border border-[#E3E3DD] text-xs uppercase tracking-[0.14em] text-[#5F5F5A] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-6 py-2 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : form.id ? 'Update FAQ' : 'Create FAQ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
