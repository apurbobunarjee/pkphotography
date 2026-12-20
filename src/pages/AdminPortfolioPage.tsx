import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  CornerDownRight,
  Edit3,
  Eye,
  EyeOff,
  Film,
  FolderPlus,
  GripVertical,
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
  const { authFetch, user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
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

  // Multi-select state for bulk delete (Stories/Sub-Albums & Photos)
  const [selectedAlbumIds, setSelectedAlbumIds] = useState<number[]>([]);
  const [selectedMediaIds, setSelectedMediaIds] = useState<number[]>([]);

  // In-app confirmation modal state (zero window.confirm)
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Double-confirmation modal for Super Admin "Clear All Sample Stories"
  const [clearDemoStep, setClearDemoStep] = useState<0 | 1 | 2>(0);
  const [clearDemoBusy, setClearDemoBusy] = useState(false);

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

  // Album / Sub-Album Create & Edit Modal State
  const [albumModalOpen, setAlbumModalOpen] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<CmsAlbum | null>(null);
  const [savingAlbum, setSavingAlbum] = useState(false);
  const [albumFormError, setAlbumFormError] = useState('');
  const [albumParentError, setAlbumParentError] = useState('');
  const [albumForm, setAlbumForm] = useState({
    title: '',
    titleBn: '',
    slug: '',
    parentAlbumId: '',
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

  // Hero Slide Creation Form State (text fields are optional; public carousel shows pure photos)
  const [heroForm, setHeroForm] = useState({
    imageUrl: '',
    subtitle: '',
    title: '',
    ctaText: '',
    ctaLink: '',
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
        fetch('/api/categories', { cache: 'no-store' }).then((r) => r.json()),
        authFetch('/api/admin/albums', { cache: 'no-store' }).then((r) => r.json()),
        authFetch('/api/admin/hero-slides', { cache: 'no-store' }).then((r) => r.json()),
        authFetch('/api/admin/watermark-settings', { cache: 'no-store' }).then((r) => r.json()),
      ]);
      if (Array.isArray(catRes?.categories)) setCategories(catRes.categories);
      if (Array.isArray(albRes?.albums)) {
        const list = albRes.albums as CmsAlbum[];
        setAlbums(list);
        const validIds = new Set(list.map((a) => a.id));
        setSelectedAlbumIds((prev) => prev.filter((id) => validIds.has(id)));
        setSelectedAlbumId((prev) => (prev && validIds.has(prev) ? prev : list[0]?.id ?? null));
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
      setSelectedMediaIds([]);
      try {
        const res = await authFetch(`/api/admin/albums/${albumId}`, { cache: 'no-store' });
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

  // Hierarchical Story -> Sub-Album groupings
  const { topLevelStories, subAlbumsByParent, flatHierarchicalAlbums } = useMemo(() => {
    const parents = albums
      .filter((a) => !a.parentAlbumId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);

    const byParent = new Map<number, CmsAlbum[]>();
    const parentIdSet = new Set(parents.map((p) => p.id));

    for (const alb of albums) {
      if (alb.parentAlbumId && parentIdSet.has(alb.parentAlbumId)) {
        const list = byParent.get(alb.parentAlbumId) || [];
        list.push(alb);
        byParent.set(alb.parentAlbumId, list);
      }
    }
    for (const list of byParent.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    }

    const flat: Array<{ album: CmsAlbum; parentTitle: string | null; label: string }> = [];
    for (const parent of parents) {
      flat.push({
        album: parent,
        parentTitle: null,
        label: `${parent.title} (${parent.mediaCount} items)`,
      });
      const children = byParent.get(parent.id) || [];
      for (const child of children) {
        flat.push({
          album: child,
          parentTitle: parent.title,
          label: `↳ ${parent.title} › ${child.title} (${child.mediaCount} items)`,
        });
      }
    }

    return {
      topLevelStories: parents,
      subAlbumsByParent: byParent,
      flatHierarchicalAlbums: flat,
    };
  }, [albums]);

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

  /* ---------------- ALBUM / SUB-ALBUM ACTIONS ---------------- */
  const openCreateAlbumModal = (parentStory?: CmsAlbum | null) => {
    setEditingAlbum(null);
    setAlbumFormError('');
    setAlbumParentError('');
    setAlbumForm({
      title: '',
      titleBn: '',
      slug: '',
      parentAlbumId: parentStory ? String(parentStory.id) : '',
      categoryId: parentStory?.categoryId
        ? String(parentStory.categoryId)
        : categories[0]?.id
        ? String(categories[0].id)
        : '',
      eventDate: parentStory?.eventDate || '',
      location: parentStory?.location || 'Sreemangal, Moulvibazar',
      description: '',
      isFeatured: !parentStory,
      isPublished: true,
    });
    setAlbumModalOpen(true);
  };

  const openEditAlbumModal = (album: CmsAlbum) => {
    setEditingAlbum(album);
    setAlbumFormError('');
    setAlbumParentError('');
    const validParent =
      album.parentAlbumId !== null &&
      album.parentAlbumId !== undefined &&
      Number.isInteger(Number(album.parentAlbumId)) &&
      Number(album.parentAlbumId) > 0 &&
      Number(album.parentAlbumId) !== album.id &&
      topLevelStories.some((s) => s.id === Number(album.parentAlbumId))
        ? String(album.parentAlbumId)
        : '';
    setAlbumForm({
      title: album.title,
      titleBn: album.titleBn || '',
      slug: album.slug || '',
      parentAlbumId: validParent,
      categoryId: album.categoryId && Number(album.categoryId) > 0 ? String(album.categoryId) : '',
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
    if (savingAlbum) return;

    const trimmedTitle = albumForm.title.trim();
    if (trimmedTitle.length < 2) {
      setAlbumFormError('Please enter a title (at least 2 characters).');
      return;
    }

    setSavingAlbum(true);
    setAlbumFormError('');
    setAlbumParentError('');

    const rawParentStr = albumForm.parentAlbumId.trim();
    const parsedParentNum = rawParentStr ? Number(rawParentStr) : null;
    const normalizedParentId =
      parsedParentNum !== null && Number.isInteger(parsedParentNum) && parsedParentNum > 0
        ? parsedParentNum
        : null;
    const isSub = normalizedParentId !== null;
    const trimmedSlug = albumForm.slug.trim();
    const rawCatStr = albumForm.categoryId.trim();
    const parsedCatNum = rawCatStr ? Number(rawCatStr) : null;
    const normalizedCategoryId =
      parsedCatNum !== null && Number.isInteger(parsedCatNum) && parsedCatNum > 0
        ? parsedCatNum
        : null;

    const payload = {
      title: trimmedTitle,
      titleBn: albumForm.titleBn.trim(),
      title_bn: albumForm.titleBn.trim(),
      slug: trimmedSlug || undefined,
      parentAlbumId: normalizedParentId,
      parent_album_id: normalizedParentId,
      categoryId: normalizedCategoryId,
      category_id: normalizedCategoryId,
      eventDate: albumForm.eventDate.trim(),
      event_date: albumForm.eventDate.trim(),
      location: albumForm.location.trim(),
      description: albumForm.description.trim(),
      isFeatured: isSub ? false : albumForm.isFeatured,
      is_featured: isSub ? false : albumForm.isFeatured,
      isPublished: albumForm.isPublished,
      is_published: albumForm.isPublished,
    };

    try {
      const url = editingAlbum ? `/api/admin/albums/${editingAlbum.id}` : '/api/admin/albums';
      const method = editingAlbum ? 'PUT' : 'POST';
      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      const rawText = await res.text();
      let data: Record<string, unknown> = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          data = {};
        }
      }

      if (!res.ok) {
        const errMsg =
          typeof data?.error === 'string' && data.error
            ? data.error
            : `Could not save changes (HTTP ${res.status}).`;
        if (data?.field === 'parentAlbumId') {
          setAlbumParentError(errMsg);
        }
        setAlbumFormError(errMsg);
        showToast('error', errMsg);
        return;
      }

      if (editingAlbum && data?.album && typeof data.album === 'object') {
        const updated = data.album as CmsAlbum;
        setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      }

      setAlbumModalOpen(false);
      setEditingAlbum(null);
      setAlbumFormError('');
      setAlbumParentError('');
      showToast(
        'ok',
        editingAlbum
          ? isSub
            ? `Sub-album "${trimmedTitle}" updated.`
            : `Story "${trimmedTitle}" updated.`
          : isSub
          ? `Sub-album "${trimmedTitle}" created.`
          : `Story "${trimmedTitle}" created.`
      );
      await loadAll();
      if (!editingAlbum && data?.id) {
        setSelectedAlbumId(Number(data.id));
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Network error while saving changes. Please retry.';
      setAlbumFormError(msg);
      showToast('error', msg);
    } finally {
      setSavingAlbum(false);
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
            ? 'Story added to Homepage Featured Stories.'
            : 'Story removed from Homepage Featured Stories.'
          : nextVal
          ? 'Published.'
          : 'Set to draft.'
      );
    }
  };

  const toggleSelectAlbumId = (id: number) => {
    setSelectedAlbumIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const requestDeleteAlbum = (album: CmsAlbum) => {
    const childCount = (subAlbumsByParent.get(album.id) || []).length;
    setConfirmDialog({
      title: album.parentAlbumId ? `Delete Sub-Album "${album.title}"?` : `Delete Story "${album.title}"?`,
      message:
        childCount > 0
          ? `This will permanently delete "${album.title}", all ${childCount} nested sub-album${childCount === 1 ? '' : 's'}, and every photo inside them from both the database and uploaded files. This cannot be undone.`
          : `This will permanently delete "${album.title}" and all ${album.mediaCount} photo${album.mediaCount === 1 ? '' : 's'} inside it. It will not come back on refresh or restart.`,
      confirmLabel: 'Delete Permanently',
      danger: true,
      onConfirm: async () => {
        const res = await authFetch(`/api/admin/albums/${album.id}`, { method: 'DELETE' });
        if (res.ok) {
          await loadAll();
          if (selectedAlbumId === album.id) {
            setAlbumMedia([]);
          }
          showToast('ok', `Permanently deleted "${album.title}".`);
        } else {
          showToast('error', 'Could not delete album.');
        }
      },
    });
  };

  const requestBulkDeleteAlbums = () => {
    if (selectedAlbumIds.length === 0) return;
    const count = selectedAlbumIds.length;
    setConfirmDialog({
      title: `Delete ${count} Selected ${count === 1 ? 'Item' : 'Items'}?`,
      message: `All ${count} selected stories/sub-albums (plus any nested sub-albums and photos inside them) will be permanently deleted from the database and uploaded storage.`,
      confirmLabel: `Delete Selected (${count})`,
      danger: true,
      onConfirm: async () => {
        const res = await authFetch('/api/admin/albums/bulk-delete', {
          method: 'POST',
          body: JSON.stringify({ ids: selectedAlbumIds }),
        });
        const data = await res.json();
        if (res.ok) {
          setSelectedAlbumIds([]);
          await loadAll();
          showToast(
            'ok',
            `Permanently deleted ${data.deletedCount || count} album(s) and ${data.deletedMediaCount || 0} photo(s).`
          );
        } else {
          showToast('error', data?.error || 'Bulk delete failed.');
        }
      },
    });
  };

  const executeClearAllDemoStories = async () => {
    setClearDemoBusy(true);
    try {
      const res = await authFetch('/api/admin/stories/clear-all-demo', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setClearDemoStep(0);
        setSelectedAlbumIds([]);
        setSelectedAlbumId(null);
        setAlbumMedia([]);
        await loadAll();
        showToast(
          'ok',
          `Cleared all ${data.deletedAlbums || 0} sample stories/sub-albums permanently. They will not reappear on restart.`
        );
      } else {
        showToast('error', data?.error || 'Could not clear sample stories.');
      }
    } finally {
      setClearDemoBusy(false);
    }
  };

  const moveSiblingAlbumOrder = async (siblings: CmsAlbum[], index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= siblings.length) return;
    const reordered = [...siblings];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);

    const sortMap = new Map(reordered.map((a, idx) => [a.id, idx + 1]));
    setAlbums((prev) =>
      prev.map((a) => (sortMap.has(a.id) ? { ...a, sortOrder: sortMap.get(a.id)! } : a))
    );

    await authFetch('/api/admin/albums/reorder', {
      method: 'POST',
      body: JSON.stringify({
        items: reordered.map((a, idx) => ({ id: a.id, sort_order: idx + 1 })),
      }),
    });
    showToast('ok', 'Display order saved.');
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

  const toggleSelectMediaId = (id: number) => {
    setSelectedMediaIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleDeleteMedia = async (mediaId: number) => {
    const res = await authFetch(`/api/admin/media/${mediaId}`, { method: 'DELETE' });
    if (res.ok) {
      setAlbumMedia((prev) => prev.filter((m) => m.id !== mediaId));
      setSelectedMediaIds((prev) => prev.filter((id) => id !== mediaId));
      await loadAll();
      if (selectedAlbumId) await loadAlbumMedia(selectedAlbumId);
      showToast('ok', 'Photo permanently deleted from database and storage.');
    }
  };

  const requestBulkDeleteMedia = () => {
    if (selectedMediaIds.length === 0) return;
    const count = selectedMediaIds.length;
    setConfirmDialog({
      title: `Delete ${count} Selected ${count === 1 ? 'Photo' : 'Photos'}?`,
      message: `These ${count} selected photo${count === 1 ? '' : 's'} will be permanently deleted from this album and uploaded storage.`,
      confirmLabel: `Delete Selected (${count})`,
      danger: true,
      onConfirm: async () => {
        const res = await authFetch('/api/admin/media/bulk-delete', {
          method: 'POST',
          body: JSON.stringify({ ids: selectedMediaIds }),
        });
        if (res.ok) {
          setSelectedMediaIds([]);
          if (selectedAlbumId) await loadAlbumMedia(selectedAlbumId);
          await loadAll();
          showToast('ok', `Deleted ${count} selected photo(s).`);
        } else {
          showToast('error', 'Could not delete selected photos.');
        }
      },
    });
  };

  const requestDeleteAllPhotosInAlbum = () => {
    if (!selectedAlbum) return;
    setConfirmDialog({
      title: `Delete All Photos in "${selectedAlbum.title}"?`,
      message: `All ${albumMedia.length} photo(s) inside "${selectedAlbum.title}" will be permanently removed and the album cover will be cleared. The album itself will remain empty ready for fresh uploads.`,
      confirmLabel: 'Delete All Photos',
      danger: true,
      onConfirm: async () => {
        const res = await authFetch(`/api/admin/albums/${selectedAlbum.id}/delete-all-photos`, {
          method: 'POST',
        });
        if (res.ok) {
          setSelectedMediaIds([]);
          setAlbumMedia([]);
          setAlbumCoverId(null);
          await loadAll();
          showToast('ok', `Cleared all photos in "${selectedAlbum.title}".`);
        } else {
          showToast('error', 'Failed to delete photos in album.');
        }
      },
    });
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
            onClick={() => openCreateAlbumModal(null)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#101010] text-[#E9B949] text-sm font-medium hover:bg-[#A97A1D] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Story / Album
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
          {/* ==================== TAB 1: STORIES & SUB-ALBUMS ==================== */}
          {activeTab === 'albums' && (
            <div className="space-y-4">
              {/* Bulk Selection & Demo Cleanup Toolbar */}
              {albums.length > 0 && (
                <div className="bg-white border border-[#E3E3DD] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#141414] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={
                          albums.length > 0 && selectedAlbumIds.length === albums.length
                        }
                        onChange={(e) =>
                          setSelectedAlbumIds(e.target.checked ? albums.map((a) => a.id) : [])
                        }
                        className="w-4 h-4 accent-[#A97A1D]"
                      />
                      <span>
                        Select All ({albums.length})
                      </span>
                    </label>

                    {selectedAlbumIds.length > 0 && (
                      <button
                        type="button"
                        onClick={requestBulkDeleteAlbums}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#101010] text-[#E9B949] text-xs font-semibold hover:bg-[#A97A1D] hover:text-white transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Selected ({selectedAlbumIds.length})
                      </button>
                    )}

                    <span className="text-xs text-[#5F5F5A]">
                      {topLevelStories.length} {topLevelStories.length === 1 ? 'Story' : 'Stories'} ·{' '}
                      {albums.length - topLevelStories.length} Sub-Albums
                    </span>
                  </div>

                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => setClearDemoStep(1)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#A97A1D] text-[#A97A1D] text-xs font-semibold hover:bg-[#101010] hover:text-[#E9B949] hover:border-[#101010] transition-colors cursor-pointer"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Clear All Sample Stories
                    </button>
                  )}
                </div>
              )}

              {topLevelStories.length === 0 ? (
                <div className="bg-white border border-[#E3E3DD] p-12 text-center space-y-3">
                  <p className="font-serif-en text-2xl text-[#141414]">No Stories Published Yet</p>
                  <p className="text-sm text-[#5F5F5A]">
                    Create your first wedding story or grouped album with nested sub-albums.
                  </p>
                  <button
                    type="button"
                    onClick={() => openCreateAlbumModal(null)}
                    className="px-5 py-2.5 bg-[#101010] text-[#E9B949] text-sm font-medium cursor-pointer"
                  >
                    Create Story
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {topLevelStories.map((story, idx) => {
                    const children = subAlbumsByParent.get(story.id) || [];
                    const isSelected = selectedAlbumIds.includes(story.id);
                    return (
                      <div key={story.id} className="space-y-2.5">
                        {/* Parent Story Row */}
                        <article
                          className={`bg-white border p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4 transition-colors ${
                            isSelected ? 'border-[#A97A1D] bg-[#F6F6F3]/40' : 'border-[#E3E3DD]'
                          }`}
                        >
                          <div className="flex items-start lg:items-center gap-3 shrink-0">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectAlbumId(story.id)}
                              aria-label={`Select ${story.title}`}
                              className="w-4 h-4 mt-1 lg:mt-0 accent-[#A97A1D] cursor-pointer"
                            />
                            {/* Cover Thumbnail */}
                            <div className="w-36 sm:w-44 aspect-[4/3] shrink-0 bg-[#141414] overflow-hidden border border-[#E3E3DD]">
                              <ResilientImage
                                src={story.coverThumbUrl || story.coverMediumUrl || ''}
                                alt={story.title}
                                fallbackTitle={story.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          </div>

                          {/* Metadata */}
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A]">
                              <span className="text-[#A97A1D] font-semibold">
                                {story.categoryName}
                              </span>
                              <span>·</span>
                              <span className="uppercase">{story.categoryType}</span>
                              {children.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-[#141414] font-medium tabular-nums">
                                    {children.length}{' '}
                                    {children.length === 1 ? 'Sub-Album' : 'Sub-Albums'}
                                  </span>
                                </>
                              )}
                              <span>·</span>
                              <span className="tabular-nums">{story.mediaCount} direct items</span>
                              <span>·</span>
                              <span className="tabular-nums">{story.viewCount} views</span>
                            </div>
                            <h2 className="font-serif-en text-xl text-[#141414] truncate">
                              {story.title}
                            </h2>
                            {story.titleBn && (
                              <p className="font-bn text-sm text-[#5F5F5A] truncate">
                                {story.titleBn}
                              </p>
                            )}
                            <p className="text-xs text-[#5F5F5A] truncate">
                              /story/{story.slug}
                              {story.location ? ` · ${story.location}` : ''}
                              {story.eventDate ? ` · ${story.eventDate}` : ''}
                            </p>
                          </div>

                          {/* Controls */}
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => openCreateAlbumModal(story)}
                              className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#141414] text-[#141414] text-xs font-medium hover:bg-[#101010] hover:text-[#E9B949] transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add Sub-Album
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleAlbumFlag(story, 'isFeatured')}
                              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                                story.isFeatured
                                  ? 'bg-[#101010] border-[#101010] text-[#E9B949]'
                                  : 'bg-white border-[#E3E3DD] text-[#5F5F5A] hover:border-[#141414]'
                              }`}
                              title="Toggle Featured on Homepage"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  story.isFeatured ? 'fill-[#E9B949]' : ''
                                }`}
                              />
                              {story.isFeatured ? 'Featured' : 'Feature'}
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleAlbumFlag(story, 'isPublished')}
                              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                                story.isPublished
                                  ? 'bg-[#F6F6F3] border-[#141414] text-[#141414]'
                                  : 'bg-white border-[#E3E3DD] text-[#5F5F5A]'
                              }`}
                            >
                              {story.isPublished ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                              {story.isPublished ? 'Published' : 'Draft'}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAlbumId(story.id);
                                setActiveTab('gallery');
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#E9B949] text-[#141414] text-xs font-semibold hover:bg-[#141414] hover:text-white transition-colors cursor-pointer"
                            >
                              <Images className="w-3.5 h-3.5" />
                              Manage / Upload Photos
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditAlbumModal(story)}
                              aria-label={`Edit ${story.title}`}
                              className="p-2 border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => moveSiblingAlbumOrder(topLevelStories, idx, -1)}
                              disabled={idx === 0}
                              aria-label="Move story up"
                              className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveSiblingAlbumOrder(topLevelStories, idx, 1)}
                              disabled={idx === topLevelStories.length - 1}
                              aria-label="Move story down"
                              className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => requestDeleteAlbum(story)}
                              aria-label={`Delete ${story.title}`}
                              className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </article>

                        {/* Nested Sub-Albums (Indented Child Tree) */}
                        {children.length > 0 && (
                          <div className="ml-4 sm:ml-10 border-l-2 border-[#E9B949] pl-3 sm:pl-4 space-y-2">
                            {children.map((sub, subIdx) => {
                              const subSelected = selectedAlbumIds.includes(sub.id);
                              return (
                                <div
                                  key={sub.id}
                                  className={`bg-[#F6F6F3]/80 border p-3.5 flex flex-col lg:flex-row lg:items-center gap-3.5 transition-colors ${
                                    subSelected
                                      ? 'border-[#A97A1D] bg-white'
                                      : 'border-[#E3E3DD]'
                                  }`}
                                >
                                  <div className="flex items-center gap-3 shrink-0">
                                    <input
                                      type="checkbox"
                                      checked={subSelected}
                                      onChange={() => toggleSelectAlbumId(sub.id)}
                                      aria-label={`Select sub-album ${sub.title}`}
                                      className="w-4 h-4 accent-[#A97A1D] cursor-pointer"
                                    />
                                    <CornerDownRight className="w-4 h-4 text-[#A97A1D] shrink-0" />
                                    <div className="w-24 aspect-[4/3] shrink-0 bg-[#141414] overflow-hidden border border-[#E3E3DD]">
                                      <ResilientImage
                                        src={sub.coverThumbUrl || sub.coverMediumUrl || ''}
                                        alt={sub.title}
                                        fallbackTitle={sub.title}
                                        className="w-full h-full object-cover"
                                      />
                                    </div>
                                  </div>

                                  <div className="flex-1 min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <h3 className="font-serif-en text-base font-medium text-[#141414] truncate">
                                        {sub.title}
                                      </h3>
                                      <span className="text-[11px] uppercase tracking-wider text-[#A97A1D] font-semibold">
                                        Sub-Album
                                      </span>
                                    </div>
                                    {sub.titleBn && (
                                      <p className="font-bn text-xs text-[#5F5F5A] truncate">
                                        {sub.titleBn}
                                      </p>
                                    )}
                                    <p className="text-xs text-[#5F5F5A] truncate">
                                      /story/{story.slug}/{sub.slug} ·{' '}
                                      <span className="tabular-nums font-medium text-[#141414]">
                                        {sub.mediaCount}{' '}
                                        {sub.mediaCount === 1 ? 'photo' : 'photos'}
                                      </span>
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleAlbumFlag(sub, 'isPublished')}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                                        sub.isPublished
                                          ? 'bg-white border-[#141414] text-[#141414]'
                                          : 'bg-white border-[#E3E3DD] text-[#5F5F5A]'
                                      }`}
                                    >
                                      {sub.isPublished ? (
                                        <Eye className="w-3.5 h-3.5" />
                                      ) : (
                                        <EyeOff className="w-3.5 h-3.5" />
                                      )}
                                      {sub.isPublished ? 'Published' : 'Draft'}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedAlbumId(sub.id);
                                        setActiveTab('gallery');
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#101010] text-[#E9B949] text-xs font-semibold hover:bg-[#A97A1D] hover:text-white transition-colors cursor-pointer"
                                    >
                                      <Upload className="w-3.5 h-3.5" />
                                      Manage / Upload Photos
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => openEditAlbumModal(sub)}
                                      aria-label={`Edit ${sub.title}`}
                                      className="p-1.5 bg-white border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => moveSiblingAlbumOrder(children, subIdx, -1)}
                                      disabled={subIdx === 0}
                                      aria-label="Move sub-album up"
                                      className="p-1.5 bg-white border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                                    >
                                      <ArrowUp className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => moveSiblingAlbumOrder(children, subIdx, 1)}
                                      disabled={subIdx === children.length - 1}
                                      aria-label="Move sub-album down"
                                      className="p-1.5 bg-white border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                                    >
                                      <ArrowDown className="w-3.5 h-3.5" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => requestDeleteAlbum(sub)}
                                      aria-label={`Delete ${sub.title}`}
                                      className="p-1.5 bg-white border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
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
              {/* Album / Sub-Album Selector Bar */}
              <div className="bg-white border border-[#E3E3DD] p-5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <label className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
                    <span className="text-xs font-semibold tracking-wider text-[#5F5F5A] whitespace-nowrap">
                      STORY / SUB-ALBUM
                    </span>
                    <select
                      value={selectedAlbumId ?? ''}
                      onChange={(e) => setSelectedAlbumId(Number(e.target.value) || null)}
                      className="flex-1 max-w-lg px-3.5 py-2 border border-[#E3E3DD] text-sm font-medium text-[#141414] bg-[#F6F6F3] focus:outline-none focus:border-[#A97A1D]"
                    >
                      {flatHierarchicalAlbums.length === 0 ? (
                        <option value="">No albums created yet</option>
                      ) : (
                        flatHierarchicalAlbums.map(({ album, label }) => (
                          <option key={album.id} value={album.id}>
                            {label}
                          </option>
                        ))
                      )}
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

                {selectedAlbum?.parentAlbumId && (() => {
                  const parentStory = albums.find((a) => a.id === selectedAlbum.parentAlbumId);
                  if (!parentStory) return null;
                  return (
                    <div className="pt-2.5 border-t border-[#E3E3DD] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5F5F5A]">
                      <span className="inline-flex items-center gap-1.5">
                        <CornerDownRight className="w-3.5 h-3.5 text-[#A97A1D]" />
                        Uploading to sub-album{' '}
                        <strong className="text-[#141414]">{selectedAlbum.title}</strong> under{' '}
                        <strong className="text-[#141414]">{parentStory.title}</strong>
                      </span>
                      <span className="font-mono text-[11px] text-[#A97A1D]">
                        /story/{parentStory.slug}/{selectedAlbum.slug}
                      </span>
                    </div>
                  );
                })()}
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

              {/* Multi-File Dropzone (1–100 Photos, Batched WebP Pipeline) */}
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
                  {selectedAlbum
                    ? `Drop Photos into "${selectedAlbum.title}"`
                    : 'Select a Story or Sub-Album Above to Upload Photos'}
                </h2>
                <p className="text-sm text-[#5F5F5A] mt-1 max-w-xl mx-auto">
                  Upload up to 100 photos in batches of {BATCH_SIZE}. Automatically converted into
                  Thumbnail (400px), Medium (1000px), and Large (1920px) WebP sizes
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

              {/* Bulk Photo Selection Bar + Drag-and-Drop Sortable Media Grid */}
              <div className="space-y-3">
                {albumMedia.length > 0 && (
                  <div className="bg-white border border-[#E3E3DD] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-[#141414] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={
                            albumMedia.length > 0 &&
                            selectedMediaIds.length === albumMedia.length
                          }
                          onChange={(e) =>
                            setSelectedMediaIds(
                              e.target.checked ? albumMedia.map((m) => m.id) : []
                            )
                          }
                          className="w-4 h-4 accent-[#A97A1D]"
                        />
                        <span>Select All Photos ({albumMedia.length})</span>
                      </label>

                      {selectedMediaIds.length > 0 && (
                        <button
                          type="button"
                          onClick={requestBulkDeleteMedia}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#101010] text-[#E9B949] text-xs font-semibold hover:bg-[#A97A1D] hover:text-white transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete Selected Photos ({selectedMediaIds.length})
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={requestDeleteAllPhotosInAlbum}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#A97A1D] text-[#A97A1D] text-xs font-semibold hover:bg-[#101010] hover:text-[#E9B949] hover:border-[#101010] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete All Photos in This Album
                    </button>
                  </div>
                )}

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
                      const isChecked = selectedMediaIds.includes(item.id);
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
                              : isChecked
                              ? 'border-[#A97A1D] ring-1 ring-[#A97A1D]'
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

                            <label
                              className="absolute top-2 right-2 w-6 h-6 bg-white/95 border border-[#141414]/40 flex items-center justify-center cursor-pointer"
                              title="Select photo for bulk delete"
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectMediaId(item.id)}
                                className="w-3.5 h-3.5 accent-[#A97A1D] cursor-pointer"
                              />
                            </label>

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
                      page. The public carousel displays pure, full-clarity photographs with no text
                      overlay (optional label/alt fields below are stored for reference &amp; accessibility).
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
                    <span className="text-xs font-medium text-[#141414]">
                      Alt Text / Caption (Optional)
                    </span>
                    <input
                      type="text"
                      value={heroForm.title}
                      onChange={(e) => setHeroForm((p) => ({ ...p, title: e.target.value }))}
                      placeholder="e.g. Bridal portrait in Sreemangal"
                      className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-[#141414]">
                      Internal Note / Subtitle (Optional)
                    </span>
                    <input
                      type="text"
                      value={heroForm.subtitle}
                      onChange={(e) => setHeroForm((p) => ({ ...p, subtitle: e.target.value }))}
                      placeholder="Optional note"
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
                          alt={slide.title || `Hero Slide ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        {slide.subtitle && (
                          <p className="text-[11px] tracking-wider text-[#A97A1D] font-medium truncate">
                            {slide.subtitle}
                          </p>
                        )}
                        <p className="font-serif-en text-lg text-[#141414] truncate">
                          {slide.title || `Hero Photo Slide #${idx + 1}`}
                        </p>
                        <p className="text-xs text-[#5F5F5A] truncate">
                          {slide.imageUrl}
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

      {/* ==================== MODAL: CREATE / EDIT STORY OR SUB-ALBUM ==================== */}
      {albumModalOpen && (() => {
        const hasChildren =
          editingAlbum ? (subAlbumsByParent.get(editingAlbum.id) || []).length > 0 : false;
        const isSubAlbumForm = Boolean(albumForm.parentAlbumId);
        return (
          <div
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => !savingAlbum && setAlbumModalOpen(false)}
          >
            <form
              onSubmit={handleSaveAlbum}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-xl bg-white border border-[#E3E3DD] p-6 sm:p-8 space-y-5 my-auto"
            >
              <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
                <h2 className="font-serif-en text-2xl text-[#141414]">
                  {editingAlbum
                    ? isSubAlbumForm
                      ? 'Edit Sub-Album'
                      : 'Edit Story'
                    : isSubAlbumForm
                    ? 'Create New Sub-Album'
                    : 'Create New Story'}
                </h2>
                <button
                  type="button"
                  disabled={savingAlbum}
                  onClick={() => setAlbumModalOpen(false)}
                  className="text-[#5F5F5A] hover:text-[#141414] disabled:opacity-40 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {albumFormError && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-800 px-3.5 py-2.5 text-sm"
                >
                  {albumFormError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#141414]">
                    Parent Story (optional)
                  </span>
                  <select
                    value={albumForm.parentAlbumId}
                    disabled={hasChildren}
                    onChange={(e) => {
                      setAlbumParentError('');
                      setAlbumForm((p) => ({
                        ...p,
                        parentAlbumId: e.target.value,
                        isFeatured: e.target.value ? false : p.isFeatured,
                      }));
                    }}
                    className={`w-full px-3 py-2 border text-sm bg-white disabled:bg-[#F6F6F3] disabled:text-[#5F5F5A] ${
                      albumParentError ? 'border-red-500' : 'border-[#E3E3DD]'
                    }`}
                  >
                    <option value="">None — Top-Level Story</option>
                    {topLevelStories
                      .filter((s) => !editingAlbum || s.id !== editingAlbum.id)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                  </select>
                  {albumParentError && (
                    <span className="text-xs text-red-700 block">{albumParentError}</span>
                  )}
                  {hasChildren && (
                    <span className="text-[11px] text-[#5F5F5A]">
                      Stories with nested sub-albums must stay top-level.
                    </span>
                  )}
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#141414]">
                    URL Slug (auto-generated if blank)
                  </span>
                  <input
                    type="text"
                    value={albumForm.slug}
                    onChange={(e) => setAlbumForm((p) => ({ ...p, slug: e.target.value }))}
                    placeholder={isSubAlbumForm ? 'e.g. alta' : 'e.g. purnima-full-story'}
                    className="w-full px-3 py-2 border border-[#E3E3DD] text-sm font-mono"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#141414]">
                    {isSubAlbumForm ? 'Sub-Album Title (English) *' : 'Story Title (English) *'}
                  </span>
                  <input
                    type="text"
                    required
                    value={albumForm.title}
                    onChange={(e) => setAlbumForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder={isSubAlbumForm ? 'e.g. Alta or Reception' : 'e.g. Arnab & Diya Wedding Story'}
                    className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-[#141414]">
                    Title (Bengali / বাংলা)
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
                <span className="text-xs font-medium text-[#141414]">Description</span>
                <textarea
                  rows={3}
                  value={albumForm.description}
                  onChange={(e) => setAlbumForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm"
                />
              </label>

              <div className="flex flex-wrap items-center gap-6 pt-1">
                {!isSubAlbumForm && (
                  <label className="inline-flex items-center gap-2 text-sm text-[#141414] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={albumForm.isFeatured}
                      onChange={(e) =>
                        setAlbumForm((p) => ({ ...p, isFeatured: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#A97A1D]"
                    />
                    <span>Featured on Homepage</span>
                  </label>
                )}
                <label className="inline-flex items-center gap-2 text-sm text-[#141414] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={albumForm.isPublished}
                    onChange={(e) =>
                      setAlbumForm((p) => ({ ...p, isPublished: e.target.checked }))
                    }
                    className="w-4 h-4 accent-[#A97A1D]"
                  />
                  <span>Published</span>
                </label>
              </div>

              <div className="pt-4 border-t border-[#E3E3DD] flex flex-wrap items-center justify-between gap-3">
                {editingAlbum ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAlbumId(editingAlbum.id);
                      setAlbumModalOpen(false);
                      setActiveTab('gallery');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#A97A1D] text-[#A97A1D] text-xs font-semibold hover:bg-[#101010] hover:text-[#E9B949] hover:border-[#101010] cursor-pointer"
                  >
                    <Images className="w-3.5 h-3.5" />
                    Manage Photos / Cover
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={savingAlbum}
                    onClick={() => setAlbumModalOpen(false)}
                    className="px-5 py-2 border border-[#E3E3DD] text-sm text-[#141414] disabled:opacity-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingAlbum}
                    className="px-6 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    {savingAlbum
                      ? 'Saving...'
                      : editingAlbum
                      ? 'Save Changes'
                      : isSubAlbumForm
                      ? 'Create Sub-Album'
                      : 'Create Story'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        );
      })()}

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

      {/* ==================== MODAL: IN-APP PERMANENT DELETE CONFIRMATION ==================== */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => {
            if (!confirmBusy) setConfirmDialog(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#E3E3DD] p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#A97A1D] shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2 className="font-serif-en text-xl text-[#141414]">{confirmDialog.title}</h2>
                <p className="text-sm text-[#5F5F5A] leading-relaxed">{confirmDialog.message}</p>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E3E3DD] flex justify-end gap-3">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 border border-[#E3E3DD] text-sm text-[#141414] disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmDialog.onConfirm();
                    setConfirmDialog(null);
                  } finally {
                    setConfirmBusy(false);
                  }
                }}
                className="px-5 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white disabled:opacity-50 cursor-pointer"
              >
                {confirmBusy ? 'Deleting...' : confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: SUPER ADMIN CLEAR ALL SAMPLE STORIES (2-STEP) ==================== */}
      {clearDemoStep > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => {
            if (!clearDemoBusy) setClearDemoStep(0);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border-2 border-[#A97A1D] p-6 space-y-4"
          >
            {clearDemoStep === 1 ? (
              <>
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-6 h-6 text-[#A97A1D] shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold tracking-[0.16em] text-[#A97A1D] uppercase">
                      Step 1 of 2 · Super Admin Action
                    </p>
                    <h2 className="font-serif-en text-xl text-[#141414]">
                      Clear All Sample Stories &amp; Sub-Albums?
                    </h2>
                    <p className="text-sm text-[#5F5F5A] leading-relaxed">
                      This will permanently remove all {albums.length} stories/sub-albums and all
                      their photos from the database and uploaded storage so you can start with a
                      100% clean portfolio.
                    </p>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#E3E3DD] flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setClearDemoStep(0)}
                    className="px-4 py-2 border border-[#E3E3DD] text-sm text-[#141414] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setClearDemoStep(2)}
                    className="px-5 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white cursor-pointer"
                  >
                    Continue to Final Step
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-6 h-6 text-[#A97A1D] shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold tracking-[0.16em] text-[#A97A1D] uppercase">
                      Step 2 of 2 · Final Confirmation
                    </p>
                    <h2 className="font-serif-en text-xl text-[#141414]">
                      Confirm Permanent Deletion
                    </h2>
                    <p className="text-sm text-[#5F5F5A] leading-relaxed">
                      All existing stories, sub-albums, and gallery photos will be permanently
                      wiped and will <strong>never reappear</strong> on page refresh or server
                      restart. Are you sure you want to proceed?
                    </p>
                  </div>
                </div>
                <div className="pt-3 border-t border-[#E3E3DD] flex justify-end gap-3">
                  <button
                    type="button"
                    disabled={clearDemoBusy}
                    onClick={() => setClearDemoStep(0)}
                    className="px-4 py-2 border border-[#E3E3DD] text-sm text-[#141414] disabled:opacity-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={clearDemoBusy}
                    onClick={executeClearAllDemoStories}
                    className="px-5 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    {clearDemoBusy ? 'Clearing...' : 'Yes, Permanently Clear All'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
