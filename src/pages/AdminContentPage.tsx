import {
  Check,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Music,
  RefreshCw,
  Save,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ResilientImage } from '../components/ResilientImage';
import { useAuth } from '../context/AuthContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import type { ContentBlockRecord } from '../types/cms';

const PAGE_LABELS: Record<string, string> = {
  all: 'All Pages',
  home: 'Home',
  about: 'About Us',
  packages: 'Packages',
  'why-us': 'Why Us',
  book: 'Book Us',
  portfolio: 'Portfolio',
  career: 'Career',
  contact: 'Contact & Office',
  footer: 'Footer',
  announcement: 'Announcement',
};

const PAGE_ORDER = [
  'all',
  'home',
  'about',
  'packages',
  'why-us',
  'book',
  'portfolio',
  'career',
  'contact',
  'footer',
  'announcement',
];

function TypeBadge({ type }: { type: ContentBlockRecord['type'] }) {
  const icon =
    type === 'image' ? (
      <ImageIcon className="w-3 h-3" />
    ) : type === 'video' ? (
      <Film className="w-3 h-3" />
    ) : type === 'audio' ? (
      <Music className="w-3 h-3" />
    ) : type === 'url' ? (
      <Link2 className="w-3 h-3" />
    ) : (
      <FileText className="w-3 h-3" />
    );

  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] uppercase tracking-[0.14em] border border-[#E3E3DD] bg-[#F6F6F3] text-[#5F5F5A]">
      {icon}
      {type}
    </span>
  );
}

export function AdminContentPage() {
  const { authFetch } = useAuth();
  const { refreshContentBlocks } = useSiteSettings();
  const [blocks, setBlocks] = useState<ContentBlockRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { valueEn: string; valueBn: string }>>({});
  const [loading, setLoading] = useState(true);
  const [activePage, setActivePage] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const flash = (type: 'ok' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const loadBlocks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/content-blocks', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data?.error || 'Could not load content blocks.');
        return;
      }
      const list = Array.isArray(data.blocks) ? (data.blocks as ContentBlockRecord[]) : [];
      setBlocks(list);
      const nextDrafts: Record<string, { valueEn: string; valueBn: string }> = {};
      for (const b of list) {
        nextDrafts[b.key] = { valueEn: b.valueEn, valueBn: b.valueBn };
      }
      setDrafts(nextDrafts);
    } catch {
      flash('error', 'Network error loading content blocks.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadBlocks();
  }, [loadBlocks]);

  const availablePages = useMemo(() => {
    const present = new Set(blocks.map((b) => b.page));
    const ordered = PAGE_ORDER.filter((p) => p === 'all' || present.has(p));
    for (const p of present) {
      if (!ordered.includes(p)) ordered.push(p);
    }
    return ordered;
  }, [blocks]);

  const filteredBlocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return blocks.filter((b) => {
      if (activePage !== 'all' && b.page !== activePage) return false;
      if (!q) return true;
      const draft = drafts[b.key];
      return (
        b.key.toLowerCase().includes(q) ||
        b.label.toLowerCase().includes(q) ||
        b.section.toLowerCase().includes(q) ||
        (draft?.valueEn ?? b.valueEn).toLowerCase().includes(q) ||
        (draft?.valueBn ?? b.valueBn).toLowerCase().includes(q)
      );
    });
  }, [blocks, drafts, activePage, searchQuery]);

  const updateDraft = (key: string, field: 'valueEn' | 'valueBn', value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        valueEn: prev[key]?.valueEn ?? '',
        valueBn: prev[key]?.valueBn ?? '',
        [field]: value,
      },
    }));
    setSavedKeys((prev) => ({ ...prev, [key]: false }));
  };

  const isDirty = (block: ContentBlockRecord) => {
    const draft = drafts[block.key];
    if (!draft) return false;
    return draft.valueEn !== block.valueEn || draft.valueBn !== block.valueBn;
  };

  async function saveBlock(block: ContentBlockRecord, overrideValues?: { valueEn: string; valueBn: string }) {
    const payload = overrideValues ?? drafts[block.key] ?? { valueEn: block.valueEn, valueBn: block.valueBn };
    setSavingKey(block.key);
    try {
      const res = await authFetch(`/api/admin/content-blocks/${encodeURIComponent(block.key)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          valueEn: payload.valueEn,
          valueBn: payload.valueBn,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data?.error || `Failed to save ${block.label}.`);
        return;
      }
      const updated = data.block as ContentBlockRecord | undefined;
      if (updated) {
        setBlocks((prev) => prev.map((b) => (b.key === block.key ? updated : b)));
        setDrafts((prev) => ({
          ...prev,
          [block.key]: { valueEn: updated.valueEn, valueBn: updated.valueBn },
        }));
      }
      setSavedKeys((prev) => ({ ...prev, [block.key]: true }));
      await refreshContentBlocks();
      flash('ok', `Saved "${block.label}" — live on website immediately.`);
    } catch {
      flash('error', 'Network error saving content block.');
    } finally {
      setSavingKey(null);
    }
  }

  async function handleMediaUpload(block: ContentBlockRecord, file: File | null) {
    if (!file) return;
    setUploadingKey(block.key);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('blockType', block.type);
      const res = await authFetch('/api/admin/content-blocks/upload', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data?.error || 'Upload failed.');
        return;
      }
      const uploadedUrl = String(data.url || '');
      if (!uploadedUrl) {
        flash('error', 'Upload did not return a media URL.');
        return;
      }
      const nextVal = { valueEn: uploadedUrl, valueBn: uploadedUrl };
      setDrafts((prev) => ({ ...prev, [block.key]: nextVal }));
      await saveBlock(block, nextVal);
    } catch {
      flash('error', 'Network error uploading file.');
    } finally {
      setUploadingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
            Full Website Copy &amp; Media CMS
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414] mt-1">Site Content</h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Edit headlines, intros, terms, contact info, footer copy, and optional media blocks.
            Changes go live immediately across the public website.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadBlocks()}
          className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#E3E3DD] bg-white text-xs uppercase tracking-[0.14em] text-[#141414] hover:border-[#A97A1D] cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Reload
        </button>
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

      {/* Filter & Search Bar */}
      <div className="bg-white border border-[#E3E3DD] p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {availablePages.map((pg) => {
            const active = activePage === pg;
            const count =
              pg === 'all' ? blocks.length : blocks.filter((b) => b.page === pg).length;
            return (
              <button
                key={pg}
                type="button"
                onClick={() => setActivePage(pg)}
                className={`px-3 py-1.5 text-xs uppercase tracking-[0.12em] border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#101010] text-white border-[#101010]'
                    : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#A97A1D] hover:text-[#141414]'
                }`}
              >
                {PAGE_LABELS[pg] || pg} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#5F5F5A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search content blocks by page, label, key, or text..."
            className="w-full border border-[#E3E3DD] pl-9 pr-4 py-2 text-sm focus:outline-none focus:border-[#A97A1D]"
          />
        </div>
      </div>

      {/* Blocks List */}
      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-center text-sm text-[#5F5F5A]">
          Loading website content blocks...
        </div>
      ) : filteredBlocks.length === 0 ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-center text-sm text-[#5F5F5A]">
          No content blocks match your filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredBlocks.map((block) => {
            const draft = drafts[block.key] ?? { valueEn: block.valueEn, valueBn: block.valueBn };
            const dirty = isDirty(block);
            const isSaving = savingKey === block.key;
            const isUploading = uploadingKey === block.key;
            const isMedia = block.type === 'image' || block.type === 'video' || block.type === 'audio';
            const acceptAttr =
              block.type === 'image'
                ? 'image/jpeg,image/png,image/webp'
                : block.type === 'video'
                ? 'video/mp4,video/webm'
                : 'audio/mpeg,audio/wav';

            return (
              <div
                key={block.key}
                className="bg-white border border-[#E3E3DD] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E3E3DD]/70 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] uppercase tracking-[0.16em] font-semibold text-[#A97A1D]">
                        {PAGE_LABELS[block.page] || block.page} · {block.section}
                      </span>
                      <TypeBadge type={block.type} />
                      <code className="text-[11px] font-mono text-[#5F5F5A] bg-[#F6F6F3] px-1.5 py-0.5">
                        {block.key}
                      </code>
                    </div>
                    <h2 className="font-serif-en text-lg text-[#141414] mt-1">{block.label}</h2>
                  </div>

                  <div className="flex items-center gap-2">
                    {savedKeys[block.key] && !dirty && (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-700">
                        <Check className="w-3.5 h-3.5" />
                        Saved
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => void saveBlock(block)}
                      disabled={isSaving || isUploading}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase tracking-[0.14em] cursor-pointer disabled:opacity-50 ${
                        dirty
                          ? 'bg-[#101010] text-white hover:bg-[#A97A1D]'
                          : 'border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D]'
                      }`}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {isSaving ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>

                {isMedia ? (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={draft.valueEn}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDrafts((prev) => ({
                            ...prev,
                            [block.key]: { valueEn: val, valueBn: val },
                          }));
                          setSavedKeys((prev) => ({ ...prev, [block.key]: false }));
                        }}
                        placeholder={`Paste ${block.type} URL or upload a file...`}
                        className="flex-1 border border-[#E3E3DD] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#A97A1D]"
                      />
                      <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#101010] text-white text-xs uppercase tracking-[0.14em] hover:bg-[#A97A1D] cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        {isUploading ? 'Uploading...' : `Upload ${block.type}`}
                        <input
                          type="file"
                          accept={acceptAttr}
                          className="hidden"
                          disabled={isUploading}
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            e.target.value = '';
                            void handleMediaUpload(block, f);
                          }}
                        />
                      </label>
                      {draft.valueEn && (
                        <button
                          type="button"
                          onClick={() => {
                            const cleared = { valueEn: '', valueBn: '' };
                            setDrafts((prev) => ({ ...prev, [block.key]: cleared }));
                            void saveBlock(block, cleared);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 border border-[#E3E3DD] text-xs text-[#5F5F5A] hover:border-red-400 hover:text-red-700 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                          Clear
                        </button>
                      )}
                    </div>

                    {draft.valueEn && block.type === 'image' && (
                      <div className="w-48 h-28 border border-[#E3E3DD] bg-[#101010] overflow-hidden">
                        <ResilientImage
                          src={draft.valueEn}
                          alt={block.label}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    {draft.valueEn && block.type === 'video' && (
                      <video
                        src={draft.valueEn}
                        controls
                        className="max-w-sm max-h-48 border border-[#E3E3DD] bg-black"
                      />
                    )}
                    {draft.valueEn && block.type === 'audio' && (
                      <audio src={draft.valueEn} controls className="w-full max-w-md" />
                    )}
                  </div>
                ) : block.type === 'url' ? (
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                      URL (relative /path or https://...)
                    </label>
                    <input
                      type="text"
                      value={draft.valueEn}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDrafts((prev) => ({
                          ...prev,
                          [block.key]: { valueEn: val, valueBn: val },
                        }));
                        setSavedKeys((prev) => ({ ...prev, [block.key]: false }));
                      }}
                      className="w-full border border-[#E3E3DD] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#A97A1D]"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                        English / Primary Copy
                      </label>
                      {block.type === 'textarea' ? (
                        <textarea
                          rows={5}
                          value={draft.valueEn}
                          onChange={(e) => updateDraft(block.key, 'valueEn', e.target.value)}
                          className="w-full border border-[#E3E3DD] px-3 py-2 text-sm focus:outline-none focus:border-[#A97A1D]"
                        />
                      ) : (
                        <input
                          type="text"
                          value={draft.valueEn}
                          onChange={(e) => updateDraft(block.key, 'valueEn', e.target.value)}
                          className="w-full border border-[#E3E3DD] px-3 py-2 text-sm focus:outline-none focus:border-[#A97A1D]"
                        />
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                        Bengali Copy (বাংলা)
                      </label>
                      {block.type === 'textarea' ? (
                        <textarea
                          rows={5}
                          value={draft.valueBn}
                          onChange={(e) => updateDraft(block.key, 'valueBn', e.target.value)}
                          className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn focus:outline-none focus:border-[#A97A1D]"
                        />
                      ) : (
                        <input
                          type="text"
                          value={draft.valueBn}
                          onChange={(e) => updateDraft(block.key, 'valueBn', e.target.value)}
                          className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn focus:outline-none focus:border-[#A97A1D]"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
