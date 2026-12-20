import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  Sparkles,
  Star,
  Tags,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ResilientImage } from '../components/ResilientImage';
import { useAuth } from '../context/AuthContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { MEDIA } from '../data/brand';
import type { CmsPackage, CmsPackageAddon, CmsPackageTab } from '../types/cms';

type TabMode = 'packages' | 'addons';
type CategoryFilter = 'all' | 'wedding' | 'outdoor' | 'custom';

interface PackageFormState {
  category: 'wedding' | 'outdoor' | 'custom';
  subCategory: string;
  tier: string;
  title: string;
  titleBn: string;
  subtitle: string;
  priceBdt: string;
  priceDisplay: string;
  teamSummary: string;
  coverageHours: string;
  highlights: string[];
  deliverables: string[];
  isPopular: boolean;
  isActive: boolean;
  coverImageUrl: string;
  sortOrder: string;
}

interface AddonFormState {
  name: string;
  nameBn: string;
  description: string;
  priceBdt: string;
  isActive: boolean;
  sortOrder: string;
}

const DEFAULT_PKG_FORM: PackageFormState = {
  category: 'wedding',
  subCategory: 'Premium',
  tier: 'Gold',
  title: '',
  titleBn: '',
  subtitle: '',
  priceBdt: '100000',
  priceDisplay: '',
  teamSummary: '4 Senior Members (2 Photographers + 2 Cinematographers)',
  coverageHours: '2 Days (Gaye Holud + Wedding)',
  highlights: [''],
  deliverables: [''],
  isPopular: false,
  isActive: true,
  coverImageUrl: '',
  sortOrder: '0',
};

const DEFAULT_ADDON_FORM: AddonFormState = {
  name: '',
  nameBn: '',
  description: '',
  priceBdt: '5000',
  isActive: true,
  sortOrder: '0',
};

function formatBdt(amount: number): string {
  return `${Math.max(0, Math.round(amount || 0)).toLocaleString('en-IN')} BDT`;
}

export function AdminPackagesPage() {
  const { authFetch } = useAuth();
  const { settings, refreshSettings } = useSiteSettings();
  const [tab, setTab] = useState<TabMode>('packages');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const [packages, setPackages] = useState<CmsPackage[]>([]);
  const [addons, setAddons] = useState<CmsPackageAddon[]>([]);
  const [packageTabs, setPackageTabs] = useState<CmsPackageTab[]>([]);
  const [categoryCovers, setCategoryCovers] = useState<{ wedding: string; outdoor: string }>({
    wedding: '',
    outdoor: '',
  });
  const [uploadingCoverKey, setUploadingCoverKey] = useState<'wedding' | 'outdoor' | null>(null);
  const [resettingCoverKey, setResettingCoverKey] = useState<'wedding' | 'outdoor' | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Package Tabs management state
  const [newTabNames, setNewTabNames] = useState<{ wedding: string; outdoor: string }>({
    wedding: '',
    outdoor: '',
  });
  const [addingTabCat, setAddingTabCat] = useState<'wedding' | 'outdoor' | null>(null);
  const [renamingTabId, setRenamingTabId] = useState<number | null>(null);
  const [renameTabValue, setRenameTabValue] = useState('');
  const [savingTabId, setSavingTabId] = useState<number | null>(null);
  const [deleteTabModal, setDeleteTabModal] = useState<CmsPackageTab | null>(null);
  const [reassignTargetTabId, setReassignTargetTabId] = useState<string>('');
  const [deletingTab, setDeletingTab] = useState(false);

  // Package modal
  const [pkgModalOpen, setPkgModalOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<CmsPackage | null>(null);
  const [pkgForm, setPkgForm] = useState<PackageFormState>(DEFAULT_PKG_FORM);
  const [savingPkg, setSavingPkg] = useState(false);
  const [uploadingPkgCover, setUploadingPkgCover] = useState(false);

  // Addon modal
  const [addonModalOpen, setAddonModalOpen] = useState(false);
  const [editingAddon, setEditingAddon] = useState<CmsPackageAddon | null>(null);
  const [addonForm, setAddonForm] = useState<AddonFormState>(DEFAULT_ADDON_FORM);
  const [savingAddon, setSavingAddon] = useState(false);

  // Inline delete confirm
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [pRes, aRes, tRes] = await Promise.all([
        authFetch('/api/admin/packages', { cache: 'no-store' }),
        authFetch('/api/admin/package-addons', { cache: 'no-store' }),
        authFetch('/api/admin/package-tabs', { cache: 'no-store' }),
      ]);
      const pData = await pRes.json();
      const aData = await aRes.json();
      const tData = await tRes.json();
      if (!pRes.ok) throw new Error(pData?.error || 'Failed to load packages.');
      setPackages(pData.packages || []);
      if (pData.categoryCovers) {
        setCategoryCovers({
          wedding: String(pData.categoryCovers.wedding || ''),
          outdoor: String(pData.categoryCovers.outdoor || ''),
        });
      }
      if (aRes.ok) setAddons(aData.addons || []);
      if (tRes.ok && Array.isArray(tData?.tabs)) {
        setPackageTabs(tData.tabs as CmsPackageTab[]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load packages & add-ons.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const weddingTabs = useMemo(
    () =>
      packageTabs
        .filter((t) => t.category === 'wedding')
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [packageTabs]
  );

  const outdoorTabs = useMemo(
    () =>
      packageTabs
        .filter((t) => t.category === 'outdoor')
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [packageTabs]
  );

  const handleCreateTab = async (category: 'wedding' | 'outdoor', e: React.FormEvent) => {
    e.preventDefault();
    const name = newTabNames[category].trim();
    if (!name) return;
    setAddingTabCat(category);
    setError('');
    setNotice('');
    try {
      const res = await authFetch('/api/admin/package-tabs', {
        method: 'POST',
        body: JSON.stringify({ category, name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not create tab.');
      setNewTabNames((prev) => ({ ...prev, [category]: '' }));
      setNotice(`Added "${name}" tab under ${category === 'wedding' ? 'Wedding' : 'Outdoor'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create tab.');
    } finally {
      setAddingTabCat(null);
    }
  };

  const handleSaveTabRename = async (tabItem: CmsPackageTab) => {
    const trimmed = renameTabValue.trim();
    if (!trimmed) {
      setError('Tab name cannot be empty.');
      return;
    }
    if (trimmed === tabItem.name) {
      setRenamingTabId(null);
      return;
    }
    setSavingTabId(tabItem.id);
    setError('');
    setNotice('');
    try {
      const res = await authFetch(`/api/admin/package-tabs/${tabItem.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to rename tab.');
      setRenamingTabId(null);
      const moved = Number(data?.migratedPackagesCount || 0);
      setNotice(
        moved > 0
          ? `Renamed tab to "${trimmed}" and updated ${moved} linked package${moved === 1 ? '' : 's'}.`
          : `Renamed tab to "${trimmed}".`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename tab.');
    } finally {
      setSavingTabId(null);
    }
  };

  const handleToggleTabActive = async (tabItem: CmsPackageTab) => {
    setSavingTabId(tabItem.id);
    setError('');
    try {
      const nextActive = !tabItem.isActive;
      const res = await authFetch(`/api/admin/package-tabs/${tabItem.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: nextActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to update tab visibility.');
      setPackageTabs((prev) =>
        prev.map((t) => (t.id === tabItem.id ? { ...t, isActive: nextActive } : t))
      );
      setNotice(
        nextActive
          ? `Tab "${tabItem.name}" is now visible on the public site.`
          : `Tab "${tabItem.name}" hidden from the public site.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update tab visibility.');
    } finally {
      setSavingTabId(null);
    }
  };

  const handleMoveTabOrder = async (
    siblings: CmsPackageTab[],
    index: number,
    direction: -1 | 1
  ) => {
    const swapIdx = index + direction;
    if (swapIdx < 0 || swapIdx >= siblings.length) return;
    const reordered = [...siblings];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(swapIdx, 0, moved);
    const items = reordered.map((t, i) => ({ id: t.id, sort_order: i + 1 }));

    // Optimistic UI update
    const orderMap = new Map(items.map((item) => [item.id, item.sort_order]));
    setPackageTabs((prev) =>
      prev.map((t) => (orderMap.has(t.id) ? { ...t, sortOrder: orderMap.get(t.id)! } : t))
    );

    try {
      const res = await authFetch('/api/admin/package-tabs/reorder', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to reorder tabs.');
      setNotice('Tab order updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder tabs.');
      await loadAll();
    }
  };

  const requestDeleteTab = (tabItem: CmsPackageTab) => {
    const pkgCount = Number(tabItem.packageCount || 0);
    if (pkgCount > 0) {
      const otherTabs = packageTabs.filter(
        (t) => t.category === tabItem.category && t.id !== tabItem.id
      );
      setReassignTargetTabId(otherTabs[0] ? String(otherTabs[0].id) : '');
      setDeleteTabModal(tabItem);
      return;
    }
    setConfirmDeleteKey(`tab-${tabItem.id}`);
  };

  const handleConfirmDeleteTab = async (
    tabItem: CmsPackageTab,
    options?: { reassignToTabId?: number }
  ) => {
    setDeletingTab(true);
    setError('');
    setNotice('');
    try {
      const params = new URLSearchParams();
      if (options?.reassignToTabId) params.set('reassignTo', String(options.reassignToTabId));
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await authFetch(`/api/admin/package-tabs/${tabItem.id}${qs}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to delete tab.');
      setDeleteTabModal(null);
      setConfirmDeleteKey(null);
      const moved = Number(data?.reassignedCount || 0);
      setNotice(
        moved > 0
          ? `Deleted tab "${tabItem.name}" and moved ${moved} package${moved === 1 ? '' : 's'} to the selected tab.`
          : `Deleted tab "${tabItem.name}".`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete tab.');
    } finally {
      setDeletingTab(false);
    }
  };

  const handleUploadCategoryCover = async (
    key: 'wedding' | 'outdoor',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCoverKey(key);
    setError('');
    setNotice('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await authFetch(`/api/admin/packages/category-cover/${key}`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to upload category cover photo.');
      if (data.categoryCovers) {
        setCategoryCovers({
          wedding: String(data.categoryCovers.wedding || ''),
          outdoor: String(data.categoryCovers.outdoor || ''),
        });
      } else if (data.url) {
        setCategoryCovers((prev) => ({ ...prev, [key]: String(data.url) }));
      }
      await refreshSettings();
      setNotice(
        key === 'wedding'
          ? 'Wedding Packages cover photo updated and live on /packages.'
          : 'Outdoor cover photo updated and live on /packages.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload category cover photo.');
    } finally {
      setUploadingCoverKey(null);
    }
  };

  const handleResetCategoryCover = async (key: 'wedding' | 'outdoor') => {
    setResettingCoverKey(key);
    setError('');
    setNotice('');
    try {
      const res = await authFetch(`/api/admin/packages/category-cover/${key}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to reset cover photo.');
      setCategoryCovers((prev) => ({ ...prev, [key]: '' }));
      await refreshSettings();
      setNotice(
        key === 'wedding'
          ? 'Wedding Packages cover reset to default photo.'
          : 'Outdoor cover reset to default photo.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset cover photo.');
    } finally {
      setResettingCoverKey(null);
    }
  };

  const filteredPackages = useMemo(() => {
    if (categoryFilter === 'all') return packages;
    return packages.filter((p) => p.category === categoryFilter);
  }, [packages, categoryFilter]);

  const openCreatePkg = () => {
    setEditingPkg(null);
    const defaultWeddingSub = weddingTabs[0]?.name || 'Premium';
    setPkgForm({
      ...DEFAULT_PKG_FORM,
      subCategory: defaultWeddingSub,
      sortOrder: String(packages.length + 1),
    });
    setPkgModalOpen(true);
  };

  const openEditPkg = (pkg: CmsPackage) => {
    setEditingPkg(pkg);
    setPkgForm({
      category: (['wedding', 'outdoor', 'custom'].includes(pkg.category)
        ? pkg.category
        : 'wedding') as 'wedding' | 'outdoor' | 'custom',
      subCategory: pkg.subCategory || 'Premium',
      tier: pkg.tier || 'Custom',
      title: pkg.title,
      titleBn: pkg.titleBn || '',
      subtitle: pkg.subtitle || '',
      priceBdt: String(pkg.priceBdt || pkg.priceNumeric || 0),
      priceDisplay: pkg.priceDisplay || '',
      teamSummary: pkg.teamSummary || '',
      coverageHours: pkg.coverageHours || pkg.duration || '',
      highlights: pkg.highlights.length > 0 ? [...pkg.highlights] : [''],
      deliverables: pkg.deliverables.length > 0 ? [...pkg.deliverables] : [''],
      isPopular: pkg.isPopular || pkg.isFeatured,
      isActive: pkg.isActive,
      coverImageUrl: pkg.coverImageUrl || '',
      sortOrder: String(pkg.sortOrder || 0),
    });
    setPkgModalOpen(true);
  };

  const handleUploadPackageCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPkgCover(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await authFetch('/api/admin/packages/upload-cover', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to upload package cover image.');
      if (data.url) {
        setPkgForm((p) => ({ ...p, coverImageUrl: String(data.url) }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload package cover image.');
    } finally {
      setUploadingPkgCover(false);
    }
  };

  const handleSavePkg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPkg(true);
    setError('');
    try {
      const priceNum = Math.max(0, Math.round(Number(pkgForm.priceBdt) || 0));
      const payload = {
        category: pkgForm.category,
        subCategory: pkgForm.subCategory,
        tier: pkgForm.tier,
        title: pkgForm.title.trim(),
        titleBn: pkgForm.titleBn.trim(),
        subtitle: pkgForm.subtitle.trim(),
        priceBdt: priceNum,
        priceDisplay: pkgForm.priceDisplay.trim() || formatBdt(priceNum),
        teamSummary: pkgForm.teamSummary.trim(),
        coverageHours: pkgForm.coverageHours.trim(),
        highlights: pkgForm.highlights.map((s) => s.trim()).filter(Boolean),
        deliverables: pkgForm.deliverables.map((s) => s.trim()).filter(Boolean),
        isPopular: pkgForm.isPopular,
        isActive: pkgForm.isActive,
        coverImageUrl: pkgForm.coverImageUrl.trim(),
        sortOrder: Number(pkgForm.sortOrder) || 0,
      };

      const url = editingPkg ? `/api/admin/packages/${editingPkg.id}` : '/api/admin/packages';
      const res = await authFetch(url, {
        method: editingPkg ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not save package.');

      setPkgModalOpen(false);
      setNotice(
        editingPkg
          ? `Updated package "${payload.title}". Live on public /packages immediately.`
          : `Created package "${payload.title}".`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save package.');
    } finally {
      setSavingPkg(false);
    }
  };

  const togglePackageActive = async (pkg: CmsPackage) => {
    const res = await authFetch(`/api/admin/packages/${pkg.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isActive: !pkg.isActive }),
    });
    if (res.ok) {
      setPackages((prev) =>
        prev.map((p) => (p.id === pkg.id ? { ...p, isActive: !pkg.isActive } : p))
      );
    }
  };

  const deletePackage = async (id: number) => {
    const res = await authFetch(`/api/admin/packages/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setPackages((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteKey(null);
      setNotice('Package deleted.');
    }
  };

  // Add-on handlers
  const openCreateAddon = () => {
    setEditingAddon(null);
    setAddonForm({ ...DEFAULT_ADDON_FORM, sortOrder: String(addons.length + 1) });
    setAddonModalOpen(true);
  };

  const openEditAddon = (a: CmsPackageAddon) => {
    setEditingAddon(a);
    setAddonForm({
      name: a.name,
      nameBn: a.nameBn || '',
      description: a.description || '',
      priceBdt: String(a.priceBdt || 0),
      isActive: a.isActive,
      sortOrder: String(a.sortOrder || 0),
    });
    setAddonModalOpen(true);
  };

  const handleSaveAddon = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAddon(true);
    setError('');
    try {
      const payload = {
        name: addonForm.name.trim(),
        nameBn: addonForm.nameBn.trim(),
        description: addonForm.description.trim(),
        priceBdt: Math.max(0, Math.round(Number(addonForm.priceBdt) || 0)),
        isActive: addonForm.isActive,
        sortOrder: Number(addonForm.sortOrder) || 0,
      };
      const url = editingAddon
        ? `/api/admin/package-addons/${editingAddon.id}`
        : '/api/admin/package-addons';
      const res = await authFetch(url, {
        method: editingAddon ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not save add-on.');
      setAddonModalOpen(false);
      setNotice(editingAddon ? `Updated add-on "${payload.name}".` : `Added "${payload.name}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save add-on.');
    } finally {
      setSavingAddon(false);
    }
  };

  const toggleAddonActive = async (addon: CmsPackageAddon) => {
    const res = await authFetch(`/api/admin/package-addons/${addon.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isActive: !addon.isActive }),
    });
    if (res.ok) {
      setAddons((prev) =>
        prev.map((a) => (a.id === addon.id ? { ...a, isActive: !addon.isActive } : a))
      );
    }
  };

  const deleteAddon = async (id: number) => {
    const res = await authFetch(`/api/admin/package-addons/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setAddons((prev) => prev.filter((a) => a.id !== id));
      setConfirmDeleteKey(null);
      setNotice('Add-on removed.');
    }
  };

  const updateListItem = (
    field: 'highlights' | 'deliverables',
    idx: number,
    value: string
  ) => {
    setPkgForm((prev) => {
      const list = [...prev[field]];
      list[idx] = value;
      return { ...prev, [field]: list };
    });
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E3E3DD] pb-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
            Pricing & Deliverables CMS
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414] mt-1">
            Packages &amp; Studio Add-Ons
          </h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Changes update your public Packages pages and Book Us quotation calculator in real time.
          </p>
        </div>
        <button
          type="button"
          onClick={tab === 'packages' ? openCreatePkg : openCreateAddon}
          className="inline-flex items-center justify-center gap-2 bg-[#000000] hover:bg-[#141414] text-white px-5 py-3 text-xs uppercase tracking-[0.16em] font-medium cursor-pointer"
        >
          <Plus className="w-4 h-4 text-[#E9B949]" />
          {tab === 'packages' ? 'New Package' : 'New Add-On'}
        </button>
      </div>

      {/* Category Cover Photos Panel (FIND THE RIGHT PLAN on /packages) */}
      <section className="bg-white border border-[#E3E3DD] p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E3E3DD] pb-4">
          <div className="flex items-start gap-2.5">
            <ImageIcon className="w-4 h-4 text-[#A97A1D] mt-1 shrink-0" />
            <div>
              <h2 className="font-serif-en text-xl text-[#141414]">Category Cover Photos</h2>
              <p className="text-xs text-[#5F5F5A] mt-0.5">
                Customize the two showcase photos displayed under &ldquo;Find the Right Plan&rdquo; on{' '}
                <span className="font-mono text-[#141414]">/packages</span>. Optimized to WebP automatically.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {(
            [
              {
                key: 'wedding' as const,
                title: 'Wedding Packages Cover',
                subtitle: 'Shown on the Wedding Packages card',
                customUrl: categoryCovers.wedding || settings.pkg_cover_wedding?.trim() || '',
                fallbackUrl: MEDIA.outdoorForest,
              },
              {
                key: 'outdoor' as const,
                title: 'Outdoor Cover',
                subtitle: 'Shown on the Outdoor card',
                customUrl: categoryCovers.outdoor || settings.pkg_cover_outdoor?.trim() || '',
                fallbackUrl: MEDIA.sreemangalTea,
              },
            ] as const
          ).map((card) => {
            const isUploading = uploadingCoverKey === card.key;
            const isResetting = resettingCoverKey === card.key;
            const previewUrl = card.customUrl || card.fallbackUrl;
            return (
              <div
                key={card.key}
                className="border border-[#E3E3DD] bg-[#F6F6F3]/60 p-4 flex flex-col gap-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#141414]">{card.title}</h3>
                    <p className="text-xs text-[#5F5F5A]">{card.subtitle}</p>
                  </div>
                  <span className="text-[10px] uppercase tracking-[0.14em] px-2 py-0.5 border border-[#E3E3DD] bg-white text-[#5F5F5A] shrink-0">
                    {card.customUrl ? 'Custom Photo' : 'Default'}
                  </span>
                </div>

                <div className="aspect-[3/2] w-full overflow-hidden bg-[#101010] border border-[#E3E3DD]">
                  <ResilientImage
                    src={previewUrl}
                    alt={card.title}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <label
                    className={`inline-flex items-center gap-2 px-4 py-2 text-xs uppercase tracking-[0.14em] font-medium bg-[#101010] text-white hover:bg-[#A97A1D] transition-colors ${
                      isUploading || isResetting ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {isUploading ? 'Uploading...' : 'Upload / Change Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      disabled={isUploading || isResetting}
                      onChange={(e) => handleUploadCategoryCover(card.key, e)}
                      className="hidden"
                    />
                  </label>

                  {card.customUrl && (
                    <button
                      type="button"
                      disabled={isUploading || isResetting}
                      onClick={() => handleResetCategoryCover(card.key)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs uppercase tracking-[0.14em] border border-[#E3E3DD] bg-white text-[#5F5F5A] hover:border-[#141414] hover:text-[#141414] disabled:opacity-50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {isResetting ? 'Resetting...' : 'Reset'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Package Tabs / Subcategories Management Panel */}
      <section className="bg-white border border-[#E3E3DD] p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E3E3DD] pb-4">
          <div className="flex items-start gap-2.5">
            <Tags className="w-4 h-4 text-[#A97A1D] mt-1 shrink-0" />
            <div>
              <h2 className="font-serif-en text-xl text-[#141414]">
                Package Tabs / Subcategories
              </h2>
              <p className="text-xs text-[#5F5F5A] mt-0.5">
                Rename, add, reorder, hide, or delete tabs shown on{' '}
                <span className="font-mono text-[#141414]">/packages/wedding</span>,{' '}
                <span className="font-mono text-[#141414]">/packages/outdoor</span>, and{' '}
                <span className="font-mono text-[#141414]">/book</span>. Renaming a tab automatically
                updates all linked packages.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {(
            [
              {
                category: 'wedding' as const,
                title: 'Wedding Package Tabs',
                placeholder: 'e.g. Destination or Royal',
                list: weddingTabs,
              },
              {
                category: 'outdoor' as const,
                title: 'Outdoor Package Tabs',
                placeholder: 'e.g. প্রি ওয়েডিং / ডেস্টিনেশন',
                list: outdoorTabs,
              },
            ] as const
          ).map((group) => (
            <div
              key={group.category}
              className="border border-[#E3E3DD] bg-[#F6F6F3]/50 p-4 flex flex-col gap-3.5"
            >
              <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-2.5">
                <h3 className="text-sm font-semibold text-[#141414]">{group.title}</h3>
                <span className="text-[11px] text-[#5F5F5A] tabular-nums">
                  {group.list.length} {group.list.length === 1 ? 'tab' : 'tabs'}
                </span>
              </div>

              {group.list.length === 0 ? (
                <p className="text-xs text-[#5F5F5A] py-3">
                  No tabs yet. Add your first tab below.
                </p>
              ) : (
                <div className="space-y-2">
                  {group.list.map((tabItem, idx) => {
                    const isEditing = renamingTabId === tabItem.id;
                    const isBusy = savingTabId === tabItem.id;
                    const delKey = `tab-${tabItem.id}`;
                    const count = Number(tabItem.packageCount || 0);
                    return (
                      <div
                        key={tabItem.id}
                        className={`bg-white border px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                          tabItem.isActive ? 'border-[#E3E3DD]' : 'border-[#E3E3DD] opacity-70'
                        }`}
                      >
                        {isEditing ? (
                          <div className="flex-1 flex items-center gap-2 min-w-[200px]">
                            <input
                              type="text"
                              value={renameTabValue}
                              onChange={(e) => setRenameTabValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleSaveTabRename(tabItem);
                                } else if (e.key === 'Escape') {
                                  setRenamingTabId(null);
                                }
                              }}
                              autoFocus
                              className="flex-1 border border-[#141414] px-2.5 py-1.5 text-sm font-bn bg-white"
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSaveTabRename(tabItem)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#101010] text-[#E9B949] text-xs font-medium cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingTabId(null)}
                              className="px-2 py-1.5 border border-[#E3E3DD] text-xs text-[#5F5F5A] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex items-center gap-2 flex-wrap">
                              <span className="font-bn text-sm font-medium text-[#141414] break-words">
                                {tabItem.name}
                              </span>
                              <span className="text-[11px] px-2 py-0.5 bg-[#F6F6F3] border border-[#E3E3DD] text-[#5F5F5A] tabular-nums">
                                {count} {count === 1 ? 'package' : 'packages'}
                              </span>
                              {!tabItem.isActive && (
                                <span className="text-[10px] uppercase tracking-[0.12em] px-1.5 py-0.5 border border-[#E3E3DD] text-[#5F5F5A]">
                                  Hidden
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setRenamingTabId(tabItem.id);
                                  setRenameTabValue(tabItem.name);
                                }}
                                title="Rename tab"
                                className="inline-flex items-center gap-1 px-2 py-1 border border-[#E3E3DD] text-xs text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                                Rename
                              </button>

                              <button
                                type="button"
                                disabled={idx === 0 || isBusy}
                                onClick={() => handleMoveTabOrder(group.list, idx, -1)}
                                title="Move tab up"
                                aria-label={`Move ${tabItem.name} up`}
                                className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                disabled={idx === group.list.length - 1 || isBusy}
                                onClick={() => handleMoveTabOrder(group.list, idx, 1)}
                                title="Move tab down"
                                aria-label={`Move ${tabItem.name} down`}
                                className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleToggleTabActive(tabItem)}
                                title={tabItem.isActive ? 'Hide tab' : 'Show tab'}
                                aria-label={tabItem.isActive ? `Hide ${tabItem.name}` : `Show ${tabItem.name}`}
                                className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] cursor-pointer"
                              >
                                {tabItem.isActive ? (
                                  <Eye className="w-3.5 h-3.5 text-emerald-700" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>

                              {confirmDeleteKey === delKey ? (
                                <div className="inline-flex items-center gap-1 border border-red-300 bg-red-50 px-2 py-1 text-xs">
                                  <button
                                    type="button"
                                    disabled={deletingTab}
                                    onClick={() => handleConfirmDeleteTab(tabItem)}
                                    className="text-red-700 font-semibold hover:underline cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(null)}
                                    className="text-[#5F5F5A] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => requestDeleteTab(tabItem)}
                                  title="Delete tab"
                                  aria-label={`Delete ${tabItem.name}`}
                                  className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-red-700 hover:border-red-300 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <form
                onSubmit={(e) => handleCreateTab(group.category, e)}
                className="flex items-center gap-2 pt-1"
              >
                <input
                  type="text"
                  value={newTabNames[group.category]}
                  onChange={(e) =>
                    setNewTabNames((prev) => ({ ...prev, [group.category]: e.target.value }))
                  }
                  placeholder={group.placeholder}
                  className="flex-1 bg-white border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                />
                <button
                  type="submit"
                  disabled={addingTabCat === group.category || !newTabNames[group.category].trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#101010] text-[#E9B949] text-xs uppercase tracking-[0.14em] font-medium hover:bg-[#A97A1D] hover:text-white disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {addingTabCat === group.category ? 'Adding...' : 'Add Tab'}
                </button>
              </form>
            </div>
          ))}
        </div>
      </section>

      {/* Main Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex border border-[#E3E3DD] bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('packages')}
            className={`px-5 py-2 text-xs uppercase tracking-[0.16em] font-medium transition-colors cursor-pointer ${
              tab === 'packages'
                ? 'bg-[#101010] text-[#E9B949]'
                : 'text-[#5F5F5A] hover:text-[#141414]'
            }`}
          >
            Packages ({packages.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('addons')}
            className={`px-5 py-2 text-xs uppercase tracking-[0.16em] font-medium transition-colors cursor-pointer ${
              tab === 'addons'
                ? 'bg-[#101010] text-[#E9B949]'
                : 'text-[#5F5F5A] hover:text-[#141414]'
            }`}
          >
            Add-Ons ({addons.length})
          </button>
        </div>

        {tab === 'packages' && (
          <div className="flex flex-wrap gap-2">
            {(['all', 'wedding', 'outdoor', 'custom'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3.5 py-1.5 text-xs uppercase tracking-[0.14em] border transition-colors cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#000000] text-white border-[#000000]'
                    : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#141414]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {notice && (
        <div className="bg-[#F6F6F3] border border-[#E3E3DD] px-4 py-3 flex items-center justify-between text-sm text-[#141414]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-[#5F5F5A] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 text-sm">{error}</div>
      )}

      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-12 text-center text-sm text-[#5F5F5A]">
          Loading studio catalog...
        </div>
      ) : tab === 'packages' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredPackages.map((pkg) => {
            const delKey = `pkg-${pkg.id}`;
            return (
              <div
                key={pkg.id}
                className={`bg-white border p-6 flex flex-col justify-between gap-4 ${
                  pkg.isActive ? 'border-[#E3E3DD]' : 'border-[#E3E3DD] opacity-65'
                }`}
              >
                <div className="space-y-3">
                  {pkg.coverImageUrl && (
                    <div className="aspect-[16/9] bg-[#F6F6F3] border border-[#E3E3DD] overflow-hidden">
                      <ResilientImage
                        src={pkg.coverImageUrl}
                        alt={pkg.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.16em] text-[#A97A1D] font-semibold">
                        {pkg.category} · {pkg.subCategory} · {pkg.tier}
                      </p>
                      <h3 className="font-bn text-lg font-semibold text-[#141414] mt-0.5">
                        {pkg.title}
                      </h3>
                      {pkg.titleBn && pkg.titleBn !== pkg.title && (
                        <p className="font-bn text-xs text-[#5F5F5A]">{pkg.titleBn}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bn text-xl font-bold text-[#A97A1D] tabular-nums">
                        {pkg.priceDisplay}
                      </p>
                      <p className="text-[11px] text-[#5F5F5A] tabular-nums">
                        {formatBdt(pkg.priceBdt)}
                      </p>
                    </div>
                  </div>

                  {pkg.subtitle && (
                    <p className="font-bn text-xs text-[#5F5F5A]">{pkg.subtitle}</p>
                  )}

                  <div className="text-xs text-[#141414] font-bn space-y-1 bg-[#F6F6F3] p-3 border border-[#E3E3DD]">
                    <p>
                      <span className="text-[#5F5F5A]">Team: </span>
                      {pkg.teamSummary}
                    </p>
                    <p>
                      <span className="text-[#5F5F5A]">Coverage: </span>
                      {pkg.coverageHours || pkg.duration}
                    </p>
                    <p>
                      <span className="text-[#5F5F5A]">Included: </span>
                      {pkg.highlights.length} highlights · {pkg.deliverables.length} deliverables
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E3E3DD]">
                  <div className="flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => togglePackageActive(pkg)}
                      className={`px-2.5 py-1 border cursor-pointer ${
                        pkg.isActive
                          ? 'border-emerald-700 text-emerald-800 bg-emerald-50/70'
                          : 'border-[#E3E3DD] text-[#5F5F5A]'
                      }`}
                    >
                      {pkg.isActive ? 'Active' : 'Hidden'}
                    </button>
                    {(pkg.isPopular || pkg.isFeatured) && (
                      <span className="inline-flex items-center gap-1 text-[#A97A1D] font-semibold">
                        <Star className="w-3.5 h-3.5 fill-[#E9B949]" />
                        Popular
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditPkg(pkg)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E3E3DD] hover:border-[#141414] text-xs text-[#141414] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    {confirmDeleteKey === delKey ? (
                      <div className="inline-flex items-center gap-1.5 border border-red-300 bg-red-50 px-2.5 py-1 text-xs">
                        <button
                          type="button"
                          onClick={() => deletePackage(pkg.id)}
                          className="text-red-700 font-semibold hover:underline cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(null)}
                          className="text-[#5F5F5A] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(delKey)}
                        className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-red-700 hover:border-red-300 cursor-pointer"
                        title="Delete package"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Add-Ons List */
        <div className="bg-white border border-[#E3E3DD] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E3E3DD] bg-[#F6F6F3] text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                  <th className="py-3.5 px-5 font-semibold">Add-On Service</th>
                  <th className="py-3.5 px-4 font-semibold">Price (BDT)</th>
                  <th className="py-3.5 px-4 font-semibold">Visibility</th>
                  <th className="py-3.5 px-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E3DD] text-sm">
                {addons.map((addon) => {
                  const delKey = `addon-${addon.id}`;
                  return (
                    <tr key={addon.id} className="hover:bg-[#F6F6F3]/60">
                      <td className="py-4 px-5">
                        <p className="font-semibold text-[#141414] flex items-center gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-[#A97A1D]" />
                          {addon.name}
                        </p>
                        {addon.nameBn && (
                          <p className="font-bn text-xs text-[#5F5F5A] mt-0.5">{addon.nameBn}</p>
                        )}
                        {addon.description && (
                          <p className="text-xs text-[#5F5F5A] mt-1">{addon.description}</p>
                        )}
                      </td>
                      <td className="py-4 px-4 font-semibold text-[#A97A1D] tabular-nums whitespace-nowrap">
                        {formatBdt(addon.priceBdt)}
                      </td>
                      <td className="py-4 px-4">
                        <button
                          type="button"
                          onClick={() => toggleAddonActive(addon)}
                          className={`px-2.5 py-1 text-xs border cursor-pointer ${
                            addon.isActive
                              ? 'border-emerald-700 text-emerald-800 bg-emerald-50/70'
                              : 'border-[#E3E3DD] text-[#5F5F5A]'
                          }`}
                        >
                          {addon.isActive ? 'Active' : 'Hidden'}
                        </button>
                      </td>
                      <td className="py-4 px-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openEditAddon(addon)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 border border-[#E3E3DD] hover:border-[#141414] text-xs cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          {confirmDeleteKey === delKey ? (
                            <div className="inline-flex items-center gap-1.5 border border-red-300 bg-red-50 px-2 py-1 text-xs">
                              <button
                                type="button"
                                onClick={() => deleteAddon(addon.id)}
                                className="text-red-700 font-semibold cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="text-[#5F5F5A] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(delKey)}
                              className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-red-700 hover:border-red-300 cursor-pointer"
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
        </div>
      )}

      {/* Package Modal */}
      {pkgModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E3E3DD] w-full max-w-2xl my-8">
            <div className="bg-[#101010] text-white px-6 py-5 flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.22em] text-[#E9B949]">
                  Package Catalog
                </p>
                <h2 className="font-serif-en text-2xl mt-0.5">
                  {editingPkg ? 'Edit Package' : 'Create Package'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPkgModalOpen(false)}
                className="text-white/70 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePkg} className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Category
                  </label>
                  <select
                    value={pkgForm.category}
                    onChange={(e) => {
                      const nextCat = e.target.value as 'wedding' | 'outdoor' | 'custom';
                      const nextSub =
                        nextCat === 'wedding'
                          ? weddingTabs[0]?.name || 'Premium'
                          : nextCat === 'outdoor'
                          ? outdoorTabs[0]?.name || 'প্রি ওয়েডিং / পোস্ট ওয়েডিং'
                          : 'Custom';
                      setPkgForm((p) => ({
                        ...p,
                        category: nextCat,
                        subCategory: nextSub,
                      }));
                    }}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm bg-white"
                  >
                    <option value="wedding">Wedding</option>
                    <option value="outdoor">Outdoor</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Subcategory Tab
                  </label>
                  {pkgForm.category === 'custom' ? (
                    <input
                      type="text"
                      value={pkgForm.subCategory}
                      onChange={(e) => setPkgForm((p) => ({ ...p, subCategory: e.target.value }))}
                      placeholder="Custom"
                      className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                    />
                  ) : (() => {
                    const availableTabs =
                      pkgForm.category === 'outdoor' ? outdoorTabs : weddingTabs;
                    const hasCurrent = availableTabs.some(
                      (t) => t.name === pkgForm.subCategory
                    );
                    return (
                      <select
                        value={pkgForm.subCategory}
                        onChange={(e) =>
                          setPkgForm((p) => ({ ...p, subCategory: e.target.value }))
                        }
                        className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn bg-white"
                      >
                        {!hasCurrent && pkgForm.subCategory && (
                          <option value={pkgForm.subCategory}>{pkgForm.subCategory}</option>
                        )}
                        {availableTabs.map((t) => (
                          <option key={t.id} value={t.name}>
                            {t.name}
                            {!t.isActive ? ' (Hidden)' : ''}
                          </option>
                        ))}
                      </select>
                    );
                  })()}
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Tier
                  </label>
                  <select
                    value={pkgForm.tier}
                    onChange={(e) => setPkgForm((p) => ({ ...p, tier: e.target.value }))}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm bg-white"
                  >
                    <option value="Diamond">Diamond</option>
                    <option value="Gold">Gold</option>
                    <option value="Silver">Silver</option>
                    <option value="Special">Special</option>
                    <option value="Custom">Custom</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Package Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={pkgForm.title}
                    onChange={(e) => setPkgForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="e.g., Luxury Signature Package (Diamond)"
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Bengali Title (Optional)
                  </label>
                  <input
                    type="text"
                    value={pkgForm.titleBn}
                    onChange={(e) => setPkgForm((p) => ({ ...p, titleBn: e.target.value }))}
                    placeholder="লাক্সারি প্রিমিয়াম প্যাকেজ"
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Subtitle / Summary
                </label>
                <input
                  type="text"
                  value={pkgForm.subtitle}
                  onChange={(e) => setPkgForm((p) => ({ ...p, subtitle: e.target.value }))}
                  className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Numeric Price (BDT) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={pkgForm.priceBdt}
                    onChange={(e) => {
                      const nextRaw = e.target.value;
                      setPkgForm((p) => {
                        const prevAuto = formatBdt(Number(p.priceBdt) || 0);
                        const prevDisplayTrim = p.priceDisplay.trim();
                        const shouldAutoSync =
                          !prevDisplayTrim ||
                          prevDisplayTrim === prevAuto ||
                          prevDisplayTrim.replace(/[^0-9]/g, '') ===
                            String(Math.max(0, Math.round(Number(p.priceBdt) || 0)));
                        return {
                          ...p,
                          priceBdt: nextRaw,
                          priceDisplay: shouldAutoSync
                            ? nextRaw
                              ? formatBdt(Number(nextRaw) || 0)
                              : ''
                            : p.priceDisplay,
                        };
                      });
                    }}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Display Label (Optional)
                  </label>
                  <input
                    type="text"
                    value={pkgForm.priceDisplay}
                    onChange={(e) => setPkgForm((p) => ({ ...p, priceDisplay: e.target.value }))}
                    placeholder="Auto from numeric BDT"
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    value={pkgForm.sortOrder}
                    onChange={(e) => setPkgForm((p) => ({ ...p, sortOrder: e.target.value }))}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              {/* Optional Package Cover Photo */}
              <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
                      Package Cover Image (Optional)
                    </p>
                    <p className="text-[11px] text-[#5F5F5A] mt-0.5">
                      Uploaded image is saved to persistent DB storage and appears on the package card.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#101010] text-white text-[11px] uppercase tracking-[0.14em] hover:bg-[#A97A1D] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingPkgCover
                        ? 'Uploading...'
                        : pkgForm.coverImageUrl
                        ? 'Change Photo'
                        : 'Upload Photo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        disabled={uploadingPkgCover}
                        onChange={handleUploadPackageCover}
                        className="hidden"
                      />
                    </label>
                    {pkgForm.coverImageUrl && (
                      <button
                        type="button"
                        onClick={() => setPkgForm((p) => ({ ...p, coverImageUrl: '' }))}
                        className="px-2.5 py-1.5 border border-[#E3E3DD] bg-white text-[11px] text-red-700 hover:border-red-300 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
                {pkgForm.coverImageUrl && (
                  <div className="aspect-[16/9] max-h-40 overflow-hidden border border-[#E3E3DD] bg-white">
                    <ResilientImage
                      src={pkgForm.coverImageUrl}
                      alt="Package cover preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Team Summary
                  </label>
                  <input
                    type="text"
                    value={pkgForm.teamSummary}
                    onChange={(e) => setPkgForm((p) => ({ ...p, teamSummary: e.target.value }))}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Coverage Hours / Days
                  </label>
                  <input
                    type="text"
                    value={pkgForm.coverageHours}
                    onChange={(e) => setPkgForm((p) => ({ ...p, coverageHours: e.target.value }))}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                  />
                </div>
              </div>

              {/* Dynamic Feature Lists */}
              {(['highlights', 'deliverables'] as const).map((field) => (
                <div key={field} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
                      {field === 'highlights' ? 'Coverage Highlights' : 'Included Deliverables'}
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setPkgForm((p) => ({ ...p, [field]: [...p[field], ''] }))
                      }
                      className="text-xs text-[#A97A1D] hover:underline cursor-pointer"
                    >
                      + Add Line
                    </button>
                  </div>
                  <div className="space-y-2">
                    {pkgForm[field].map((val, idx) => (
                      <div key={idx} className="flex gap-2">
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => updateListItem(field, idx, e.target.value)}
                          placeholder="Enter feature or deliverable..."
                          className="flex-1 border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                        />
                        {pkgForm[field].length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setPkgForm((p) => ({
                                ...p,
                                [field]: p[field].filter((_, i) => i !== idx),
                              }))
                            }
                            className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:text-red-700 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap gap-6 pt-2 border-t border-[#E3E3DD] text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pkgForm.isPopular}
                    onChange={(e) => setPkgForm((p) => ({ ...p, isPopular: e.target.checked }))}
                    className="accent-[#000000] w-4 h-4"
                  />
                  Mark as Most Popular
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pkgForm.isActive}
                    onChange={(e) => setPkgForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="accent-[#000000] w-4 h-4"
                  />
                  Visible on Public Website
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  onClick={() => setPkgModalOpen(false)}
                  className="px-5 py-2.5 text-xs uppercase tracking-[0.14em] border border-[#E3E3DD] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPkg}
                  className="px-6 py-2.5 text-xs uppercase tracking-[0.16em] bg-[#000000] text-white cursor-pointer"
                >
                  {savingPkg ? 'Saving...' : editingPkg ? 'Save Package' : 'Create Package'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add-On Modal */}
      {addonModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E3E3DD] w-full max-w-lg">
            <div className="bg-[#101010] text-white px-6 py-5 flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.22em] text-[#E9B949]">
                  Optional Studio Upgrade
                </p>
                <h2 className="font-serif-en text-2xl mt-0.5">
                  {editingAddon ? 'Edit Add-On' : 'New Add-On'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAddonModalOpen(false)}
                className="text-white/70 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAddon} className="p-6 space-y-4">
              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Add-On Name (English) *
                </label>
                <input
                  type="text"
                  required
                  value={addonForm.name}
                  onChange={(e) => setAddonForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g., Drone Shot / Aerial Coverage"
                  className="w-full border border-[#E3E3DD] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Bengali Name (Optional)
                </label>
                <input
                  type="text"
                  value={addonForm.nameBn}
                  onChange={(e) => setAddonForm((p) => ({ ...p, nameBn: e.target.value }))}
                  placeholder="ড্রোন শট / এরিয়াল কভারেজ"
                  className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={addonForm.description}
                  onChange={(e) => setAddonForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full border border-[#E3E3DD] px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Price (BDT) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={addonForm.priceBdt}
                    onChange={(e) => setAddonForm((p) => ({ ...p, priceBdt: e.target.value }))}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    value={addonForm.sortOrder}
                    onChange={(e) => setAddonForm((p) => ({ ...p, sortOrder: e.target.value }))}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={addonForm.isActive}
                  onChange={(e) => setAddonForm((p) => ({ ...p, isActive: e.target.checked }))}
                  className="accent-[#000000] w-4 h-4"
                />
                Active & selectable on Book Us
              </label>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  onClick={() => setAddonModalOpen(false)}
                  className="px-5 py-2.5 text-xs uppercase tracking-[0.14em] border border-[#E3E3DD] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAddon}
                  className="px-6 py-2.5 text-xs uppercase tracking-[0.16em] bg-[#000000] text-white cursor-pointer"
                >
                  {savingAddon ? 'Saving...' : editingAddon ? 'Save Add-On' : 'Create Add-On'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Tab with Linked Packages Modal */}
      {deleteTabModal && (() => {
        const siblingTabs = packageTabs.filter(
          (t) => t.category === deleteTabModal.category && t.id !== deleteTabModal.id
        );
        const count = Number(deleteTabModal.packageCount || 0);
        return (
          <div
            className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => !deletingTab && setDeleteTabModal(null)}
          >
            <div
              className="bg-white border border-[#E3E3DD] w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="bg-[#101010] text-white px-6 py-4 flex items-center justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-[#E9B949]">
                    Delete Package Tab
                  </p>
                  <h2 className="font-serif-en text-xl mt-0.5 font-bn">
                    {deleteTabModal.name}
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={deletingTab}
                  onClick={() => setDeleteTabModal(null)}
                  className="text-white/70 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <p className="text-sm text-[#141414]">
                  This tab currently has{' '}
                  <strong className="tabular-nums">{count}</strong>{' '}
                  {count === 1 ? 'package' : 'packages'} assigned to it. Choose how to handle those
                  packages before deleting this tab:
                </p>

                {siblingTabs.length > 0 ? (
                  <div className="space-y-2 bg-[#F6F6F3] border border-[#E3E3DD] p-3.5">
                    <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
                      Move {count} {count === 1 ? 'package' : 'packages'} to another tab
                    </label>
                    <select
                      value={reassignTargetTabId}
                      onChange={(e) => setReassignTargetTabId(e.target.value)}
                      className="w-full bg-white border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                    >
                      {siblingTabs.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={deletingTab || !reassignTargetTabId}
                      onClick={() =>
                        handleConfirmDeleteTab(deleteTabModal, {
                          reassignToTabId: Number(reassignTargetTabId),
                        })
                      }
                      className="w-full py-2.5 bg-[#101010] text-[#E9B949] text-xs uppercase tracking-[0.14em] font-semibold hover:bg-[#A97A1D] hover:text-white disabled:opacity-50 cursor-pointer"
                    >
                      {deletingTab ? 'Moving & Deleting...' : 'Move Packages & Delete Tab'}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-red-800 bg-red-50 border border-red-200 p-3">
                    Cannot delete this tab while packages are still assigned to it and no other tab
                    exists in this category. Add another tab first or delete/move its packages
                    before deleting this tab.
                  </p>
                )}

                <div className="flex items-center justify-end gap-3 pt-2 border-t border-[#E3E3DD]">
                  <button
                    type="button"
                    disabled={deletingTab}
                    onClick={() => setDeleteTabModal(null)}
                    className="px-4 py-2 border border-[#E3E3DD] text-xs text-[#141414] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
