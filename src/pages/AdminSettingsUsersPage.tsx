import {
  Activity,
  Database,
  Download,
  HardDrive,
  Lock,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BrandLogo } from '../components/PublicLayout';
import { SocialPlatformIcon, type SocialPlatformKey } from '../components/SocialLinks';
import { useAuth } from '../context/AuthContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import type { AdminUserRecord, OrphanScanResult, SiteSettingsMap } from '../types/cms';

type SettingsTab = 'brand' | 'tracking' | 'users' | 'backups';

export function AdminSettingsUsersPage() {
  const { user, authFetch } = useAuth();
  const { refreshSettings } = useSiteSettings();
  const isSuperAdmin = user?.role === 'super_admin';

  const [activeTab, setActiveTab] = useState<SettingsTab>(isSuperAdmin ? 'brand' : 'users');
  const [settings, setSettings] = useState<SiteSettingsMap>({});
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(isSuperAdmin);
  const [savingSettings, setSavingSettings] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  // New user creation form
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'super_admin' | 'editor' | 'client'>('editor');
  const [creatingUser, setCreatingUser] = useState(false);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<number | null>(null);

  // Own password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  // Backups, Media Health, Media Blob Backfill & Orphan cleanup
  const [exportingBackup, setExportingBackup] = useState(false);
  const [scanningOrphans, setScanningOrphans] = useState(false);
  const [orphanReport, setOrphanReport] = useState<OrphanScanResult | null>(null);
  const [loadingMediaHealth, setLoadingMediaHealth] = useState(false);
  const [mediaHealth, setMediaHealth] = useState<{
    mediaBlobsCount: number;
    expectedReferencedCount: number;
    storedReferencedCount: number;
    missingInDbCount: number;
    recoverableOnDiskCount: number;
    missingOnDiskCount: number;
    diskUploadCount: number;
    missingSamples: string[];
    lastBackfillAt: string | null;
    lastBackfillSummary: {
      totalCandidates: number;
      imported: number;
      skipped: number;
      missing: number;
      failed: number;
    } | null;
  } | null>(null);
  const [backfillingBlobs, setBackfillingBlobs] = useState(false);
  const backfillStopRef = useRef(false);
  const [backfillProgress, setBackfillProgress] = useState<{
    processed: number;
    total: number;
    batchNumber: number;
  } | null>(null);
  const [backfillReport, setBackfillReport] = useState<{
    totalChecked: number;
    totalCandidates: number;
    imported: number;
    skipped: number;
    missing: number;
    failed: number;
    stoppedEarly?: boolean;
    missingSamples?: string[];
    errors?: Array<{ filePath: string; error: string }>;
  } | null>(null);

  const flash = useCallback((type: 'ok' | 'error', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [sRes, uRes] = await Promise.all([
        authFetch('/api/admin/settings'),
        authFetch('/api/admin/users'),
      ]);
      const [sData, uData] = await Promise.all([sRes.json(), uRes.json()]);
      if (sRes.ok && sData.settings) setSettings(sData.settings);
      if (uRes.ok && Array.isArray(uData.users)) setUsers(uData.users);
    } catch {
      flash('error', 'Failed to load site settings.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, isSuperAdmin, flash]);

  const loadMediaHealth = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoadingMediaHealth(true);
    try {
      const res = await authFetch('/api/admin/media/health');
      const data = await res.json();
      if (res.ok && data.health) {
        setMediaHealth(data.health);
      }
    } catch {
      /* non-fatal */
    } finally {
      setLoadingMediaHealth(false);
    }
  }, [authFetch, isSuperAdmin]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    if (isSuperAdmin && activeTab === 'backups') {
      void loadMediaHealth();
    }
  }, [isSuperAdmin, activeTab, loadMediaHealth]);

  function setField(key: string, value: string) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await authFetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data.error || 'Failed to save site settings.');
        return;
      }
      if (data.settings) setSettings(data.settings);
      await refreshSettings();
      flash('ok', 'Site settings saved and applied live.');
    } catch {
      flash('error', 'Network error saving settings.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function persistSettingPatch(patch: Record<string, string>, okMessage: string) {
    setSettings((prev) => ({ ...prev, ...patch }));
    const saveRes = await authFetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: patch }),
    });
    const saveData = await saveRes.json();
    if (!saveRes.ok) {
      flash('error', saveData.error || 'Could not apply setting update.');
      return;
    }
    if (saveData.settings) setSettings(saveData.settings);
    await refreshSettings();
    flash('ok', okMessage);
  }

  async function handleUploadBrandAsset(
    fieldKey: 'logo_url' | 'favicon_url',
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await authFetch('/api/admin/settings/upload-asset', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data.error || 'Asset upload failed.');
      } else {
        await persistSettingPatch(
          { [fieldKey]: data.url },
          fieldKey === 'logo_url'
            ? 'Brand logo uploaded and applied live across the Admin Panel & Public Site.'
            : 'Favicon uploaded and applied live.'
        );
      }
    } catch {
      flash('error', 'Upload failed.');
    } finally {
      e.target.value = '';
    }
  }

  /* ---------------- RBAC USERS HANDLERS ---------------- */
  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setCreatingUser(true);
    try {
      const res = await authFetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim(),
          password: newPassword,
          role: newRole,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data.error || 'Failed to create user.');
        return;
      }
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('editor');
      flash('ok', `Created ${data.user.role} account for ${data.user.email}.`);
      await loadAdminData();
    } catch {
      flash('error', 'Network error creating user.');
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleUpdateUserRole(target: AdminUserRecord, role: string) {
    const res = await authFetch(`/api/admin/users/${target.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash('error', data.error || 'Could not update user role.');
      return;
    }
    setUsers((prev) => prev.map((u) => (u.id === target.id ? { ...u, role } : u)));
    flash('ok', `Updated role for ${target.email}.`);
  }

  async function handleToggleUserActive(target: AdminUserRecord) {
    const res = await authFetch(`/api/admin/users/${target.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !target.isActive }),
    });
    const data = await res.json();
    if (!res.ok) {
      flash('error', data.error || 'Could not update status.');
      return;
    }
    setUsers((prev) =>
      prev.map((u) => (u.id === target.id ? { ...u, isActive: !u.isActive } : u))
    );
  }

  async function handleDeleteUser(id: number) {
    const res = await authFetch(`/api/admin/users/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      flash('error', data.error || 'Could not delete user.');
      return;
    }
    setConfirmDeleteUserId(null);
    setUsers((prev) => prev.filter((u) => u.id !== id));
    flash('ok', 'User account removed.');
  }

  async function handleChangeOwnPassword(e: FormEvent) {
    e.preventDefault();
    if (nextPassword.length < 8) {
      flash('error', 'New password must be at least 8 characters.');
      return;
    }
    if (nextPassword !== confirmPassword) {
      flash('error', 'Passwords do not match.');
      return;
    }
    setChangingPw(true);
    try {
      const res = await authFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword: nextPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data.error || 'Failed to update password.');
        return;
      }
      setCurrentPassword('');
      setNextPassword('');
      setConfirmPassword('');
      flash('ok', 'Your password has been updated.');
    } catch {
      flash('error', 'Network error updating password.');
    } finally {
      setChangingPw(false);
    }
  }

  /* ---------------- BACKUP & ORPHAN CLEANUP HANDLERS ---------------- */
  async function handleExportBackup() {
    setExportingBackup(true);
    try {
      const res = await authFetch('/api/admin/backup/export');
      if (!res.ok) {
        flash('error', 'Backup export failed.');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `pk-photography-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash('ok', 'Database backup downloaded successfully.');
    } catch {
      flash('error', 'Failed to download backup.');
    } finally {
      setExportingBackup(false);
    }
  }

  async function handleOrphanCleanup(dryRun: boolean) {
    setScanningOrphans(true);
    try {
      const res = await authFetch('/api/admin/backup/cleanup-orphans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun }),
      });
      const data = await res.json();
      if (!res.ok) {
        flash('error', data.error || 'Orphan scan failed.');
        return;
      }
      setOrphanReport(data as OrphanScanResult);
      flash(
        'ok',
        dryRun
          ? `Scanned ${data.totalScannedFiles} upload files — found ${data.orphanCount} orphan(s).`
          : `Removed ${data.orphanCount} orphaned upload file(s).`
      );
    } catch {
      flash('error', 'Network error scanning uploads.');
    } finally {
      setScanningOrphans(false);
    }
  }

  async function handleBackfillMediaBlobs() {
    setBackfillingBlobs(true);
    backfillStopRef.current = false;
    setBackfillProgress({ processed: 0, total: 0, batchNumber: 0 });

    const BATCH_LIMIT = 40;
    let cursor = 0;
    let batchNumber = 0;
    let totalCandidates = 0;
    let totalChecked = 0;
    let imported = 0;
    let skipped = 0;
    let missing = 0;
    let failed = 0;
    const missingSamples: string[] = [];
    const errors: Array<{ filePath: string; error: string }> = [];
    let stoppedEarly = false;

    try {
      for (;;) {
        if (backfillStopRef.current) {
          stoppedEarly = true;
          break;
        }
        batchNumber += 1;
        const res = await authFetch('/api/admin/media/backfill-blobs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cursor,
            limit: BATCH_LIMIT,
            cumulativeSummary: { imported, skipped, missing, failed },
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          flash('error', data.error || 'Media blob backfill failed.');
          return;
        }

        totalCandidates = Number(data.totalCandidates ?? totalCandidates);
        totalChecked += Number(data.processedInBatch ?? data.totalChecked ?? 0);
        imported += Number(data.imported || 0);
        skipped += Number(data.skipped || 0);
        missing += Number(data.missing || 0);
        failed += Number(data.failed || 0);

        if (Array.isArray(data.missingSamples)) {
          for (const m of data.missingSamples) {
            if (missingSamples.length < 60 && typeof m === 'string') {
              missingSamples.push(m);
            }
          }
        }
        if (Array.isArray(data.errors)) {
          for (const e of data.errors) {
            if (
              errors.length < 40 &&
              e &&
              typeof e.filePath === 'string' &&
              typeof e.error === 'string'
            ) {
              errors.push({ filePath: e.filePath, error: e.error });
            }
          }
        }

        const processedSoFar = Number(data.processedSoFar ?? totalChecked);
        setBackfillProgress({
          processed: processedSoFar,
          total: totalCandidates,
          batchNumber,
        });
        setBackfillReport({
          totalChecked,
          totalCandidates,
          imported,
          skipped,
          missing,
          failed,
          stoppedEarly: false,
          missingSamples: [...missingSamples],
          errors: [...errors],
        });

        if (data.done || data.nextCursor === null || data.nextCursor === undefined) {
          break;
        }
        cursor = Number(data.nextCursor);
      }

      setBackfillReport({
        totalChecked,
        totalCandidates,
        imported,
        skipped,
        missing,
        failed,
        stoppedEarly,
        missingSamples,
        errors,
      });

      if (stoppedEarly) {
        flash(
          'ok',
          `Media backfill paused after ${totalChecked}/${totalCandidates}: ${imported} imported, ${skipped} skipped, ${missing} missing.`
        );
      } else if (failed > 0) {
        flash(
          'error',
          `Media backfill finished with ${failed} failure(s): ${imported} imported, ${skipped} skipped, ${missing} missing.`
        );
      } else {
        flash(
          'ok',
          `Media backfill complete (${totalCandidates} checked): ${imported} imported, ${skipped} skipped, ${missing} missing.`
        );
      }
      await loadMediaHealth();
    } catch {
      flash('error', 'Network error running media blob backfill.');
    } finally {
      setBackfillingBlobs(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
          Security, Branding &amp; Infrastructure
        </p>
        <h1 className="font-serif-en text-3xl text-[#141414] mt-1">Users &amp; Site Settings</h1>
        <p className="text-sm text-[#5F5F5A] mt-1">
          {isSuperAdmin
            ? 'Configure brand identity, global image protection, analytics tracking, team RBAC roles, and database backups.'
            : 'Manage your account password and security details.'}
        </p>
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
        {isSuperAdmin && (
          <>
            <button
              type="button"
              onClick={() => setActiveTab('brand')}
              className={`pb-3.5 inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] border-b-2 cursor-pointer ${
                activeTab === 'brand'
                  ? 'border-[#A97A1D] text-[#141414] font-semibold'
                  : 'border-transparent text-[#5F5F5A] hover:text-[#141414]'
              }`}
            >
              <Settings className="w-4 h-4" />
              Brand &amp; Protection
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('tracking')}
              className={`pb-3.5 inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] border-b-2 cursor-pointer ${
                activeTab === 'tracking'
                  ? 'border-[#A97A1D] text-[#141414] font-semibold'
                  : 'border-transparent text-[#5F5F5A] hover:text-[#141414]'
              }`}
            >
              <Activity className="w-4 h-4" />
              Analytics &amp; Alerts
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`pb-3.5 inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] border-b-2 cursor-pointer ${
            activeTab === 'users'
              ? 'border-[#A97A1D] text-[#141414] font-semibold'
              : 'border-transparent text-[#5F5F5A] hover:text-[#141414]'
          }`}
        >
          <Users className="w-4 h-4" />
          {isSuperAdmin ? `Team & Roles (${users.length})` : 'Account Security'}
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('backups')}
            className={`pb-3.5 inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] border-b-2 cursor-pointer ${
              activeTab === 'backups'
                ? 'border-[#A97A1D] text-[#141414] font-semibold'
                : 'border-transparent text-[#5F5F5A] hover:text-[#141414]'
            }`}
          >
            <Database className="w-4 h-4" />
            Backups &amp; Cleanup
          </button>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-center text-sm text-[#5F5F5A]">
          Loading settings...
        </div>
      ) : (
        <>
          {/* ================= TAB 1: BRAND & IMAGE PROTECTION ================= */}
          {isSuperAdmin && activeTab === 'brand' && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white border border-[#E3E3DD] p-6 sm:p-8 space-y-6 text-sm"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Brand Name (English)
                  </label>
                  <input
                    type="text"
                    value={settings.brand_name || ''}
                    onChange={(e) => setField('brand_name', e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Brand Name (Bengali)
                  </label>
                  <input
                    type="text"
                    value={settings.brand_name_bn || ''}
                    onChange={(e) => setField('brand_name_bn', e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-bn"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Primary Phone
                  </label>
                  <input
                    type="text"
                    value={settings.phone || ''}
                    onChange={(e) => setField('phone', e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    WhatsApp Number (Country Code + Digits)
                  </label>
                  <input
                    type="text"
                    value={settings.whatsapp_number || ''}
                    onChange={(e) => setField('whatsapp_number', e.target.value)}
                    placeholder="8801617666229"
                    className="w-full border border-[#E3E3DD] px-3 py-2 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Studio Email
                  </label>
                  <input
                    type="email"
                    value={settings.email || ''}
                    onChange={(e) => setField('email', e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Studio Address
                  </label>
                  <input
                    type="text"
                    value={settings.address || ''}
                    onChange={(e) => setField('address', e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2"
                  />
                </div>
              </div>

              {/* Social Links (7 Platforms — Responsive Grid) */}
              <div className="border-t border-[#E3E3DD] pt-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                  <h2 className="font-serif-en text-xl text-[#141414]">Social Media Links</h2>
                  <p className="text-xs text-[#5F5F5A]">
                    Leave any field blank to hide its icon from the public site.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(
                    [
                      {
                        platform: 'facebook' as SocialPlatformKey,
                        key: 'facebook_url',
                        label: 'Facebook URL',
                        type: 'url',
                        placeholder: 'https://www.facebook.com/...',
                      },
                      {
                        platform: 'instagram' as SocialPlatformKey,
                        key: 'instagram_url',
                        label: 'Instagram URL',
                        type: 'url',
                        placeholder: 'https://www.instagram.com/...',
                      },
                      {
                        platform: 'linkedin' as SocialPlatformKey,
                        key: 'linkedin_url',
                        label: 'LinkedIn URL',
                        type: 'url',
                        placeholder: 'https://www.linkedin.com/...',
                      },
                      {
                        platform: 'flickr' as SocialPlatformKey,
                        key: 'flickr_url',
                        label: 'Flickr URL',
                        type: 'url',
                        placeholder: 'https://www.flickr.com/photos/...',
                      },
                      {
                        platform: 'whatsapp' as SocialPlatformKey,
                        key: 'whatsapp_url',
                        label: 'WhatsApp URL / Number',
                        type: 'text',
                        placeholder: 'https://wa.me/8801617666229 or 01617-666229',
                      },
                      {
                        platform: 'youtube' as SocialPlatformKey,
                        key: 'youtube_url',
                        label: 'YouTube URL',
                        type: 'url',
                        placeholder: 'https://www.youtube.com/@...',
                      },
                      {
                        platform: 'tiktok' as SocialPlatformKey,
                        key: 'tiktok_url',
                        label: 'TikTok URL',
                        type: 'url',
                        placeholder: 'https://www.tiktok.com/@...',
                      },
                    ] as const
                  ).map((item) => (
                    <div key={item.key}>
                      <label className="flex items-center gap-1.5 text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1.5">
                        <SocialPlatformIcon
                          platform={item.platform}
                          className="w-3.5 h-3.5 text-[#141414] shrink-0"
                        />
                        <span>{item.label}</span>
                      </label>
                      <input
                        type={item.type}
                        value={settings[item.key] || ''}
                        onChange={(e) => setField(item.key, e.target.value)}
                        placeholder={item.placeholder}
                        className="w-full border border-[#E3E3DD] px-3 py-2 text-xs focus:outline-none focus:border-[#A97A1D]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Logo & Favicon Upload */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-[#E3E3DD] pt-5">
                <div className="border border-[#E3E3DD] p-4 bg-[#F6F6F3] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs uppercase tracking-[0.14em] text-[#5F5F5A]">
                      Custom Logo URL
                    </span>
                    <div className="flex items-center gap-1.5">
                      {settings.logo_url?.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            void persistSettingPatch(
                              { logo_url: '' },
                              'Custom logo removed. Default brand mark restored.'
                            )
                          }
                          className="px-2 py-1 border border-[#E3E3DD] bg-white text-[11px] uppercase text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#101010] text-white text-[11px] uppercase cursor-pointer hover:bg-[#A97A1D]">
                        <Upload className="w-3 h-3" />
                        Upload
                        <input
                          type="file"
                          accept="image/png,image/webp,image/jpeg"
                          onChange={(e) => handleUploadBrandAsset('logo_url', e)}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                  {settings.logo_url?.trim() && (
                    <div className="bg-[#101010] border border-white/10 px-4 py-3 flex items-center justify-center">
                      <BrandLogo
                        src={settings.logo_url}
                        alt={settings.brand_name || 'Brand Logo'}
                        imgClassName="max-h-11 w-auto object-contain"
                        fallbackVariant="dark"
                        fallbackSize="sm"
                      />
                    </div>
                  )}
                  <input
                    type="text"
                    value={settings.logo_url || ''}
                    onChange={(e) => setField('logo_url', e.target.value)}
                    placeholder="Optional custom logo path"
                    className="w-full bg-white border border-[#E3E3DD] px-3 py-1.5 text-xs"
                  />
                  <label className="flex items-center gap-2.5 pt-1 text-xs text-[#141414] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={settings.admin_show_brand_text !== 'false'}
                      onChange={(e) =>
                        void persistSettingPatch(
                          { admin_show_brand_text: e.target.checked ? 'true' : 'false' },
                          e.target.checked
                            ? 'Brand text enabled beside logo in Admin.'
                            : 'Admin header switched to logo-only mode.'
                        )
                      }
                      className="w-4 h-4 accent-[#A97A1D]"
                    />
                    <span>Show Brand Text Beside Logo in Admin</span>
                  </label>
                </div>
                <div className="border border-[#E3E3DD] p-4 bg-[#F6F6F3] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-[0.14em] text-[#5F5F5A]">
                      Favicon URL
                    </span>
                    <label className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#101010] text-white text-[11px] uppercase cursor-pointer hover:bg-[#A97A1D]">
                      <Upload className="w-3 h-3" />
                      Upload
                      <input
                        type="file"
                        accept="image/png,image/webp,image/jpeg"
                        onChange={(e) => handleUploadBrandAsset('favicon_url', e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                  {settings.favicon_url?.trim() && (
                    <div className="bg-white border border-[#E3E3DD] px-4 py-3 flex items-center justify-center">
                      <img
                        src={settings.favicon_url}
                        alt="Favicon preview"
                        className="w-8 h-8 object-contain"
                      />
                    </div>
                  )}
                  <input
                    type="text"
                    value={settings.favicon_url || ''}
                    onChange={(e) => setField('favicon_url', e.target.value)}
                    placeholder="Optional favicon path"
                    className="w-full bg-white border border-[#E3E3DD] px-3 py-1.5 text-xs"
                  />
                </div>
              </div>

              {/* Global Image Protection Switch */}
              <div className="border-t border-[#E3E3DD] pt-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#A97A1D]" />
                  <h2 className="font-serif-en text-xl text-[#141414]">
                    Global Portfolio Image Protection
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="flex items-start gap-3 border border-[#E3E3DD] p-4 bg-[#F6F6F3] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.right_click_protection === 'true'}
                      onChange={(e) =>
                        setField('right_click_protection', e.target.checked ? 'true' : 'false')
                      }
                      className="mt-1 accent-[#101010] w-4 h-4"
                    />
                    <div>
                      <p className="font-medium text-[#141414]">Block Right-Click on Public Photos</p>
                      <p className="text-xs text-[#5F5F5A] mt-0.5">
                        Prevents right-click context menu &amp; drag-saving on public gallery images
                        immediately when enabled.
                      </p>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 border border-[#E3E3DD] p-4 bg-[#F6F6F3] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.download_protection === 'true'}
                      onChange={(e) =>
                        setField('download_protection', e.target.checked ? 'true' : 'false')
                      }
                      className="mt-1 accent-[#101010] w-4 h-4"
                    />
                    <div>
                      <p className="font-medium text-[#141414]">Global Download Protection Mode</p>
                      <p className="text-xs text-[#5F5F5A] mt-0.5">
                        Disables image drag-download actions on public portfolios while keeping
                        paid store downloads &amp; cleared client ZIPs working.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Custom robots.txt */}
              <div className="border-t border-[#E3E3DD] pt-5 space-y-1.5">
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A]">
                  Customizable /robots.txt
                </label>
                <textarea
                  rows={5}
                  value={settings.robots_txt || ''}
                  onChange={(e) => setField('robots_txt', e.target.value)}
                  className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-6 py-3 bg-[#101010] text-white text-xs uppercase tracking-[0.18em] hover:bg-[#A97A1D] disabled:opacity-50 cursor-pointer"
                >
                  {savingSettings ? 'Saving...' : 'Save Brand & Protection Settings'}
                </button>
              </div>
            </form>
          )}

          {/* ================= TAB 2: ANALYTICS & ALERTS ================= */}
          {isSuperAdmin && activeTab === 'tracking' && (
            <form
              onSubmit={handleSaveSettings}
              className="bg-white border border-[#E3E3DD] p-6 sm:p-8 space-y-6 text-sm"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Google Analytics 4 ID
                  </label>
                  <input
                    type="text"
                    value={settings.ga4_measurement_id || ''}
                    onChange={(e) => setField('ga4_measurement_id', e.target.value)}
                    placeholder="G-XXXXXXXXXX"
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Meta Pixel ID
                  </label>
                  <input
                    type="text"
                    value={settings.meta_pixel_id || ''}
                    onChange={(e) => setField('meta_pixel_id', e.target.value)}
                    placeholder="123456789012345"
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Google Search Console Verification
                  </label>
                  <input
                    type="text"
                    value={settings.gsc_verification_code || ''}
                    onChange={(e) => setField('gsc_verification_code', e.target.value)}
                    placeholder="Verification token"
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="border-t border-[#E3E3DD] pt-5 space-y-4">
                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.email_notifications_enabled !== 'false'}
                    onChange={(e) =>
                      setField('email_notifications_enabled', e.target.checked ? 'true' : 'false')
                    }
                    className="accent-[#101010] w-4 h-4"
                  />
                  <span className="font-medium text-[#141414]">
                    Enable Studio Email Notifications (via Hostinger SMTP .env)
                  </span>
                </label>

                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    1-Click WhatsApp Alert Template (Supports {'{{title}}'} &amp; {'{{message}}'})
                  </label>
                  <textarea
                    rows={2}
                    value={settings.whatsapp_alert_template || ''}
                    onChange={(e) => setField('whatsapp_alert_template', e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-xs font-bn"
                  />
                </div>
              </div>

              <div className="border-t border-[#E3E3DD] pt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Custom Header Snippets (Super Admin Only)
                  </label>
                  <textarea
                    rows={4}
                    value={settings.custom_header_scripts || ''}
                    onChange={(e) => setField('custom_header_scripts', e.target.value)}
                    placeholder="Optional verified analytics snippet"
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Custom Footer Snippets (Super Admin Only)
                  </label>
                  <textarea
                    rows={4}
                    value={settings.custom_footer_scripts || ''}
                    onChange={(e) => setField('custom_footer_scripts', e.target.value)}
                    placeholder="Optional verified chat/widget snippet"
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-6 py-3 bg-[#101010] text-white text-xs uppercase tracking-[0.18em] hover:bg-[#A97A1D] disabled:opacity-50 cursor-pointer"
                >
                  {savingSettings ? 'Saving...' : 'Save Tracking & Notification Settings'}
                </button>
              </div>
            </form>
          )}

          {/* ================= TAB 3: TEAM & RBAC ROLES ================= */}
          {activeTab === 'users' && (
            <div className="space-y-6">
              {isSuperAdmin && (
                <>
                  {/* Add Team User Form */}
                  <form
                    onSubmit={handleCreateUser}
                    className="bg-white border border-[#E3E3DD] p-6 space-y-4 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#A97A1D]" />
                      <h2 className="font-serif-en text-xl text-[#141414]">
                        Add Team Account (RBAC)
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <input
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Full Name *"
                        className="border border-[#E3E3DD] px-3 py-2 text-xs"
                      />
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="Email Address *"
                        className="border border-[#E3E3DD] px-3 py-2 text-xs"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Password (min 8 chars) *"
                        className="border border-[#E3E3DD] px-3 py-2 text-xs"
                      />
                      <select
                        value={newRole}
                        onChange={(e) =>
                          setNewRole(e.target.value as 'super_admin' | 'editor' | 'client')
                        }
                        className="border border-[#E3E3DD] px-3 py-2 text-xs bg-white"
                      >
                        <option value="editor">Editor (Portfolio + Blog/SEO only)</option>
                        <option value="super_admin">Super Admin (Full Access)</option>
                        <option value="client">Client (No Admin Access)</option>
                      </select>
                    </div>

                    <div className="flex items-center justify-between text-xs text-[#5F5F5A]">
                      <span>
                        Editors can manage Portfolio &amp; Galleries and Blog/SEO, and are blocked
                        (403) from Users, Backups, Store Orders, and Payment Settings.
                      </span>
                      <button
                        type="submit"
                        disabled={creatingUser}
                        className="px-5 py-2.5 bg-[#101010] text-white uppercase tracking-[0.16em] hover:bg-[#A97A1D] cursor-pointer shrink-0 ml-4"
                      >
                        {creatingUser ? 'Creating...' : 'Create User'}
                      </button>
                    </div>
                  </form>

                  {/* Users List */}
                  <div className="bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
                    {users.map((u) => {
                      const isSelf = u.id === user?.id;
                      return (
                        <div
                          key={u.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                        >
                          <div>
                            <p className="font-medium text-[#141414]">
                              {u.name}{' '}
                              {isSelf && (
                                <span className="text-[11px] uppercase text-[#A97A1D] ml-1">
                                  (You)
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-[#5F5F5A]">
                              {u.email}{' '}
                              {u.lastLoginAt && (
                                <span className="ml-2">· Last login: {u.lastLoginAt}</span>
                              )}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 text-xs">
                            <select
                              disabled={isSelf}
                              value={u.role}
                              onChange={(e) => handleUpdateUserRole(u, e.target.value)}
                              className="border border-[#E3E3DD] px-2.5 py-1.5 bg-[#F6F6F3] disabled:opacity-60"
                            >
                              <option value="super_admin">super_admin</option>
                              <option value="editor">editor</option>
                              <option value="client">client</option>
                            </select>

                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => handleToggleUserActive(u)}
                              className={`px-2.5 py-1.5 border cursor-pointer disabled:opacity-50 ${
                                u.isActive
                                  ? 'border-[#A97A1D] text-[#A97A1D]'
                                  : 'border-[#E3E3DD] text-[#5F5F5A]'
                              }`}
                            >
                              {u.isActive ? 'Active' : 'Inactive'}
                            </button>

                            {!isSelf &&
                              (confirmDeleteUserId === u.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteUser(u.id)}
                                    className="px-2.5 py-1.5 bg-red-700 text-white cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteUserId(null)}
                                    className="px-2.5 py-1.5 border border-[#E3E3DD] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(u.id)}
                                  className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-red-700 cursor-pointer"
                                  aria-label={`Delete ${u.email}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Change Own Password */}
              <form
                onSubmit={handleChangeOwnPassword}
                className="bg-white border border-[#E3E3DD] p-6 space-y-4 max-w-xl text-sm"
              >
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#A97A1D]" />
                  <h2 className="font-serif-en text-xl text-[#141414]">Change Your Password</h2>
                </div>
                <div className="space-y-3">
                  <input
                    type="password"
                    required
                    placeholder="Current Password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder="New Password (min 8 characters)"
                    value={nextPassword}
                    onChange={(e) => setNextPassword(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder="Confirm New Password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  disabled={changingPw}
                  className="px-5 py-2.5 bg-[#101010] text-[#E9B949] text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] hover:text-white cursor-pointer"
                >
                  {changingPw ? 'Updating...' : 'Update Password'}
                </button>
              </form>
            </div>
          )}

          {/* ================= TAB 4: BACKUPS & ORPHAN CLEANUP ================= */}
          {isSuperAdmin && activeTab === 'backups' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Database Export */}
              <div className="bg-white border border-[#E3E3DD] p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <Database className="w-5 h-5 text-[#A97A1D]" />
                  <h2 className="font-serif-en text-2xl text-[#141414]">
                    One-Click Database Backup
                  </h2>
                </div>
                <p className="text-sm text-[#5F5F5A] leading-relaxed">
                  Export all studio records—albums, media metadata, bookings, packages, client
                  proofing selections, store products, orders, coupons, journal posts, SEO rules,
                  and settings—as a timestamped JSON archive (password hashes safely redacted).
                </p>
                <button
                  type="button"
                  disabled={exportingBackup}
                  onClick={handleExportBackup}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-[#101010] text-white text-xs uppercase tracking-[0.18em] hover:bg-[#A97A1D] disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {exportingBackup ? 'Generating Backup...' : 'Download JSON Backup'}
                </button>
              </div>

              {/* Orphan File Cleanup */}
              <div className="bg-white border border-[#E3E3DD] p-6 space-y-4">
                <div className="flex items-center gap-2.5">
                  <HardDrive className="w-5 h-5 text-[#A97A1D]" />
                  <h2 className="font-serif-en text-2xl text-[#141414]">
                    Orphan Upload File Cleanup
                  </h2>
                </div>
                <p className="text-sm text-[#5F5F5A] leading-relaxed">
                  Safely scans <code className="bg-[#F6F6F3] px-1.5 py-0.5 text-xs">uploads/</code>{' '}
                  for unreferenced images no longer linked to any album, hero slide, blog post, store
                  product, or brand asset.
                </p>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={scanningOrphans}
                    onClick={() => handleOrphanCleanup(true)}
                    className="px-4 py-2.5 border border-[#101010] text-[#101010] text-xs uppercase tracking-[0.16em] hover:bg-[#F6F6F3] cursor-pointer"
                  >
                    {scanningOrphans ? 'Scanning...' : 'Scan uploads/ (Dry Run)'}
                  </button>

                  {orphanReport && orphanReport.orphanCount > 0 && orphanReport.dryRun && (
                    <button
                      type="button"
                      disabled={scanningOrphans}
                      onClick={() => handleOrphanCleanup(false)}
                      className="px-4 py-2.5 bg-red-700 text-white text-xs uppercase tracking-[0.16em] hover:bg-red-800 cursor-pointer"
                    >
                      Delete {orphanReport.orphanCount} Orphan File(s)
                    </button>
                  )}
                </div>

                {orphanReport && (
                  <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 text-xs space-y-2 tabular-nums">
                    <p>
                      Scanned: <strong>{orphanReport.totalScannedFiles}</strong> files · Orphans:{' '}
                      <strong>{orphanReport.orphanCount}</strong> (
                      {(orphanReport.reclaimedBytes / 1024).toFixed(1)} KB{' '}
                      {orphanReport.dryRun ? 'reclaimable' : 'reclaimed'})
                    </p>
                    {orphanReport.orphans.length > 0 && (
                      <ul className="max-h-36 overflow-y-auto space-y-1 font-mono text-[11px] text-[#5F5F5A]">
                        {orphanReport.orphans.map((o) => (
                          <li key={o.relativePath}>
                            {o.relativePath} ({(o.sizeBytes / 1024).toFixed(1)} KB)
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {/* Media Storage Health + Chunked Backfill */}
              <div className="bg-white border border-[#E3E3DD] p-6 space-y-5 lg:col-span-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Upload className="w-5 h-5 text-[#A97A1D]" />
                    <h2 className="font-serif-en text-2xl text-[#141414]">
                      Media Storage Health &amp; Database Backfill (media_blobs)
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={loadingMediaHealth || backfillingBlobs}
                    onClick={() => void loadMediaHealth()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[#E3E3DD] text-xs uppercase tracking-[0.14em] text-[#141414] hover:border-[#A97A1D] disabled:opacity-50 cursor-pointer self-start sm:self-auto"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingMediaHealth ? 'animate-spin' : ''}`} />
                    {loadingMediaHealth ? 'Checking...' : 'Refresh Health'}
                  </button>
                </div>

                {/* Media Health Indicator Metrics */}
                {mediaHealth && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
                    <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-3.5">
                      <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
                        Stored in media_blobs
                      </p>
                      <p className="font-serif-en text-2xl text-[#141414] mt-1">
                        {mediaHealth.mediaBlobsCount.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-[#5F5F5A] mt-0.5">
                        {mediaHealth.storedReferencedCount.toLocaleString()} referenced covered
                      </p>
                    </div>
                    <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-3.5">
                      <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
                        Expected Referenced
                      </p>
                      <p className="font-serif-en text-2xl text-[#141414] mt-1">
                        {mediaHealth.expectedReferencedCount.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-[#5F5F5A] mt-0.5">
                        On disk now: {mediaHealth.diskUploadCount.toLocaleString()}
                      </p>
                    </div>
                    <div
                      className={`border p-3.5 ${
                        mediaHealth.missingInDbCount === 0
                          ? 'bg-emerald-50/60 border-emerald-200'
                          : 'bg-amber-50/70 border-amber-300'
                      }`}
                    >
                      <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
                        Missing in DB
                      </p>
                      <p
                        className={`font-serif-en text-2xl mt-1 ${
                          mediaHealth.missingInDbCount === 0 ? 'text-emerald-800' : 'text-amber-900'
                        }`}
                      >
                        {mediaHealth.missingInDbCount.toLocaleString()}
                      </p>
                      <p className="text-[11px] text-[#5F5F5A] mt-0.5">
                        {mediaHealth.recoverableOnDiskCount.toLocaleString()} ready on disk ·{' '}
                        {mediaHealth.missingOnDiskCount.toLocaleString()} not on disk
                      </p>
                    </div>
                    <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-3.5">
                      <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
                        Last Backfill
                      </p>
                      <p className="text-xs font-medium text-[#141414] mt-1.5">
                        {mediaHealth.lastBackfillAt
                          ? new Date(mediaHealth.lastBackfillAt).toLocaleString()
                          : 'Not yet recorded'}
                      </p>
                      {mediaHealth.lastBackfillSummary && (
                        <p className="text-[11px] text-[#5F5F5A] mt-1">
                          +{mediaHealth.lastBackfillSummary.imported} imported ·{' '}
                          {mediaHealth.lastBackfillSummary.missing} missing
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <p className="text-sm text-[#5F5F5A] leading-relaxed">
                  Imports existing files from{' '}
                  <code className="bg-[#F6F6F3] px-1.5 py-0.5 text-xs">uploads/</code> in safe
                  batches of 40 files at a time into the persistent{' '}
                  <code className="bg-[#F6F6F3] px-1.5 py-0.5 text-xs">media_blobs</code> table so
                  large backup recoveries never time out. Strictly idempotent — re-running skips
                  already-stored files.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={backfillingBlobs}
                    onClick={handleBackfillMediaBlobs}
                    className="inline-flex items-center gap-2 px-5 py-3 bg-[#101010] text-white text-xs uppercase tracking-[0.18em] hover:bg-[#A97A1D] disabled:opacity-50 cursor-pointer"
                  >
                    <Database className="w-4 h-4" />
                    {backfillingBlobs ? 'Running Chunked Backfill...' : 'Run Media Blob Backfill'}
                  </button>

                  {backfillingBlobs && (
                    <button
                      type="button"
                      onClick={() => {
                        backfillStopRef.current = true;
                      }}
                      className="px-4 py-3 border border-red-300 text-red-700 text-xs uppercase tracking-[0.16em] hover:bg-red-50 cursor-pointer"
                    >
                      Pause After Current Batch
                    </button>
                  )}
                </div>

                {backfillingBlobs && backfillProgress && (
                  <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 space-y-2 tabular-nums">
                    <div className="flex items-center justify-between text-xs text-[#141414]">
                      <span>
                        Batch #{backfillProgress.batchNumber} · Processed{' '}
                        <strong>{backfillProgress.processed.toLocaleString()}</strong>
                        {backfillProgress.total > 0 && (
                          <>
                            {' '}
                            of <strong>{backfillProgress.total.toLocaleString()}</strong> files
                          </>
                        )}
                      </span>
                      {backfillProgress.total > 0 && (
                        <span>
                          {Math.min(
                            100,
                            Math.round((backfillProgress.processed / backfillProgress.total) * 100)
                          )}
                          %
                        </span>
                      )}
                    </div>
                    <div className="w-full h-2 bg-[#E3E3DD] overflow-hidden">
                      <div
                        className="h-full bg-[#A97A1D] transition-all duration-300"
                        style={{
                          width: `${
                            backfillProgress.total > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (backfillProgress.processed / backfillProgress.total) * 100
                                  )
                                )
                              : 10
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {backfillReport && (
                  <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 text-xs space-y-2 tabular-nums">
                    <p>
                      Checked: <strong>{backfillReport.totalChecked}</strong>
                      {backfillReport.totalCandidates > 0 && (
                        <> / {backfillReport.totalCandidates}</>
                      )}{' '}
                      · Imported: <strong className="text-emerald-800">{backfillReport.imported}</strong>{' '}
                      · Skipped (already stored): <strong>{backfillReport.skipped}</strong> ·
                      Missing on disk: <strong>{backfillReport.missing}</strong>
                      {backfillReport.failed > 0 && (
                        <>
                          {' '}
                          · Failed:{' '}
                          <strong className="text-red-700">{backfillReport.failed}</strong>
                        </>
                      )}
                      {backfillReport.stoppedEarly && (
                        <span className="ml-2 text-amber-800">(Paused by admin)</span>
                      )}
                    </p>
                    {backfillReport.errors && backfillReport.errors.length > 0 && (
                      <div className="border-t border-red-200 pt-2 space-y-1">
                        <p className="font-semibold text-red-700">Failed Writes (file + error):</p>
                        <ul className="max-h-32 overflow-y-auto space-y-1 font-mono text-[11px] text-red-800">
                          {backfillReport.errors.map((errItem, idx) => (
                            <li key={`${errItem.filePath}-${idx}`}>
                              {errItem.filePath}: {errItem.error}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {backfillReport.missingSamples && backfillReport.missingSamples.length > 0 && (
                      <ul className="max-h-32 overflow-y-auto space-y-1 font-mono text-[11px] text-[#5F5F5A]">
                        {backfillReport.missingSamples.map((m) => (
                          <li key={m}>Missing: {m}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
