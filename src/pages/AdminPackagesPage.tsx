import { Edit3, Image as ImageIcon, Plus, RotateCcw, Sparkles, Star, Trash2, Upload, X } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ResilientImage } from '../components/ResilientImage';
import { useAuth } from '../context/AuthContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { MEDIA } from '../data/brand';
import type { CmsPackage, CmsPackageAddon } from '../types/cms';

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
  const [categoryCovers, setCategoryCovers] = useState<{ wedding: string; outdoor: string }>({
    wedding: '',
    outdoor: '',
  });
  const [uploadingCoverKey, setUploadingCoverKey] = useState<'wedding' | 'outdoor' | null>(null);
  const [resettingCoverKey, setResettingCoverKey] = useState<'wedding' | 'outdoor' | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Package modal
  const [pkgModalOpen, setPkgModalOpen] = useState(false);
  const [editingPkg, setEditingPkg] = useState<CmsPackage | null>(null);
  const [pkgForm, setPkgForm] = useState<PackageFormState>(DEFAULT_PKG_FORM);
  const [savingPkg, setSavingPkg] = useState(false);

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
      const [pRes, aRes] = await Promise.all([
        authFetch('/api/admin/packages'),
        authFetch('/api/admin/package-addons'),
      ]);
      const pData = await pRes.json();
      const aData = await aRes.json();
      if (!pRes.ok) throw new Error(pData?.error || 'Failed to load packages.');
      setPackages(pData.packages || []);
      if (pData.categoryCovers) {
        setCategoryCovers({
          wedding: String(pData.categoryCovers.wedding || ''),
          outdoor: String(pData.categoryCovers.outdoor || ''),
        });
      }
      if (aRes.ok) setAddons(aData.addons || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load packages & add-ons.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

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
    setPkgForm({
      ...DEFAULT_PKG_FORM,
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
      sortOrder: String(pkg.sortOrder || 0),
    });
    setPkgModalOpen(true);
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
                    onChange={(e) =>
                      setPkgForm((p) => ({
                        ...p,
                        category: e.target.value as 'wedding' | 'outdoor' | 'custom',
                        subCategory:
                          e.target.value === 'outdoor'
                            ? 'প্রি ওয়েডিং / পোস্ট ওয়েডিং'
                            : e.target.value === 'custom'
                            ? 'Custom'
                            : 'Premium',
                      }))
                    }
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm bg-white"
                  >
                    <option value="wedding">Wedding</option>
                    <option value="outdoor">Outdoor</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Subcategory
                  </label>
                  <input
                    type="text"
                    value={pkgForm.subCategory}
                    onChange={(e) => setPkgForm((p) => ({ ...p, subCategory: e.target.value }))}
                    placeholder="Premium / Sonaton / Muslim"
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm font-bn"
                  />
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
                    onChange={(e) => setPkgForm((p) => ({ ...p, priceBdt: e.target.value }))}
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
    </div>
  );
}
