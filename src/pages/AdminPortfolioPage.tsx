import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Edit3,
  Eye,
  EyeOff,
  Film,
  FolderPlus,
  GripVertical,
  Image as ImageIcon,
  Images,
  Layers,
  Plus,
  Sliders,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ResilientImage } from '../components/ResilientImage';
import { useAuth } from '../context/AuthContext';
import { MEDIA } from '../data/brand';
import type {
  CmsAlbum,
  CmsCategory,
  CmsHeroSlide,
  CmsMediaItem,
  CmsWatermarkSettings,
  WatermarkPosition,
} from '../types/cms';

type PortfolioTab = 'albums' | 'categories' | 'gallery' | 'hero-watermark';

const BATCH_SIZE = 6;

export function AdminPortfolioPage() {
  const { authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<PortfolioTab>('albums');
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Core CMS state
  const [categories, setCategories] = useState<CmsCategory[]>([]);
  const [albums, setAlbums] = useState<CmsAlbum[]>([]);
  const [heroSlides, setHeroSlides] = useState<CmsHeroSlide[]>([]);
  const [watermark, setWatermark] = useState<CmsWatermarkSettings>({
    enabled: false,
    mode: 'text',
    text: 'PK Photography',
    logoUrl: '',
    position: 'bottom-right',
    opacity: 0.45,
  });
  const [loading, setLoading] = useState(true);

  // Selected Album for Tab 3 (Gallery Manager)
  const [selectedAlbumId, setSelectedAlbumId] = useState<number | null>(null);
  const [albumMedia, setAlbumMedia] = useState<CmsMediaItem[]>([]);
  const [albumCoverId, setAlbumCoverId] = useState<number | null>(null);
  const [loadingMedia, setLoadingMedia] = useState(false);

  // Bulk Upload State
  const [applyWatermarkOnUpload, setApplyWatermarkOnUpload] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ done: 0, total: 0 });
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Drag-and-drop Media Sorting State
  const [dragMediaId, setDragMediaId] = useState<number | null>(null);
  const [dragOverMediaId, setDragOverMediaId] = useState<number | null>(null);

  // Album Create/Edit Modal State
  const [albumModalOpen, setAlbumModalOpen] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<CmsAlbum | null>(null);
  const [albumForm, setAlbumForm] = useState({
    title: '',
    titleBn: '',
    categoryId: '',
    eventDate: '',
    location: '',
    description: '',
    isFeatured: false,
    isPublished: true,
  });

  // Category Form State
  const [editingCategory, setEditingCategory] = useState<CmsCategory | null>(null);
  const [catForm, setCatForm] = useState({
    name: '',
    nameBn: '',
    parentId: '',
    type: 'photo' as 'photo' | 'film',
    description: '',
    sortOrder: 0,
  });

  // Edit Media Alt/EXIF Modal State
  const [editingMedia, setEditingMedia] = useState<CmsMediaItem | null>(null);
  const [mediaForm, setMediaForm] = useState({
    title: '',
    altText: '',
    description: '',
    camera: '',
    lens: '',
    aperture: '',
    shutter: '',
    iso: '',
  });

  // Add Video Form State (inside Gallery Manager)
  const [showVideoForm, setShowVideoForm] = useState(false);
  const [videoForm, setVideoForm] = useState({
    title: '',
    videoEmbedUrl: '',
    posterUrl: '',
    description: '',
  });

  // Hero Slide Creation Form State
  const [heroForm, setHeroForm] = useState({
    imageUrl: '',
    subtitle: 'WEDDING PHOTOGRAPHY & CINEMATOGRAPHY - BANGLADESH',
    title: 'Others Capture Images, We Capture Emotions',
    ctaText: 'Book Your date — 01617-666229',
    ctaLink: 'tel:01617666229',
  });
  const [heroUploadFile, setHeroUploadFile] = useState<File | null>(null);
  const [editingSlide, setEditingSlide] = useState<CmsHeroSlide | null>(null);

  const showToast = useCallback((kind: 'ok' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [catRes, albRes, slideRes, wmRes] = await Promise.all([
        fetch('/api/categories').then((r) => r.json()),
        authFetch('/api/admin/albums').then((r) => r.json()),
        authFetch('/api/admin/hero-slides').then((r) => r.json()),
        authFetch('/api/admin/watermark-settings').then((r) => r.json()),
      ]);
      if (Array.isArray(catRes?.categories)) setCategories(catRes.categories);
      if (Array.isArray(albRes?.albums)) {
        setAlbums(albRes.albums);
        setSelectedAlbumId((prev) => prev ?? albRes.albums[0]?.id ?? null);
      }
      if (Array.isArray(slideRes?.slides)) setHeroSlides(slideRes.slides);
      if (wmRes?.settings) {
        setWatermark(wmRes.settings);
        setApplyWatermarkOnUpload(Boolean(wmRes.settings.enabled));
      }
    } catch {
      showToast('error', 'Failed to load Portfolio CMS data.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadAlbumMedia = useCallback(
    async (albumId: number) => {
      setLoadingMedia(true);
      try {
        const res = await authFetch(`/api/admin/albums/${albumId}`);
        const data = await res.json();
        if (res.ok) {
          setAlbumMedia(Array.isArray(data.mediaItems) ? data.mediaItems : []);
          setAlbumCoverId(data.album?.coverImageId ?? null);
        }
      } catch {
        showToast('error', 'Could not load album media.');
      } finally {
        setLoadingMedia(false);
      }
    },
    [authFetch, showToast]
  );

  useEffect(() => {
    if (activeTab === 'gallery' && selectedAlbumId) {
      loadAlbumMedia(selectedAlbumId);
    }
  }, [activeTab, selectedAlbumId, loadAlbumMedia]);

  // Hierarchical category label helper
  const categoryOptions = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    return categories.map((cat) => {
      const chain: string[] = [cat.name];
      let parentId = cat.parentId;
      let guard = 0;
      while (parentId && guard < 5) {
        const p = byId.get(parentId);
        if (!p) break;
        chain.unshift(p.name);
        parentId = p.parentId;
        guard += 1;
      }
      return {
        ...cat,
        pathLabel: chain.join(' › '),
        depth: chain.length - 1,
      };
    });
  }, [categories]);

  /* ---------------- ALBUM ACTIONS ---------------- */
  const openCreateAlbumModal = () => {
    setEditingAlbum(null);
    setAlbumForm({
      title: '',
      titleBn: '',
      categoryId: categories[0]?.id ? String(categories[0].id) : '',
      eventDate: '',
      location: 'Sreemangal, Moulvibazar',
      description: '',
      isFeatured: false,
      isPublished: true,
    });
    setAlbumModalOpen(true);
  };

  const openEditAlbumModal = (album: CmsAlbum) => {
    setEditingAlbum(album);
    setAlbumForm({
      title: album.title,
      titleBn: album.titleBn || '',
      categoryId: album.categoryId ? String(album.categoryId) : '',
      eventDate: album.eventDate || '',
      location: album.location || '',
      description: album.description || '',
      isFeatured: album.isFeatured,
      isPublished: album.isPublished,
    });
    setAlbumModalOpen(true);
  };

  const handleSaveAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: albumForm.title,
      titleBn: albumForm.titleBn,
      categoryId: albumForm.categoryId ? Number(albumForm.categoryId) : null,
      eventDate: albumForm.eventDate,
      location: albumForm.location,
      description: albumForm.description,
      isFeatured: albumForm.isFeatured,
      isPublished: albumForm.isPublished,
    };

    const url = editingAlbum ? `/api/admin/albums/${editingAlbum.id}` : '/api/admin/albums';
    const method = editingAlbum ? 'PUT' : 'POST';
    const res = await authFetch(url, { method, body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data?.error || 'Could not save album.');
      return;
    }
    setAlbumModalOpen(false);
    showToast('ok', editingAlbum ? 'Album updated.' : 'Album created.');
    await loadAll();
    if (!editingAlbum && data?.id) {
      setSelectedAlbumId(Number(data.id));
    }
  };

  const toggleAlbumFlag = async (album: CmsAlbum, field: 'isFeatured' | 'isPublished') => {
    const nextVal = !album[field];
    const res = await authFetch(`/api/admin/albums/${album.id}`, {
      method: 'PUT',
      body: JSON.stringify({ [field]: nextVal }),
    });
    if (res.ok) {
      setAlbums((prev) =>
        prev.map((a) => (a.id === album.id ? { ...a, [field]: nextVal } : a))
      );
      showToast(
        'ok',
        field === 'isFeatured'
          ? nextVal
            ? 'Album added to Homepage Featured Stories.'
            : 'Album removed from Homepage Featured Stories.'
          : nextVal
          ? 'Album published.'
          : 'Album set to draft.'
      );
    }
  };

  const handleDeleteAlbum = async (album: CmsAlbum) => {
    const res = await authFetch(`/api/admin/albums/${album.id}`, { method: 'DELETE' });
    if (res.ok) {
      setAlbums((prev) => prev.filter((a) => a.id !== album.id));
      if (selectedAlbumId === album.id) {
        setSelectedAlbumId(null);
        setAlbumMedia([]);
      }
      showToast('ok', `Deleted "${album.title}" and cleaned up uploaded media.`);
    } else {
      showToast('error', 'Could not delete album.');
    }
  };

  const moveAlbumOrder = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= albums.length) return;
    const reordered = [...albums];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setAlbums(reordered);
    await authFetch('/api/admin/albums/reorder', {
      method: 'POST',
      body: JSON.stringify({
        items: reordered.map((a, idx) => ({ id: a.id, sort_order: idx + 1 })),
      }),
    });
    showToast('ok', 'Album display order saved.');
  };

  /* ---------------- CATEGORY ACTIONS ---------------- */
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: catForm.name,
      nameBn: catForm.nameBn,
      parentId: catForm.parentId ? Number(catForm.parentId) : null,
      type: catForm.type,
      description: catForm.description,
      sortOrder: Number(catForm.sortOrder) || 0,
      isActive: true,
    };
    const url = editingCategory
      ? `/api/admin/categories/${editingCategory.id}`
      : '/api/admin/categories';
    const method = editingCategory ? 'PUT' : 'POST';
    const res = await authFetch(url, { method, body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data?.error || 'Could not save category.');
      return;
    }
    setEditingCategory(null);
    setCatForm({
      name: '',
      nameBn: '',
      parentId: '',
      type: 'photo',
      description: '',
      sortOrder: categories.length + 1,
    });
    showToast('ok', editingCategory ? 'Category updated.' : 'Category created.');
    await loadAll();
  };

  const handleDeleteCategory = async (cat: CmsCategory) => {
    const res = await authFetch(`/api/admin/categories/${cat.id}`, { method: 'DELETE' });
    if (res.ok) {
      showToast('ok', `Deleted category "${cat.name}".`);
      await loadAll();
    } else {
      showToast('error', 'Failed to delete category.');
    }
  };

  /* ---------------- BULK UPLOAD & DRAG-DROP GALLERY ---------------- */
  const handleBulkFiles = async (fileList: FileList | File[]) => {
    if (!selectedAlbumId) {
      showToast('error', 'Please select or create an album first.');
      return;
    }
    const files = Array.from(fileList).slice(0, 100);
    if (files.length === 0) return;

    setUploading(true);
    setUploadProgress({ done: 0, total: files.length });

    let uploadedTotal = 0;
    let hadError = false;

    for (let i = 0; i < files.length; i += BATCH_SIZE) {
      const batch = files.slice(i, i + BATCH_SIZE);
      const formData = new FormData();
      formData.append('applyWatermark', String(applyWatermarkOnUpload));
      for (const file of batch) {
        formData.append('files', file);
      }

      try {
        const res = await authFetch(`/api/admin/albums/${selectedAlbumId}/upload`, {
          method: 'POST',
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          hadError = true;
          showToast('error', data?.error || 'Some files failed to upload.');
        } else {
          uploadedTotal += Number(data.uploadedCount || batch.length);
        }
      } catch {
        hadError = true;
        showToast('error', 'Upload batch failed due to network error.');
      }

      setUploadProgress({ done: Math.min(files.length, i + batch.length), total: files.length });
    }

    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';

    await loadAlbumMedia(selectedAlbumId);
    await loadAll();

    if (uploadedTotal > 0 && !hadError) {
      showToast(
        'ok',
        `Uploaded & optimized ${uploadedTotal} ${uploadedTotal === 1 ? 'photo' : 'photos'} into WebP.`
      );
    }
  };

  const persistMediaOrder = async (ordered: CmsMediaItem[]) => {
    setAlbumMedia(ordered);
    const res = await authFetch('/api/admin/media/reorder', {
      method: 'POST',
      body: JSON.stringify({
        items: ordered.map((item, idx) => ({ id: item.id, sort_order: idx + 1 })),
      }),
    });
    if (res.ok) {
      showToast('ok', 'Photo order saved.');
    }
  };

  const handleMediaDrop = async (targetId: number) => {
    if (dragMediaId === null || dragMediaId === targetId) {
      setDragMediaId(null);
      setDragOverMediaId(null);
      return;
    }
    const fromIndex = albumMedia.findIndex((m) => m.id === dragMediaId);
    const toIndex = albumMedia.findIndex((m) => m.id === targetId);
    if (fromIndex < 0 || toIndex < 0) return;

    const next = [...albumMedia];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setDragMediaId(null);
    setDragOverMediaId(null);
    await persistMediaOrder(next);
  };

  const handleSetCover = async (mediaItemId: number) => {
    if (!selectedAlbumId) return;
    const res = await authFetch(`/api/admin/albums/${selectedAlbumId}/set-cover`, {
      method: 'POST',
      body: JSON.stringify({ media_item_id: mediaItemId }),
    });
    if (res.ok) {
      setAlbumCoverId(mediaItemId);
      await loadAll();
      showToast('ok', 'Album cover image updated.');
    }
  };

  const handleDeleteMedia = async (mediaId: number) => {
    const res = await authFetch(`/api/admin/media/${mediaId}`, { method: 'DELETE' });
    if (res.ok) {
      setAlbumMedia((prev) => prev.filter((m) => m.id !== mediaId));
      await loadAll();
      showToast('ok', 'Media item deleted from database and disk.');
    }
  };

  const openEditMediaModal = (item: CmsMediaItem) => {
    setEditingMedia(item);
    setMediaForm({
      title: item.title || '',
      altText: item.altText || '',
      description: item.description || '',
      camera: item.exif?.camera || '',
      lens: item.exif?.lens || '',
      aperture: item.exif?.aperture || '',
      shutter: item.exif?.shutter || '',
      iso: item.exif?.iso || '',
    });
  };

  const handleSaveMediaMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMedia) return;
    const exif: Record<string, string> = {};
    if (mediaForm.camera.trim()) exif.camera = mediaForm.camera.trim();
    if (mediaForm.lens.trim()) exif.lens = mediaForm.lens.trim();
    if (mediaForm.aperture.trim()) exif.aperture = mediaForm.aperture.trim();
    if (mediaForm.shutter.trim()) exif.shutter = mediaForm.shutter.trim();
    if (mediaForm.iso.trim()) exif.iso = mediaForm.iso.trim();

    const res = await authFetch(`/api/admin/media/${editingMedia.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        title: mediaForm.title,
        alt_text: mediaForm.altText,
        description: mediaForm.description,
        exif_json: Object.keys(exif).length > 0 ? exif : null,
      }),
    });
    const data = await res.json();
    if (res.ok && data.mediaItem) {
      setAlbumMedia((prev) =>
        prev.map((m) => (m.id === editingMedia.id ? data.mediaItem : m))
      );
      setEditingMedia(null);
      showToast('ok', 'Photo metadata & EXIF updated.');
    } else {
      showToast('error', data?.error || 'Could not update photo details.');
    }
  };

  const handleAddVideoItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAlbumId) return;
    const res = await authFetch(`/api/admin/albums/${selectedAlbumId}/video`, {
      method: 'POST',
      body: JSON.stringify(videoForm),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data?.error || 'Could not add film link.');
      return;
    }
    setVideoForm({ title: '', videoEmbedUrl: '', posterUrl: '', description: '' });
    setShowVideoForm(false);
    await loadAlbumMedia(selectedAlbumId);
    await loadAll();
    showToast('ok', 'Film added to album.');
  };

  /* ---------------- HERO SLIDER & WATERMARK ACTIONS ---------------- */
  const handleAddHeroSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    let res: Response;
    if (heroUploadFile) {
      const fd = new FormData();
      fd.append('file', heroUploadFile);
      fd.append('subtitle', heroForm.subtitle);
      fd.append('title', heroForm.title);
      fd.append('ctaText', heroForm.ctaText);
      fd.append('ctaLink', heroForm.ctaLink);
      res = await authFetch('/api/admin/hero-slides', { method: 'POST', body: fd });
    } else {
      res = await authFetch('/api/admin/hero-slides', {
        method: 'POST',
        body: JSON.stringify(heroForm),
      });
    }
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data?.error || 'Could not add hero slide.');
      return;
    }
    setHeroUploadFile(null);
    setHeroForm((prev) => ({ ...prev, imageUrl: '' }));
    await loadAll();
    showToast('ok', 'Hero slide added to homepage carousel.');
  };

  const handleUpdateHeroSlide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlide) return;
    const res = await authFetch(`/api/admin/hero-slides/${editingSlide.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        imageUrl: editingSlide.imageUrl,
        subtitle: editingSlide.subtitle,
        title: editingSlide.title,
        ctaText: editingSlide.ctaText,
        ctaLink: editingSlide.ctaLink,
        isActive: editingSlide.isActive,
      }),
    });
    if (res.ok) {
      setEditingSlide(null);
      await loadAll();
      showToast('ok', 'Hero slide updated.');
    }
  };

  const toggleHeroSlideActive = async (slide: CmsHeroSlide) => {
    const res = await authFetch(`/api/admin/hero-slides/${slide.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isActive: !slide.isActive }),
    });
    if (res.ok) {
      setHeroSlides((prev) =>
        prev.map((s) => (s.id === slide.id ? { ...s, isActive: !s.isActive } : s))
      );
      showToast('ok', !slide.isActive ? 'Slide activated.' : 'Slide hidden from homepage.');
    }
  };

  const moveHeroSlide = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= heroSlides.length) return;
    const next = [...heroSlides];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setHeroSlides(next);
    await authFetch('/api/admin/hero-slides/reorder', {
      method: 'POST',
      body: JSON.stringify({
        items: next.map((s, idx) => ({ id: s.id, sort_order: idx + 1 })),
      }),
    });
    showToast('ok', 'Hero slider order updated.');
  };

  const deleteHeroSlide = async (id: number) => {
    const res = await authFetch(`/api/admin/hero-slides/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setHeroSlides((prev) => prev.filter((s) => s.id !== id));
      showToast('ok', 'Hero slide deleted.');
    }
  };

  const handleSaveWatermark = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/watermark-settings', {
      method: 'PUT',
      body: JSON.stringify(watermark),
    });
    const data = await res.json();
    if (res.ok && data.settings) {
      setWatermark(data.settings);
      setApplyWatermarkOnUpload(Boolean(data.settings.enabled));
      showToast('ok', 'Watermark settings saved.');
    } else {
      showToast('error', data?.error || 'Could not save watermark settings.');
    }
  };

  const handleWatermarkLogoUpload = async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await authFetch('/api/admin/watermark-logo', {
      method: 'POST',
      body: fd,
    });
    const data = await res.json();
    if (res.ok && data.settings) {
      setWatermark(data.settings);
      showToast('ok', 'Watermark PNG logo uploaded.');
    } else {
      showToast('error', data?.error || 'Logo upload failed.');
    }
  };

  const selectedAlbum = albums.find((a) => a.id === selectedAlbumId) || null;

  const watermarkPositionClasses: Record<WatermarkPosition, string> = {
    'bottom-right': 'bottom-4 right-5 text-right',
    'bottom-left': 'bottom-4 left-5 text-left',
    'top-right': 'top-4 right-5 text-right',
    center: 'inset-0 flex items-center justify-center text-center',
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">PORTFOLIO CMS</p>
          <h1 className="font-serif-en text-3xl text-[#141414]">Portfolio &amp; Galleries</h1>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={openCreateAlbumModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#101010] text-[#E9B949] text-sm font-medium hover:bg-[#A97A1D] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Album
          </button>
        </div>
      </div>

      {/* Inline Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`px-4 py-3 text-sm border flex items-center justify-between ${
            toast.kind === 'ok'
              ? 'bg-white border-[#141414] text-[#141414]'
              : 'bg-white border-[#A97A1D] text-[#A97A1D]'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs underline ml-4 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4 Workspace Tabs */}
      <div
        className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E3E3DD]"
        role="tablist"
      >
        {(
          [
            { id: 'albums', label: 'Albums', icon: Images },
            { id: 'categories', label: 'Categories', icon: Layers },
            { id: 'gallery', label: 'Bulk Upload & Gallery', icon: Upload },
            { id: 'hero-watermark', label: 'Hero Slider & Watermark', icon: Sliders },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#101010] text-[#E9B949]'
                  : 'text-[#5F5F5A] hover:text-[#141414]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-sm text-[#5F5F5A]">
          Loading Portfolio &amp; Gallery CMS...
        </div>
      ) : (
        <>
          {/* ==================== TAB 1: ALBUMS ==================== */}
          {activeTab === 'albums' && (
            <div className="space-y-4">
              {albums.length === 0 ? (
                <div className="bg-white border border-[#E3E3DD] p-12 text-center space-y-3">
                  <p className="font-serif-en text-2xl text-[#141414]">No Albums Yet</p>
                  <p className="text-sm text-[#5F5F5A]">
                    Create your first wedding story or outdoor gallery album.
                  </p>
                  <button
                    type="button"
                    onClick={openCreateAlbumModal}
                    className="px-5 py-2.5 bg-[#101010] text-[#E9B949] text-sm font-medium cursor-pointer"
                  >
                    Create Album
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {albums.map((album, idx) => (
                    <article
                      key={album.id}
                      className="bg-white border border-[#E3E3DD] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-5"
                    >
                      {/* Cover Thumbnail */}
                      <div className="w-full lg:w-44 aspect-[4/3] shrink-0 bg-[#141414] overflow-hidden border border-[#E3E3DD]">
                        <ResilientImage
                          src={album.coverThumbUrl || album.coverMediumUrl || ''}
                          alt={album.title}
                          fallbackTitle={album.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      {/* Metadata */}
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A]">
                          <span className="text-[#A97A1D] font-medium">{album.categoryName}</span>
                          <span>·</span>
                          <span className="uppercase">{album.categoryType}</span>
                          <span>·</span>
                          <span className="tabular-nums">{album.mediaCount} items</span>
                          <span>·</span>
                          <span className="tabular-nums">{album.viewCount} views</span>
                        </div>
                        <h2 className="font-serif-en text-xl text-[#141414] truncate">
                          {album.title}
                        </h2>
                        {album.titleBn && (
                          <p className="font-bn text-sm text-[#5F5F5A] truncate">{album.titleBn}</p>
                        )}
                        <p className="text-xs text-[#5F5F5A]">
                          {album.location || 'Bangladesh'}
                          {album.eventDate ? ` · ${album.eventDate}` : ''}
                        </p>
                      </div>

                      {/* Controls */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleAlbumFlag(album, 'isFeatured')}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                            album.isFeatured
                              ? 'bg-[#101010] border-[#101010] text-[#E9B949]'
                              : 'bg-white border-[#E3E3DD] text-[#5F5F5A] hover:border-[#141414]'
                          }`}
                          title="Toggle Featured on Homepage"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${album.isFeatured ? 'fill-[#E9B949]' : ''}`}
                          />
                          {album.isFeatured ? 'Featured' : 'Feature'}
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleAlbumFlag(album, 'isPublished')}
                          className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                            album.isPublished
                              ? 'bg-[#F6F6F3] border-[#141414] text-[#141414]'
                              : 'bg-white border-[#E3E3DD] text-[#5F5F5A]'
                          }`}
                        >
                          {album.isPublished ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                          {album.isPublished ? 'Published' : 'Draft'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAlbumId(album.id);
                            setActiveTab('gallery');
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#E9B949] text-[#141414] text-xs font-semibold hover:bg-[#141414] hover:text-white transition-colors cursor-pointer"
                        >
                          <Images className="w-3.5 h-3.5" />
                          Manage Photos
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditAlbumModal(album)}
                          aria-label={`Edit ${album.title}`}
                          className="p-2 border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => moveAlbumOrder(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move album up"
                          className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveAlbumOrder(idx, 1)}
                          disabled={idx === albums.length - 1}
                          aria-label="Move album down"
                          className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteAlbum(album)}
                          aria-label={`Delete ${album.title}`}
                          className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== TAB 2: CATEGORIES ==================== */}
          {activeTab === 'categories' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Create / Edit Category Form */}
              <form
                onSubmit={handleSaveCategory}
                className="lg:col-span-5 bg-white border border-[#E3E3DD] p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
                  <h2 className="font-serif-en text-xl text-[#141414]">
                    {editingCategory ? `Edit: ${editingCategory.name}` : 'Add Category / Sub-Category'}
                  </h2>
                  {editingCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategory(null);
                        setCatForm({
                          name: '',
                          nameBn: '',
                          parentId: '',
                          type: 'photo',
                          description: '',
                          sortOrder: categories.length + 1,
                        });
                      }}
                      className="text-xs text-[#A97A1D] cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#141414]">Category Name (English) *</span>
                  <input
                    type="text"
                    required
                    value={catForm.name}
                    onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Mehendi Night or Destination Pre-Wedding"
                    className="w-full px-3 py-2 border border-[#E3E3DD] text-sm focus:outline-none focus:border-[#A97A1D]"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#141414]">
                    Category Name (Bengali / বাংলা)
                  </span>
                  <input
                    type="text"
                    value={catForm.nameBn}
                    onChange={(e) => setCatForm((p) => ({ ...p, nameBn: e.target.value }))}
                    placeholder="যেমন: মেহেদী সন্ধ্যা"
                    className="w-full px-3 py-2 border border-[#E3E3DD] text-sm font-bn focus:outline-none focus:border-[#A97A1D]"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#141414]">Media Type</span>
                    <select
                      value={catForm.type}
                      onChange={(e) =>
                        setCatForm((p) => ({
                          ...p,
                          type: e.target.value === 'film' ? 'film' : 'photo',
                        }))
                      }
                      className="w-full px-3 py-2 border border-[#E3E3DD] text-sm bg-white focus:outline-none focus:border-[#A97A1D]"
                    >
                      <option value="photo">Photo</option>
                      <option value="film">Film</option>
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#141414]">Sort Order</span>
                    <input
                      type="number"
                      value={catForm.sortOrder}
                      onChange={(e) =>
                        setCatForm((p) => ({ ...p, sortOrder: Number(e.target.value) }))
                      }
                      className="w-full px-3 py-2 border border-[#E3E3DD] text-sm tabular-nums focus:outline-none focus:border-[#A97A1D]"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#141414]">
                    Parent Category (leave empty for top-level)
                  </span>
                  <select
                    value={catForm.parentId}
                    onChange={(e) => setCatForm((p) => ({ ...p, parentId: e.target.value }))}
                    className="w-full px-3 py-2 border border-[#E3E3DD] text-sm bg-white focus:outline-none focus:border-[#A97A1D]"
                  >
                    <option value="">None (Top-Level Category)</option>
                    {categoryOptions
                      .filter((c) => !editingCategory || c.id !== editingCategory.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.pathLabel} ({c.type})
                        </option>
                      ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#141414]">Description</span>
                  <textarea
                    rows={3}
                    value={catForm.description}
                    onChange={(e) => setCatForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Short editorial description shown in portfolio filters"
                    className="w-full px-3 py-2 border border-[#E3E3DD] text-sm focus:outline-none focus:border-[#A97A1D]"
                  />
                </label>

                <button
                  type="submit"
                  className="w-full py-2.5 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4" />
                  {editingCategory ? 'Update Category' : 'Create Category'}
                </button>
              </form>

              {/* Category Tree Table */}
              <div className="lg:col-span-7 bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
                <div className="px-5 py-3.5 bg-[#F6F6F3] flex items-center justify-between text-xs text-[#5F5F5A]">
                  <span>Category Hierarchy ({categories.length})</span>
                  <span>Unlimited Sub-Categories Supported</span>
                </div>
                {categoryOptions.map((cat) => (
                  <div
                    key={cat.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4"
                    style={{ paddingLeft: `${20 + cat.depth * 24}px` }}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm text-[#141414]">
                          {cat.depth > 0 ? '↳ ' : ''}
                          {cat.name}
                        </span>
                        {cat.nameBn && (
                          <span className="font-bn text-xs text-[#5F5F5A]">({cat.nameBn})</span>
                        )}
                      </div>
                      <p className="text-xs text-[#5F5F5A] mt-0.5">
                        {cat.type === 'film' ? 'Film' : 'Photo'} · /{cat.slug} ·{' '}
                        <span className="tabular-nums">{cat.albumCount || 0} albums</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCategory(cat);
                          setCatForm({
                            name: cat.name,
                            nameBn: cat.nameBn,
                            parentId: cat.parentId ? String(cat.parentId) : '',
                            type: cat.type,
                            description: cat.description,
                            sortOrder: cat.sortOrder,
                          });
                        }}
                        className="p-2 border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                        aria-label={`Edit ${cat.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat)}
                        className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                        aria-label={`Delete ${cat.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ==================== TAB 3: BULK UPLOAD & DRAG-DROP GALLERY ==================== */}
          {activeTab === 'gallery' && (
            <div className="space-y-6">
              {/* Album Selector Bar */}
              <div className="bg-white border border-[#E3E3DD] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <label className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
                  <span className="text-xs font-semibold tracking-wider text-[#5F5F5A] whitespace-nowrap">
                    ACTIVE ALBUM
                  </span>
                  <select
                    value={selectedAlbumId ?? ''}
                    onChange={(e) => setSelectedAlbumId(Number(e.target.value) || null)}
                    className="flex-1 max-w-md px-3.5 py-2 border border-[#E3E3DD] text-sm font-medium text-[#141414] bg-[#F6F6F3] focus:outline-none focus:border-[#A97A1D]"
                  >
                    {albums.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} ({a.mediaCount} items)
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex flex-wrap items-center gap-4">
                  {/* Apply Watermark Toggle */}
                  <label className="inline-flex items-center gap-2.5 text-sm text-[#141414] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={applyWatermarkOnUpload}
                      onChange={(e) => setApplyWatermarkOnUpload(e.target.checked)}
                      className="w-4 h-4 accent-[#A97A1D]"
                    />
                    <span>Apply Watermark on Upload</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowVideoForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#E3E3DD] text-xs font-medium text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5" />
                    Add Video Film
                  </button>
                </div>
              </div>

              {/* Optional Add Video Form */}
              {showVideoForm && selectedAlbum && (
                <form
                  onSubmit={handleAddVideoItem}
                  className="bg-white border border-[#A97A1D] p-5 grid grid-cols-1 sm:grid-cols-2 gap-4"
                >
                  <div className="sm:col-span-2 flex items-center justify-between">
                    <h3 className="font-serif-en text-lg text-[#141414]">
                      Add YouTube or Vimeo Film to {selectedAlbum.title}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowVideoForm(false)}
                      className="text-xs text-[#5F5F5A] cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Film Title (e.g. Official 4K Reception Trailer)"
                    value={videoForm.title}
                    onChange={(e) => setVideoForm((p) => ({ ...p, title: e.target.value }))}
                    className="px-3 py-2 border border-[#E3E3DD] text-sm"
                  />
                  <input
                    type="url"
                    required
                    placeholder="https://youtube.com/watch?v=... or Vimeo link"
                    value={videoForm.videoEmbedUrl}
                    onChange={(e) =>
                      setVideoForm((p) => ({ ...p, videoEmbedUrl: e.target.value }))
                    }
                    className="px-3 py-2 border border-[#E3E3DD] text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Optional Poster Image URL (defaults to wedding frame)"
                    value={videoForm.posterUrl}
                    onChange={(e) => setVideoForm((p) => ({ ...p, posterUrl: e.target.value }))}
                    className="px-3 py-2 border border-[#E3E3DD] text-sm"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white cursor-pointer"
                  >
                    Save Film to Album
                  </button>
                </form>
              )}

              {/* Multi-File Dropzone (50–100 Photos, Batched WebP Pipeline) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFiles(true);
                }}
                onDragLeave={() => setIsDraggingFiles(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFiles(false);
                  if (e.dataTransfer.files?.length) {
                    handleBulkFiles(e.dataTransfer.files);
                  }
                }}
                className={`border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
                  isDraggingFiles
                    ? 'border-[#A97A1D] bg-[#F6F6F3]'
                    : 'border-[#E3E3DD] bg-white hover:border-[#A97A1D]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  onChange={(e) => {
                    if (e.target.files?.length) handleBulkFiles(e.target.files);
                  }}
                  className="hidden"
                />

                <Upload className="w-8 h-8 mx-auto text-[#A97A1D] mb-3" />
                <h2 className="font-serif-en text-2xl text-[#141414]">
                  Drop 50–100 Photos Here for Auto WebP Optimization
                </h2>
                <p className="text-sm text-[#5F5F5A] mt-1 max-w-xl mx-auto">
                  Images are uploaded in smart batches of {BATCH_SIZE} and converted into Thumbnail
                  (400px), Medium (1000px), and Large (1920px) WebP sizes
                  {applyWatermarkOnUpload ? ' with automatic watermark compositing.' : '.'}
                </p>

                <div className="mt-5">
                  <button
                    type="button"
                    disabled={uploading || !selectedAlbumId}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-6 py-2.5 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {uploading ? 'Processing Batches...' : 'Select Photos from Device'}
                  </button>
                </div>

                {uploading && uploadProgress.total > 0 && (
                  <div className="mt-6 max-w-md mx-auto space-y-2">
                    <div className="flex items-center justify-between text-xs text-[#141414] tabular-nums">
                      <span>
                        Uploading &amp; converting {uploadProgress.done} of {uploadProgress.total}
                      </span>
                      <span>
                        {Math.round((uploadProgress.done / uploadProgress.total) * 100)}%
                      </span>
                    </div>
                    <div className="h-2 bg-[#E3E3DD] overflow-hidden">
                      <div
                        className="h-full bg-[#A97A1D] transition-all duration-200"
                        style={{
                          width: `${Math.round(
                            (uploadProgress.done / uploadProgress.total) * 100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Drag-and-Drop Sortable Media Grid */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-[#5F5F5A]">
                  <span>
                    Drag and drop cards to reorder photos ({albumMedia.length} items in{' '}
                    {selectedAlbum?.title || 'album'})
                  </span>
                  <span>Order saves automatically</span>
                </div>

                {loadingMedia ? (
                  <div className="bg-white border border-[#E3E3DD] p-8 text-sm text-[#5F5F5A]">
                    Loading photos...
                  </div>
                ) : albumMedia.length === 0 ? (
                  <div className="bg-white border border-[#E3E3DD] p-10 text-center text-sm text-[#5F5F5A]">
                    This album has no photos yet. Drop images above to begin.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                    {albumMedia.map((item, idx) => {
                      const isCover = albumCoverId === item.id;
                      const isDragOver = dragOverMediaId === item.id && dragMediaId !== item.id;
                      return (
                        <div
                          key={item.id}
                          draggable
                          onDragStart={() => setDragMediaId(item.id)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            setDragOverMediaId(item.id);
                          }}
                          onDragLeave={() => setDragOverMediaId(null)}
                          onDrop={(e) => {
                            e.preventDefault();
                            handleMediaDrop(item.id);
                          }}
                          onDragEnd={() => {
                            setDragMediaId(null);
                            setDragOverMediaId(null);
                          }}
                          className={`bg-white border flex flex-col overflow-hidden transition-all ${
                            isDragOver
                              ? 'border-[#A97A1D] ring-2 ring-[#E9B949]/60'
                              : isCover
                              ? 'border-[#A97A1D]'
                              : 'border-[#E3E3DD]'
                          }`}
                        >
                          <div className="relative aspect-[4/3] bg-[#141414] overflow-hidden">
                            <ResilientImage
                              src={item.thumbUrl}
                              alt={item.altText || item.title}
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute top-2 left-2 flex items-center gap-1.5">
                              <span
                                className="px-2 py-1 bg-black/75 text-white text-[11px] inline-flex items-center gap-1 cursor-grab"
                                title="Drag to reorder"
                              >
                                <GripVertical className="w-3 h-3 text-[#E9B949]" />
                                <span className="tabular-nums">#{idx + 1}</span>
                              </span>
                              {isCover && (
                                <span className="px-2 py-1 bg-[#E9B949] text-[#141414] text-[11px] font-semibold">
                                  COVER
                                </span>
                              )}
                            </div>
                            {item.isWatermarked && (
                              <span className="absolute bottom-2 right-2 px-2 py-0.5 bg-black/75 text-white text-[10px]">
                                Watermarked
                              </span>
                            )}
                          </div>

                          <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between">
                            <div>
                              <p className="text-sm font-medium text-[#141414] truncate">
                                {item.title || item.originalFilename || `Photo #${item.id}`}
                              </p>
                              <p className="text-xs text-[#5F5F5A] truncate">
                                {item.exif?.camera
                                  ? `${item.exif.camera}${item.exif.lens ? ` · ${item.exif.lens}` : ''}`
                                  : item.type === 'video'
                                  ? 'Video Film Embed'
                                  : 'Click Edit to add Alt / EXIF'}
                              </p>
                            </div>

                            <div className="pt-2 border-t border-[#E3E3DD] flex items-center justify-between gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSetCover(item.id)}
                                disabled={isCover}
                                className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                                  isCover
                                    ? 'bg-[#F6F6F3] border-[#E3E3DD] text-[#A97A1D]'
                                    : 'border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D]'
                                }`}
                              >
                                {isCover ? 'Cover' : 'Set Cover'}
                              </button>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditMediaModal(item)}
                                  className="px-2.5 py-1.5 text-xs border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                                >
                                  Alt/EXIF
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMedia(item.id)}
                                  aria-label="Delete photo"
                                  className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== TAB 4: HERO SLIDER & WATERMARK SETTINGS ==================== */}
          {activeTab === 'hero-watermark' && (
            <div className="space-y-10">
              {/* Section A: Homepage Hero Slider */}
              <div className="space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h2 className="font-serif-en text-2xl text-[#141414]">Homepage Hero Slider</h2>
                    <p className="text-sm text-[#5F5F5A]">
                      Changes here immediately update the full-width carousel on the public Home
                      page.
                    </p>
                  </div>
                </div>

                {/* Add New Slide Form */}
                <form
                  onSubmit={handleAddHeroSlide}
                  className="bg-white border border-[#E3E3DD] p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
                >
                  <div className="md:col-span-2">
                    <h3 className="text-xs font-semibold tracking-wider text-[#A97A1D]">
                      ADD NEW HERO SLIDE
                    </h3>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#141414]">
                      Upload Slide Photo (WebP Auto-Optimized)
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      onChange={(e) => setHeroUploadFile(e.target.files?.[0] || null)}
                      className="w-full px-3 py-1.5 border border-[#E3E3DD] text-xs bg-[#F6F6F3]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#141414]">
                      Or Paste Existing Image Path / URL
                    </span>
                    <input
                      type="text"
                      value={heroForm.imageUrl}
                      onChange={(e) => setHeroForm((p) => ({ ...p, imageUrl: e.target.value }))}
                      placeholder="/uploads/media/... or https://..."
                      className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#141414]">Gold Subtitle</span>
                    <input
                      type="text"
                      value={heroForm.subtitle}
                      onChange={(e) => setHeroForm((p) => ({ ...p, subtitle: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#141414]">Headline Title</span>
                    <input
                      type="text"
                      value={heroForm.title}
                      onChange={(e) => setHeroForm((p) => ({ ...p, title: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#141414]">CTA Button Text</span>
                    <input
                      type="text"
                      value={heroForm.ctaText}
                      onChange={(e) => setHeroForm((p) => ({ ...p, ctaText: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#141414]">CTA Link</span>
                    <input
                      type="text"
                      value={heroForm.ctaLink}
                      onChange={(e) => setHeroForm((p) => ({ ...p, ctaLink: e.target.value }))}
                      className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                    />
                  </label>

                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      className="px-6 py-2.5 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white cursor-pointer"
                    >
                      Add Hero Slide
                    </button>
                  </div>
                </form>

                {/* Existing Slides List */}
                <div className="space-y-3">
                  {heroSlides.map((slide, idx) => (
                    <div
                      key={slide.id}
                      className="bg-white border border-[#E3E3DD] p-4 flex flex-col md:flex-row md:items-center gap-4"
                    >
                      <div className="w-full md:w-44 aspect-[16/9] shrink-0 bg-black overflow-hidden">
                        <ResilientImage
                          src={slide.imageUrl}
                          alt={slide.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <p className="text-[11px] tracking-wider text-[#A97A1D] font-medium truncate">
                          {slide.subtitle}
                        </p>
                        <p className="font-serif-en text-lg text-[#141414] truncate">
                          {slide.title}
                        </p>
                        <p className="text-xs text-[#5F5F5A] truncate">
                          CTA: {slide.ctaText} ({slide.ctaLink})
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleHeroSlideActive(slide)}
                          className={`px-3 py-1.5 text-xs font-medium border cursor-pointer ${
                            slide.isActive
                              ? 'bg-[#101010] border-[#101010] text-[#E9B949]'
                              : 'bg-white border-[#E3E3DD] text-[#5F5F5A]'
                          }`}
                        >
                          {slide.isActive ? 'Active' : 'Hidden'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingSlide(slide)}
                          className="p-2 border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] cursor-pointer"
                          aria-label="Edit slide"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveHeroSlide(idx, -1)}
                          disabled={idx === 0}
                          className="p-2 border border-[#E3E3DD] text-[#5F5F5A] disabled:opacity-35 cursor-pointer"
                          aria-label="Move slide up"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveHeroSlide(idx, 1)}
                          disabled={idx === heroSlides.length - 1}
                          className="p-2 border border-[#E3E3DD] text-[#5F5F5A] disabled:opacity-35 cursor-pointer"
                          aria-label="Move slide down"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteHeroSlide(slide.id)}
                          className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                          aria-label="Delete slide"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Section B: Automatic Watermark Configuration + Live Preview Box */}
              <div className="pt-8 border-t border-[#E3E3DD] grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <form
                  onSubmit={handleSaveWatermark}
                  className="lg:col-span-6 bg-white border border-[#E3E3DD] p-6 space-y-5"
                >
                  <div>
                    <h2 className="font-serif-en text-2xl text-[#141414]">Watermark Settings</h2>
                    <p className="text-xs text-[#5F5F5A] mt-1">
                      Applied automatically onto Medium (1000px) &amp; Large (1920px) WebP outputs
                      when enabled during upload.
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 text-sm text-[#141414] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={watermark.enabled}
                      onChange={(e) =>
                        setWatermark((p) => ({ ...p, enabled: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#A97A1D]"
                    />
                    <span>Enable Watermark by Default on Bulk Upload</span>
                  </label>

                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[#141414]">Watermark Mode</span>
                    <div className="grid grid-cols-2 gap-2">
                      {(['text', 'logo'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setWatermark((p) => ({ ...p, mode: m }))}
                          className={`py-2 text-xs font-medium border cursor-pointer ${
                            watermark.mode === m
                              ? 'bg-[#101010] border-[#101010] text-[#E9B949]'
                              : 'bg-white border-[#E3E3DD] text-[#5F5F5A]'
                          }`}
                        >
                          {m === 'text' ? 'Typography Text' : 'PNG Logo Overlay'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {watermark.mode === 'text' ? (
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#141414]">Watermark Text</span>
                      <input
                        type="text"
                        value={watermark.text}
                        onChange={(e) => setWatermark((p) => ({ ...p, text: e.target.value }))}
                        placeholder="PK Photography"
                        className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                      />
                    </label>
                  ) : (
                    <div className="space-y-2">
                      <span className="text-xs font-medium text-[#141414] block">
                        Upload Transparent PNG Logo
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/webp"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleWatermarkLogoUpload(f);
                        }}
                        className="w-full px-3 py-2 border border-[#E3E3DD] text-xs bg-[#F6F6F3]"
                      />
                      {watermark.logoUrl && (
                        <p className="text-xs text-[#5F5F5A] truncate">
                          Active logo: {watermark.logoUrl}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#141414]">Position</span>
                      <select
                        value={watermark.position}
                        onChange={(e) =>
                          setWatermark((p) => ({
                            ...p,
                            position: e.target.value as WatermarkPosition,
                          }))
                        }
                        className="w-full px-3 py-2 border border-[#E3E3DD] text-sm bg-white"
                      >
                        <option value="bottom-right">Bottom Right</option>
                        <option value="bottom-left">Bottom Left</option>
                        <option value="top-right">Top Right</option>
                        <option value="center">Center</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-[#141414] flex justify-between">
                        <span>Opacity</span>
                        <span className="tabular-nums text-[#A97A1D]">
                          {Math.round(watermark.opacity * 100)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={watermark.opacity}
                        onChange={(e) =>
                          setWatermark((p) => ({ ...p, opacity: Number(e.target.value) }))
                        }
                        className="w-full accent-[#A97A1D] mt-2"
                      />
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white cursor-pointer"
                  >
                    Save Watermark Settings
                  </button>
                </form>

                {/* Live Watermark Preview Box */}
                <div className="lg:col-span-6 bg-white border border-[#E3E3DD] p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-serif-en text-xl text-[#141414]">Live Watermark Preview</h3>
                    <span className="text-xs text-[#5F5F5A]">{watermark.position}</span>
                  </div>
                  <div className="relative aspect-[16/10] bg-black overflow-hidden border border-[#E3E3DD]">
                    <ResilientImage
                      src={MEDIA.heroMandap}
                      alt="Watermark live preview"
                      className="w-full h-full object-cover"
                    />
                    <div
                      className={`absolute pointer-events-none select-none ${
                        watermarkPositionClasses[watermark.position]
                      }`}
                      style={{ opacity: watermark.opacity }}
                    >
                      {watermark.mode === 'logo' && watermark.logoUrl ? (
                        <img
                          src={watermark.logoUrl}
                          alt="Watermark logo preview"
                          className="max-h-14 max-w-[180px] object-contain drop-shadow"
                        />
                      ) : (
                        <span className="font-serif-en text-lg sm:text-2xl tracking-[0.12em] text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                          {watermark.text || 'PK Photography'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ==================== MODAL: CREATE / EDIT ALBUM ==================== */}
      {albumModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setAlbumModalOpen(false)}
        >
          <form
            onSubmit={handleSaveAlbum}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white border border-[#E3E3DD] p-6 sm:p-8 space-y-5 my-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
              <h2 className="font-serif-en text-2xl text-[#141414]">
                {editingAlbum ? 'Edit Album' : 'Create New Album'}
              </h2>
              <button
                type="button"
                onClick={() => setAlbumModalOpen(false)}
                className="text-[#5F5F5A] hover:text-[#141414] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">Album Title (English) *</span>
                <input
                  type="text"
                  required
                  value={albumForm.title}
                  onChange={(e) => setAlbumForm((p) => ({ ...p, title: e.target.value }))}
                  placeholder="e.g. Arnab & Diya Wedding Story"
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">
                  Album Title (Bengali / বাংলা)
                </span>
                <input
                  type="text"
                  value={albumForm.titleBn}
                  onChange={(e) => setAlbumForm((p) => ({ ...p, titleBn: e.target.value }))}
                  placeholder="অর্ণব ও দিয়া — বিবাহ গল্প"
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm font-bn"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">Category / Sub-Category</span>
                <select
                  value={albumForm.categoryId}
                  onChange={(e) => setAlbumForm((p) => ({ ...p, categoryId: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm bg-white"
                >
                  <option value="">Uncategorized</option>
                  {categoryOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.pathLabel} ({c.type})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">Event Date</span>
                <input
                  type="text"
                  value={albumForm.eventDate}
                  onChange={(e) => setAlbumForm((p) => ({ ...p, eventDate: e.target.value }))}
                  placeholder="e.g. December 2026"
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#141414]">Location</span>
              <input
                type="text"
                value={albumForm.location}
                onChange={(e) => setAlbumForm((p) => ({ ...p, location: e.target.value }))}
                placeholder="e.g. Grand Sultan Resort, Sreemangal"
                className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#141414]">Story Description</span>
              <textarea
                rows={3}
                value={albumForm.description}
                onChange={(e) => setAlbumForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
              />
            </label>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-[#141414] cursor-pointer">
                <input
                  type="checkbox"
                  checked={albumForm.isFeatured}
                  onChange={(e) => setAlbumForm((p) => ({ ...p, isFeatured: e.target.checked }))}
                  className="w-4 h-4 accent-[#A97A1D]"
                />
                <span>Featured on Homepage</span>
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-[#141414] cursor-pointer">
                <input
                  type="checkbox"
                  checked={albumForm.isPublished}
                  onChange={(e) => setAlbumForm((p) => ({ ...p, isPublished: e.target.checked }))}
                  className="w-4 h-4 accent-[#A97A1D]"
                />
                <span>Published</span>
              </label>
            </div>

            <div className="pt-4 border-t border-[#E3E3DD] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setAlbumModalOpen(false)}
                className="px-5 py-2 border border-[#E3E3DD] text-sm text-[#141414] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {editingAlbum ? 'Save Changes' : 'Create Album'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: EDIT MEDIA ALT / EXIF ==================== */}
      {editingMedia && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setEditingMedia(null)}
        >
          <form
            onSubmit={handleSaveMediaMeta}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#E3E3DD] p-6 sm:p-8 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
              <h2 className="font-serif-en text-xl text-[#141414] inline-flex items-center gap-2">
                <Camera className="w-5 h-5 text-[#A97A1D]" />
                Edit Photo Details &amp; EXIF
              </h2>
              <button
                type="button"
                onClick={() => setEditingMedia(null)}
                className="text-[#5F5F5A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#141414]">Title</span>
              <input
                type="text"
                value={mediaForm.title}
                onChange={(e) => setMediaForm((p) => ({ ...p, title: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#141414]">SEO Alt Text</span>
              <input
                type="text"
                value={mediaForm.altText}
                onChange={(e) => setMediaForm((p) => ({ ...p, altText: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#141414]">Caption / Description</span>
              <textarea
                rows={2}
                value={mediaForm.description}
                onChange={(e) => setMediaForm((p) => ({ ...p, description: e.target.value }))}
                className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
              />
            </label>

            <div className="pt-2 border-t border-[#E3E3DD] space-y-3">
              <p className="text-xs font-semibold tracking-wider text-[#A97A1D]">
                EXIF METADATA (OPTIONAL)
              </p>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Camera (e.g. Sony A7R V)"
                  value={mediaForm.camera}
                  onChange={(e) => setMediaForm((p) => ({ ...p, camera: e.target.value }))}
                  className="px-3 py-2 border border-[#E3E3DD] text-xs"
                />
                <input
                  type="text"
                  placeholder="Lens (e.g. 50mm f/1.2 GM)"
                  value={mediaForm.lens}
                  onChange={(e) => setMediaForm((p) => ({ ...p, lens: e.target.value }))}
                  className="px-3 py-2 border border-[#E3E3DD] text-xs"
                />
                <input
                  type="text"
                  placeholder="Aperture (e.g. f/1.4)"
                  value={mediaForm.aperture}
                  onChange={(e) => setMediaForm((p) => ({ ...p, aperture: e.target.value }))}
                  className="px-3 py-2 border border-[#E3E3DD] text-xs"
                />
                <input
                  type="text"
                  placeholder="Shutter (e.g. 1/250s)"
                  value={mediaForm.shutter}
                  onChange={(e) => setMediaForm((p) => ({ ...p, shutter: e.target.value }))}
                  className="px-3 py-2 border border-[#E3E3DD] text-xs"
                />
                <input
                  type="text"
                  placeholder="ISO (e.g. 400)"
                  value={mediaForm.iso}
                  onChange={(e) => setMediaForm((p) => ({ ...p, iso: e.target.value }))}
                  className="px-3 py-2 border border-[#E3E3DD] text-xs col-span-2"
                />
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingMedia(null)}
                className="px-4 py-2 border border-[#E3E3DD] text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white cursor-pointer"
              >
                Save Details
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: EDIT HERO SLIDE ==================== */}
      {editingSlide && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setEditingSlide(null)}
        >
          <form
            onSubmit={handleUpdateHeroSlide}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[#E3E3DD] p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
              <h2 className="font-serif-en text-xl text-[#141414]">Edit Hero Slide</h2>
              <button
                type="button"
                onClick={() => setEditingSlide(null)}
                className="text-[#5F5F5A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#141414]">Image URL</span>
              <input
                type="text"
                value={editingSlide.imageUrl}
                onChange={(e) =>
                  setEditingSlide((s) => (s ? { ...s, imageUrl: e.target.value } : null))
                }
                className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#141414]">Subtitle</span>
              <input
                type="text"
                value={editingSlide.subtitle}
                onChange={(e) =>
                  setEditingSlide((s) => (s ? { ...s, subtitle: e.target.value } : null))
                }
                className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#141414]">Title</span>
              <input
                type="text"
                value={editingSlide.title}
                onChange={(e) =>
                  setEditingSlide((s) => (s ? { ...s, title: e.target.value } : null))
                }
                className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">CTA Text</span>
                <input
                  type="text"
                  value={editingSlide.ctaText}
                  onChange={(e) =>
                    setEditingSlide((s) => (s ? { ...s, ctaText: e.target.value } : null))
                  }
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">CTA Link</span>
                <input
                  type="text"
                  value={editingSlide.ctaLink}
                  onChange={(e) =>
                    setEditingSlide((s) => (s ? { ...s, ctaLink: e.target.value } : null))
                  }
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                />
              </label>
            </div>
            <div className="pt-3 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingSlide(null)}
                className="px-4 py-2 border border-[#E3E3DD] text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold cursor-pointer"
              >
                Save Slide
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
