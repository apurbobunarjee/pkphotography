import {
  ArrowRight,
  ExternalLink,
  Eye,
  FileText,
  Globe,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ResilientImage } from '../components/ResilientImage';
import { useAuth } from '../context/AuthContext';
import type { BlogPostRecord, RedirectRecord, SeoMetaRecord } from '../types/cms';

type SeoBlogTab = 'journal' | 'seo' | 'redirects';

const COVER_PRESETS = [
  { label: 'Sreemangal Tea Garden', url: '/images/hero-tea-garden.jpg' },
  { label: 'Grand Reception Mandap', url: '/images/hero-mandap.jpg' },
  { label: 'Royal Bridal Portrait', url: '/images/hero-bridal.jpg' },
  { label: 'Lawachara Rainforest', url: '/images/outdoor-lawachhara.jpg' },
];

export function AdminSeoBlogPage() {
  const { authFetch } = useAuth();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<SeoBlogTab>(
    location.pathname.endsWith('/seo') ? 'seo' : 'journal'
  );
  const [uploadingSeoOg, setUploadingSeoOg] = useState(false);
  const [posts, setPosts] = useState<BlogPostRecord[]>([]);
  const [seoPages, setSeoPages] = useState<SeoMetaRecord[]>([]);
  const [redirects, setRedirects] = useState<RedirectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // Blog Modal State
  const [postModalOpen, setPostModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<BlogPostRecord | null>(null);
  const [bTitle, setBTitle] = useState('');
  const [bTitleBn, setBTitleBn] = useState('');
  const [bSlug, setBSlug] = useState('');
  const [bExcerpt, setBExcerpt] = useState('');
  const [bContentHtml, setBContentHtml] = useState('');
  const [bCoverImageUrl, setBCoverImageUrl] = useState('/images/hero-tea-garden.jpg');
  const [bAuthorName, setBAuthorName] = useState('Bijoy Pk Joy');
  const [bTagsStr, setBTagsStr] = useState('Sreemangal, Wedding Planning');
  const [bMetaTitle, setBMetaTitle] = useState('');
  const [bMetaDesc, setBMetaDesc] = useState('');
  const [bOgImageUrl, setBOgImageUrl] = useState('');
  const [bIsPublished, setBIsPublished] = useState(true);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [savingPost, setSavingPost] = useState(false);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<number | null>(null);

  // SEO Meta Editor State
  const [selectedSeoPath, setSelectedSeoPath] = useState<string>('/');
  const [seoForm, setSeoForm] = useState({
    pagePath: '/',
    metaTitle: '',
    metaDescription: '',
    ogTitle: '',
    ogDescription: '',
    ogImageUrl: '',
    twitterCardType: 'summary_large_image',
  });
  const [savingSeo, setSavingSeo] = useState(false);

  // Redirect Form State
  const [rFromPath, setRFromPath] = useState('');
  const [rToPath, setRToPath] = useState('');
  const [rStatusCode, setRStatusCode] = useState<301 | 302>(301);
  const [savingRedirect, setSavingRedirect] = useState(false);
  const [confirmDeleteRedirectId, setConfirmDeleteRedirectId] = useState<number | null>(null);

  const flash = useCallback((type: 'ok' | 'error', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, sRes, rRes] = await Promise.all([
        authFetch('/api/admin/blog'),
        authFetch('/api/admin/seo'),
        authFetch('/api/admin/redirects'),
      ]);
      const [bData, sData, rData] = await Promise.all([bRes.json(), sRes.json(), rRes.json()]);
      if (bRes.ok) setPosts(Array.isArray(bData.posts) ? bData.posts : []);
      if (sRes.ok) {
        const list: SeoMetaRecord[] = Array.isArray(sData.pages) ? sData.pages : [];
        setSeoPages(list);
        const match = list.find((p) => p.pagePath === selectedSeoPath) || list[0];
        if (match) {
          setSelectedSeoPath(match.pagePath);
          setSeoForm({
            pagePath: match.pagePath,
            metaTitle: match.metaTitle,
            metaDescription: match.metaDescription,
            ogTitle: match.ogTitle,
            ogDescription: match.ogDescription,
            ogImageUrl: match.ogImageUrl,
            twitterCardType: match.twitterCardType || 'summary_large_image',
          });
        }
      }
      if (rRes.ok) setRedirects(Array.isArray(rData.redirects) ? rData.redirects : []);
    } catch {
      flash('error', 'Failed to load Blog & SEO workspace.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, flash, selectedSeoPath]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  /* ---------------- BLOG HANDLERS ---------------- */
  function openCreatePost() {
    setEditingPost(null);
    setBTitle('');
    setBTitleBn('');
    setBSlug('');
    setBExcerpt('');
    setBContentHtml('<p>Write your wedding guide or Sreemangal story here...</p>');
    setBCoverImageUrl('/images/hero-tea-garden.jpg');
    setBAuthorName('Bijoy Pk Joy');
    setBTagsStr('Sreemangal, Wedding Guide, বাংলা');
    setBMetaTitle('');
    setBMetaDesc('');
    setBOgImageUrl('');
    setBIsPublished(true);
    setPostModalOpen(true);
  }

  function openEditPost(p: BlogPostRecord) {
    setEditingPost(p);
    setBTitle(p.title);
    setBTitleBn(p.titleBn);
    setBSlug(p.slug);
    setBExcerpt(p.excerpt);
    setBContentHtml(p.contentHtml);
    setBCoverImageUrl(p.coverImageUrl);
    setBAuthorName(p.authorName);
    setBTagsStr(p.tags.join(', '));
    setBMetaTitle(p.metaTitle);
    setBMetaDesc(p.metaDescription);
    setBOgImageUrl(p.ogImageUrl);
    setBIsPublished(p.isPublished);
    setPostModalOpen(true);
  }

  async function handleUploadCover(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await authFetch('/api/admin/blog/upload-image', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data.error || 'Cover image upload failed.');
      } else {
        setBCoverImageUrl(data.imageUrl);
        if (!bOgImageUrl) setBOgImageUrl(data.imageUrl);
        flash('ok', 'Cover image uploaded and optimized.');
      }
    } catch {
      flash('error', 'Failed to upload cover image.');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  }

  function appendSnippet(snippet: string) {
    setBContentHtml((prev) => `${prev}\n${snippet}`.trim());
  }

  async function handleSavePost(e: FormEvent) {
    e.preventDefault();
    setSavingPost(true);
    try {
      const payload = {
        title: bTitle.trim(),
        titleBn: bTitleBn.trim(),
        slug: bSlug.trim(),
        excerpt: bExcerpt.trim(),
        contentHtml: bContentHtml,
        coverImageUrl: bCoverImageUrl.trim(),
        authorName: bAuthorName.trim() || 'PK Photography Editorial',
        tags: bTagsStr
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        metaTitle: bMetaTitle.trim() || bTitle.trim(),
        metaDescription: bMetaDesc.trim() || bExcerpt.trim().slice(0, 160),
        ogImageUrl: bOgImageUrl.trim() || bCoverImageUrl.trim(),
        isPublished: bIsPublished,
      };

      const res = editingPost
        ? await authFetch(`/api/admin/blog/${editingPost.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await authFetch('/api/admin/blog', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data.error || 'Failed to save article.');
        return;
      }
      setPostModalOpen(false);
      flash('ok', editingPost ? 'Journal article updated.' : 'Journal article published!');
      await loadAll();
    } catch {
      flash('error', 'Network error saving journal article.');
    } finally {
      setSavingPost(false);
    }
  }

  async function handleDeletePost(id: number) {
    try {
      const res = await authFetch(`/api/admin/blog/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        flash('error', 'Failed to delete article.');
        return;
      }
      setConfirmDeletePostId(null);
      setPosts((prev) => prev.filter((p) => p.id !== id));
      flash('ok', 'Journal article deleted.');
    } catch {
      flash('error', 'Network error deleting article.');
    }
  }

  /* ---------------- SEO META HANDLERS ---------------- */
  function selectSeoPage(page: SeoMetaRecord) {
    setSelectedSeoPath(page.pagePath);
    setSeoForm({
      pagePath: page.pagePath,
      metaTitle: page.metaTitle,
      metaDescription: page.metaDescription,
      ogTitle: page.ogTitle,
      ogDescription: page.ogDescription,
      ogImageUrl: page.ogImageUrl,
      twitterCardType: page.twitterCardType || 'summary_large_image',
    });
  }

  async function handleSaveSeo(e: FormEvent) {
    e.preventDefault();
    setSavingSeo(true);
    try {
      const res = await authFetch('/api/admin/seo', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(seoForm),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data.error || 'Failed to save SEO metadata.');
        return;
      }
      flash('ok', `SEO metadata saved for ${seoForm.pagePath}.`);
      await loadAll();
    } catch {
      flash('error', 'Network error saving SEO metadata.');
    } finally {
      setSavingSeo(false);
    }
  }

  async function handleUploadSeoOgImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingSeoOg(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await authFetch('/api/admin/blog/upload-image', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data?.error || 'Failed to upload OG image.');
        return;
      }
      if (data?.imageUrl) {
        setSeoForm((p) => ({ ...p, ogImageUrl: String(data.imageUrl) }));
        flash('ok', 'OG image uploaded. Click "Save Page SEO" to apply.');
      }
    } catch {
      flash('error', 'Network error uploading OG image.');
    } finally {
      setUploadingSeoOg(false);
    }
  }

  /* ---------------- REDIRECTS HANDLERS ---------------- */
  async function handleCreateRedirect(e: FormEvent) {
    e.preventDefault();
    setSavingRedirect(true);
    try {
      const res = await authFetch('/api/admin/redirects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromPath: rFromPath.trim(),
          toPath: rToPath.trim(),
          statusCode: rStatusCode,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data.error || 'Failed to add redirect.');
        return;
      }
      setRFromPath('');
      setRToPath('');
      flash('ok', 'Redirect rule added.');
      await loadAll();
    } catch {
      flash('error', 'Network error adding redirect.');
    } finally {
      setSavingRedirect(false);
    }
  }

  async function handleToggleRedirect(r: RedirectRecord) {
    const res = await authFetch(`/api/admin/redirects/${r.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !r.isActive }),
    });
    if (res.ok) {
      setRedirects((prev) =>
        prev.map((item) => (item.id === r.id ? { ...item, isActive: !item.isActive } : item))
      );
    }
  }

  async function handleDeleteRedirect(id: number) {
    const res = await authFetch(`/api/admin/redirects/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setConfirmDeleteRedirectId(null);
      setRedirects((prev) => prev.filter((r) => r.id !== id));
      flash('ok', 'Redirect rule removed.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
            Editorial &amp; Search Engine Architecture
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414] mt-1">Blog &amp; SEO</h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Publish bilingual Journal articles, manage Open Graph &amp; meta tags, sitemaps, and
            301/302 redirects.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/journal"
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#E3E3DD] bg-white text-xs uppercase tracking-[0.14em] text-[#141414] hover:border-[#A97A1D]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Journal
          </Link>
          {activeTab === 'journal' && (
            <button
              type="button"
              onClick={openCreatePost}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Article
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`px-4 py-3 border text-sm flex items-center justify-between ${
            banner.type === 'ok'
              ? 'bg-white border-[#A97A1D]/50 text-[#141414]'
              : 'bg-red-50 border-red-300 text-red-800'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-[#E3E3DD] flex flex-wrap gap-6">
        {(
          [
            { key: 'journal', label: 'Journal / Blog Posts', icon: FileText, count: posts.length },
            { key: 'seo', label: 'Page SEO & Sitemaps', icon: Globe, count: seoPages.length },
            { key: 'redirects', label: '301 / 302 Redirects', icon: Link2, count: redirects.length },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`pb-3.5 inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#A97A1D] text-[#141414] font-semibold'
                  : 'border-transparent text-[#5F5F5A] hover:text-[#141414]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
              <span className="text-[11px] text-[#5F5F5A] tabular-nums">({tab.count})</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-center text-sm text-[#5F5F5A]">
          Loading Blog &amp; SEO workspace...
        </div>
      ) : (
        <>
          {/* ================= TAB 1: JOURNAL POSTS ================= */}
          {activeTab === 'journal' && (
            <div className="bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
              {posts.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#5F5F5A]">
                  No journal articles yet. Click &ldquo;New Article&rdquo; to publish one.
                </div>
              ) : (
                posts.map((post) => (
                  <div
                    key={post.id}
                    className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="w-24 h-16 bg-[#101010] border border-[#E3E3DD] shrink-0 overflow-hidden">
                        <ResilientImage
                          src={post.coverImageUrl}
                          alt={post.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.14em]">
                          <span
                            className={
                              post.isPublished
                                ? 'text-[#A97A1D] font-semibold'
                                : 'text-[#5F5F5A]'
                            }
                          >
                            {post.isPublished ? 'Published' : 'Draft'}
                          </span>
                          <span className="text-[#E3E3DD]">·</span>
                          <span className="text-[#5F5F5A]">{post.authorName}</span>
                          <span className="text-[#E3E3DD]">·</span>
                          <span className="inline-flex items-center gap-1 text-[#5F5F5A] tabular-nums">
                            <Eye className="w-3 h-3" />
                            {post.viewCount} views
                          </span>
                        </div>
                        <h3 className="font-serif-en text-lg text-[#141414] mt-0.5">
                          {post.title}
                        </h3>
                        {post.titleBn && (
                          <p className="font-bn text-xs text-[#5F5F5A]">{post.titleBn}</p>
                        )}
                        <p className="text-xs text-[#5F5F5A] mt-1 font-mono">/journal/{post.slug}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {post.isPublished && (
                        <Link
                          to={`/journal/${encodeURIComponent(post.slug)}`}
                          className="px-3 py-1.5 border border-[#E3E3DD] text-xs text-[#141414] hover:border-[#A97A1D]"
                        >
                          Read →
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditPost(post)}
                        className="p-2 border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                        aria-label={`Edit ${post.title}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {confirmDeletePostId === post.id ? (
                        <div className="flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => handleDeletePost(post.id)}
                            className="px-2.5 py-1.5 bg-red-700 text-white cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePostId(null)}
                            className="px-2.5 py-1.5 border border-[#E3E3DD] text-[#5F5F5A] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePostId(post.id)}
                          className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:border-red-400 hover:text-red-700 cursor-pointer"
                          aria-label={`Delete ${post.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ================= TAB 2: PAGE SEO & SITEMAPS ================= */}
          {activeTab === 'seo' && (
            <div className="space-y-6">
              {/* Live Sitemaps & Robots Bar */}
              <div className="bg-[#101010] text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#E9B949]">
                    Live Search Engine Endpoints
                  </p>
                  <p className="text-xs text-white/75 mt-1">
                    Auto-generated XML sitemaps stay synced with published albums, store products,
                    and journal posts.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5 text-xs">
                  <a
                    href="/sitemap.xml"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 border border-white/25 hover:border-[#E9B949] hover:text-[#E9B949] inline-flex items-center gap-1.5"
                  >
                    /sitemap.xml
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="/image-sitemap.xml"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 border border-white/25 hover:border-[#E9B949] hover:text-[#E9B949] inline-flex items-center gap-1.5"
                  >
                    /image-sitemap.xml
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="/robots.txt"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 border border-white/25 hover:border-[#E9B949] hover:text-[#E9B949] inline-flex items-center gap-1.5"
                  >
                    /robots.txt
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Route List */}
                <div className="lg:col-span-4 bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
                  {seoPages.map((pg) => {
                    const active = selectedSeoPath === pg.pagePath;
                    return (
                      <button
                        key={pg.pagePath}
                        type="button"
                        onClick={() => selectSeoPage(pg)}
                        className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                          active ? 'bg-[#101010] text-white' : 'hover:bg-[#F6F6F3] text-[#141414]'
                        }`}
                      >
                        <p
                          className={`font-mono text-xs font-semibold ${
                            active ? 'text-[#E9B949]' : 'text-[#A97A1D]'
                          }`}
                        >
                          {pg.pagePath}
                        </p>
                        <p
                          className={`text-xs truncate mt-0.5 ${
                            active ? 'text-white/80' : 'text-[#5F5F5A]'
                          }`}
                        >
                          {pg.metaTitle || 'Default title'}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {/* SEO Form */}
                <form
                  onSubmit={handleSaveSeo}
                  className="lg:col-span-8 bg-white border border-[#E3E3DD] p-6 space-y-4 text-sm"
                >
                  <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
                    <h2 className="font-serif-en text-xl text-[#141414]">
                      SEO &amp; Open Graph — <span className="font-mono text-base">{seoForm.pagePath}</span>
                    </h2>
                  </div>

                  <div>
                    <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                      Page Path
                    </label>
                    <input
                      type="text"
                      required
                      value={seoForm.pagePath}
                      onChange={(e) => setSeoForm((p) => ({ ...p, pagePath: e.target.value }))}
                      className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs focus:outline-none focus:border-[#A97A1D]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label className="uppercase tracking-[0.14em] text-[#5F5F5A]">
                        Meta Title
                      </label>
                      <span className="text-[#5F5F5A] tabular-nums">
                        {seoForm.metaTitle.length} chars
                      </span>
                    </div>
                    <input
                      type="text"
                      value={seoForm.metaTitle}
                      onChange={(e) => setSeoForm((p) => ({ ...p, metaTitle: e.target.value }))}
                      className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <label className="uppercase tracking-[0.14em] text-[#5F5F5A]">
                        Meta Description
                      </label>
                      <span className="text-[#5F5F5A] tabular-nums">
                        {seoForm.metaDescription.length} chars
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={seoForm.metaDescription}
                      onChange={(e) =>
                        setSeoForm((p) => ({ ...p, metaDescription: e.target.value }))
                      }
                      className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                        Open Graph Title
                      </label>
                      <input
                        type="text"
                        value={seoForm.ogTitle}
                        onChange={(e) => setSeoForm((p) => ({ ...p, ogTitle: e.target.value }))}
                        className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                        Twitter Card Type
                      </label>
                      <select
                        value={seoForm.twitterCardType}
                        onChange={(e) =>
                          setSeoForm((p) => ({ ...p, twitterCardType: e.target.value }))
                        }
                        className="w-full border border-[#E3E3DD] px-3 py-2 bg-white"
                      >
                        <option value="summary_large_image">summary_large_image</option>
                        <option value="summary">summary</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                      Open Graph Description
                    </label>
                    <textarea
                      rows={2}
                      value={seoForm.ogDescription}
                      onChange={(e) =>
                        setSeoForm((p) => ({ ...p, ogDescription: e.target.value }))
                      }
                      placeholder="Leave blank to mirror Meta Description"
                      className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                      Open Graph Image URL
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={seoForm.ogImageUrl}
                        onChange={(e) => setSeoForm((p) => ({ ...p, ogImageUrl: e.target.value }))}
                        placeholder="/uploads/... or https://..."
                        className="flex-1 border border-[#E3E3DD] px-3 py-2 text-xs focus:outline-none focus:border-[#A97A1D]"
                      />
                      <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 border border-[#E3E3DD] bg-[#F6F6F3] text-xs uppercase tracking-[0.12em] text-[#141414] hover:border-[#A97A1D] cursor-pointer shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingSeoOg ? 'Uploading...' : 'Upload OG Image'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          disabled={uploadingSeoOg}
                          onChange={handleUploadSeoOgImage}
                        />
                      </label>
                    </div>
                    {seoForm.ogImageUrl && (
                      <div className="mt-2 w-44 h-24 border border-[#E3E3DD] bg-[#101010] overflow-hidden">
                        <ResilientImage
                          src={seoForm.ogImageUrl}
                          alt={`OG preview for ${seoForm.pagePath}`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={savingSeo}
                      className="px-6 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.18em] hover:bg-[#A97A1D] disabled:opacity-50 cursor-pointer"
                    >
                      {savingSeo ? 'Saving...' : 'Save Page SEO'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* ================= TAB 3: 301 / 302 REDIRECTS ================= */}
          {activeTab === 'redirects' && (
            <div className="space-y-6">
              <form
                onSubmit={handleCreateRedirect}
                className="bg-white border border-[#E3E3DD] p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
              >
                <div className="md:col-span-4">
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    From Path *
                  </label>
                  <input
                    type="text"
                    required
                    value={rFromPath}
                    onChange={(e) => setRFromPath(e.target.value)}
                    placeholder="/old-packages"
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    To Destination *
                  </label>
                  <input
                    type="text"
                    required
                    value={rToPath}
                    onChange={(e) => setRToPath(e.target.value)}
                    placeholder="/packages"
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Status
                  </label>
                  <select
                    value={rStatusCode}
                    onChange={(e) => setRStatusCode(Number(e.target.value) === 302 ? 302 : 301)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-xs bg-white"
                  >
                    <option value={301}>301 Permanent</option>
                    <option value={302}>302 Temporary</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={savingRedirect}
                    className="w-full py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] cursor-pointer"
                  >
                    {savingRedirect ? '...' : 'Add Rule'}
                  </button>
                </div>
              </form>

              <div className="bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
                {redirects.length === 0 ? (
                  <div className="p-10 text-center text-sm text-[#5F5F5A]">
                    No redirect rules configured yet. Add a 301 rule above to preserve SEO equity
                    when renaming URLs.
                  </div>
                ) : (
                  redirects.map((r) => (
                    <div
                      key={r.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 font-mono">
                        <span className="px-2 py-0.5 bg-[#F6F6F3] border border-[#E3E3DD] font-semibold">
                          {r.statusCode}
                        </span>
                        <span className="text-[#141414]">{r.fromPath}</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#A97A1D]" />
                        <span className="text-[#A97A1D]">{r.toPath}</span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[#5F5F5A] tabular-nums">{r.hitCount} hits</span>
                        <button
                          type="button"
                          onClick={() => handleToggleRedirect(r)}
                          className={`px-2.5 py-1 border cursor-pointer ${
                            r.isActive
                              ? 'border-[#A97A1D] text-[#A97A1D]'
                              : 'border-[#E3E3DD] text-[#5F5F5A]'
                          }`}
                        >
                          {r.isActive ? 'Active' : 'Paused'}
                        </button>
                        {confirmDeleteRedirectId === r.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteRedirect(r.id)}
                              className="px-2 py-1 bg-red-700 text-white cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRedirectId(null)}
                              className="px-2 py-1 border border-[#E3E3DD] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRedirectId(r.id)}
                            className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-red-700 cursor-pointer"
                            aria-label="Delete redirect"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ================= BLOG CREATE / EDIT MODAL ================= */}
      {postModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E3E3DD] w-full max-w-3xl max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 bg-[#101010] text-white flex items-center justify-between">
              <h2 className="font-serif-en text-xl">
                {editingPost ? 'Edit Journal Article' : 'Publish New Journal Article'}
              </h2>
              <button
                type="button"
                onClick={() => setPostModalOpen(false)}
                className="text-white/75 hover:text-[#E9B949] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePost} className="p-6 space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Title (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={bTitle}
                    onChange={(e) => setBTitle(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Title (Bengali / বাংলা)
                  </label>
                  <input
                    type="text"
                    value={bTitleBn}
                    onChange={(e) => setBTitleBn(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-bn focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    URL Slug (auto if blank)
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(editingPost)}
                    value={bSlug}
                    onChange={(e) => setBSlug(e.target.value)}
                    placeholder="sreemangal-wedding-tips"
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs disabled:bg-[#F6F6F3]"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Author Name
                  </label>
                  <input
                    type="text"
                    value={bAuthorName}
                    onChange={(e) => setBAuthorName(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Tags (comma separated)
                  </label>
                  <input
                    type="text"
                    value={bTagsStr}
                    onChange={(e) => setBTagsStr(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              {/* Cover Image Upload */}
              <div className="border border-[#E3E3DD] bg-[#F6F6F3] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs uppercase tracking-[0.14em] text-[#5F5F5A]">
                    Cover Image
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#101010] text-white text-xs uppercase tracking-wider cursor-pointer hover:bg-[#A97A1D]">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingCover ? 'Uploading...' : 'Upload Cover'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleUploadCover}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={bCoverImageUrl}
                  onChange={(e) => setBCoverImageUrl(e.target.value)}
                  className="w-full bg-white border border-[#E3E3DD] px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap gap-1.5">
                  {COVER_PRESETS.map((p) => (
                    <button
                      key={p.url}
                      type="button"
                      onClick={() => setBCoverImageUrl(p.url)}
                      className="text-[11px] px-2 py-1 bg-white border border-[#E3E3DD] hover:border-[#A97A1D] cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Short Excerpt *
                </label>
                <textarea
                  rows={2}
                  required
                  value={bExcerpt}
                  onChange={(e) => setBExcerpt(e.target.value)}
                  className="w-full border border-[#E3E3DD] px-3 py-2"
                />
              </div>

              {/* Editorial HTML Composer */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs uppercase tracking-[0.14em] text-[#5F5F5A]">
                    Article Body (HTML — Sanitized Server-Side)
                  </label>
                  <div className="flex flex-wrap gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => appendSnippet('<h2>Section Heading</h2>')}
                      className="px-2 py-1 border border-[#E3E3DD] hover:border-[#A97A1D] cursor-pointer"
                    >
                      + H2
                    </button>
                    <button
                      type="button"
                      onClick={() => appendSnippet('<p>Paragraph text...</p>')}
                      className="px-2 py-1 border border-[#E3E3DD] hover:border-[#A97A1D] cursor-pointer"
                    >
                      + Paragraph
                    </button>
                    <button
                      type="button"
                      onClick={() => appendSnippet('<blockquote>“Quote text...”</blockquote>')}
                      className="px-2 py-1 border border-[#E3E3DD] hover:border-[#A97A1D] cursor-pointer"
                    >
                      + Quote
                    </button>
                    <button
                      type="button"
                      onClick={() => appendSnippet('<ul>\n  <li><strong>Point:</strong> Detail</li>\n</ul>')}
                      className="px-2 py-1 border border-[#E3E3DD] hover:border-[#A97A1D] cursor-pointer"
                    >
                      + List
                    </button>
                  </div>
                </div>
                <textarea
                  rows={8}
                  required
                  value={bContentHtml}
                  onChange={(e) => setBContentHtml(e.target.value)}
                  className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs focus:outline-none focus:border-[#A97A1D]"
                />
              </div>

              {/* SEO Overrides */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-[#E3E3DD] pt-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    SEO Meta Title
                  </label>
                  <input
                    type="text"
                    value={bMetaTitle}
                    onChange={(e) => setBMetaTitle(e.target.value)}
                    placeholder="Defaults to article title"
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    SEO Meta Description
                  </label>
                  <input
                    type="text"
                    value={bMetaDesc}
                    onChange={(e) => setBMetaDesc(e.target.value)}
                    placeholder="Defaults to excerpt"
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={bIsPublished}
                  onChange={(e) => setBIsPublished(e.target.checked)}
                  className="accent-[#101010] w-4 h-4"
                />
                <span>Publish immediately to /journal and /sitemap.xml</span>
              </label>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  onClick={() => setPostModalOpen(false)}
                  className="px-5 py-2.5 border border-[#E3E3DD] text-xs uppercase tracking-[0.16em] text-[#5F5F5A] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPost}
                  className="px-6 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] disabled:opacity-50 cursor-pointer"
                >
                  {savingPost ? 'Saving...' : editingPost ? 'Update Article' : 'Publish Article'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
