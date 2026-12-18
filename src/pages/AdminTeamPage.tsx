import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  Plus,
  Trash2,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ResilientImage } from '../components/ResilientImage';
import { useAuth } from '../context/AuthContext';
import type { TeamGroupType, TeamMemberRecord } from '../types/cms';

type FilterTab = 'all' | 'founder' | 'member';

interface MemberFormState {
  name: string;
  role: string;
  groupType: TeamGroupType;
  facebookUrl: string;
  instagramUrl: string;
  bio: string;
  isActive: boolean;
}

const INITIAL_FORM: MemberFormState = {
  name: '',
  role: '',
  groupType: 'member',
  facebookUrl: '',
  instagramUrl: '',
  bio: '',
  isActive: true,
};

const ROLE_SUGGESTIONS = [
  'Co-Founder',
  'Director',
  'Lead Photographer',
  'Senior Photographer',
  'Photographer',
  'Lead Cinematographer',
  'Cinematographer',
  'Drone Operator',
  'Photo Editor',
  'Colorist & Video Editor',
  'Album Designer',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isSafeExternalUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function AdminTeamPage() {
  const { authFetch } = useAuth();
  const [members, setMembers] = useState<TeamMemberRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<TeamMemberRecord | null>(null);
  const [form, setForm] = useState<MemberFormState>(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null);
  const [pendingPhotoPreview, setPendingPhotoPreview] = useState<string | null>(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);
  const modalPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Quick inline portrait upload from card
  const [uploadingMemberId, setUploadingMemberId] = useState<number | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const quickPhotoTargetIdRef = useRef<number | null>(null);

  // Drag-and-drop reorder state
  const [dragId, setDragId] = useState<number | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);

  // In-app delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<TeamMemberRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const showToast = useCallback((kind: 'ok' | 'error', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/team-members');
      const data = await res.json();
      if (res.ok && Array.isArray(data.members)) {
        setMembers(data.members);
      } else {
        showToast('error', data?.error || 'Could not load team members.');
      }
    } catch {
      showToast('error', 'Failed to connect to the Team CMS API.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, showToast]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  // Clean up object URL when modal preview changes or unmounts
  useEffect(() => {
    return () => {
      if (pendingPhotoPreview && pendingPhotoPreview.startsWith('blob:')) {
        URL.revokeObjectURL(pendingPhotoPreview);
      }
    };
  }, [pendingPhotoPreview]);

  const counts = useMemo(() => {
    let founders = 0;
    let team = 0;
    for (const m of members) {
      if (m.groupType === 'founder') founders += 1;
      else team += 1;
    }
    return { all: members.length, founder: founders, member: team };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const sorted = [...members].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    if (filterTab === 'all') return sorted;
    return sorted.filter((m) => m.groupType === filterTab);
  }, [members, filterTab]);

  const clearPendingPhoto = () => {
    if (pendingPhotoPreview && pendingPhotoPreview.startsWith('blob:')) {
      URL.revokeObjectURL(pendingPhotoPreview);
    }
    setPendingPhotoFile(null);
    setPendingPhotoPreview(null);
    if (modalPhotoInputRef.current) modalPhotoInputRef.current.value = '';
  };

  const openCreateModal = (defaultGroup?: TeamGroupType) => {
    clearPendingPhoto();
    setEditingMember(null);
    setRemoveExistingPhoto(false);
    setForm({
      ...INITIAL_FORM,
      groupType: defaultGroup || (filterTab === 'founder' ? 'founder' : 'member'),
    });
    setModalOpen(true);
  };

  const openEditModal = (member: TeamMemberRecord) => {
    clearPendingPhoto();
    setEditingMember(member);
    setRemoveExistingPhoto(false);
    setForm({
      name: member.name,
      role: member.role,
      groupType: member.groupType,
      facebookUrl: member.facebookUrl || '',
      instagramUrl: member.instagramUrl || '',
      bio: member.bio || '',
      isActive: member.isActive,
    });
    setModalOpen(true);
  };

  const handleModalFilePick = (file: File | null) => {
    clearPendingPhoto();
    if (!file) return;
    setRemoveExistingPhoto(false);
    setPendingPhotoFile(file);
    setPendingPhotoPreview(URL.createObjectURL(file));
  };

  const uploadPhotoForMember = async (memberId: number, file: File): Promise<boolean> => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await authFetch(`/api/admin/team-members/${memberId}/photo`, {
      method: 'POST',
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) {
      showToast('error', data?.error || 'Portrait photo upload failed.');
      return false;
    }
    return true;
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        role: form.role.trim(),
        groupType: form.groupType,
        facebookUrl: form.facebookUrl.trim() || null,
        instagramUrl: form.instagramUrl.trim() || null,
        bio: form.bio.trim(),
        isActive: form.isActive,
        clearPhoto: editingMember && removeExistingPhoto && !pendingPhotoFile ? true : undefined,
      };

      const url = editingMember
        ? `/api/admin/team-members/${editingMember.id}`
        : '/api/admin/team-members';
      const method = editingMember ? 'PUT' : 'POST';

      const res = await authFetch(url, {
        method,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast('error', data?.error || 'Could not save team member.');
        return;
      }

      const savedId = Number(data?.member?.id || editingMember?.id || 0);
      if (pendingPhotoFile && savedId > 0) {
        const uploaded = await uploadPhotoForMember(savedId, pendingPhotoFile);
        if (!uploaded) {
          await loadMembers();
          return;
        }
      }

      setModalOpen(false);
      clearPendingPhoto();
      await loadMembers();
      showToast(
        'ok',
        editingMember
          ? `Updated "${form.name.trim()}" successfully.`
          : `Added "${form.name.trim()}" to the team.`
      );
    } finally {
      setSaving(false);
    }
  };

  const triggerQuickPhotoUpload = (memberId: number) => {
    quickPhotoTargetIdRef.current = memberId;
    if (quickPhotoInputRef.current) {
      quickPhotoInputRef.current.value = '';
      quickPhotoInputRef.current.click();
    }
  };

  const handleQuickPhotoChange = async (file: File | null) => {
    const memberId = quickPhotoTargetIdRef.current;
    if (!file || !memberId) return;
    setUploadingMemberId(memberId);
    try {
      const ok = await uploadPhotoForMember(memberId, file);
      if (ok) {
        await loadMembers();
        showToast('ok', 'Portrait photo updated & converted to WebP.');
      }
    } finally {
      setUploadingMemberId(null);
      quickPhotoTargetIdRef.current = null;
    }
  };

  const handleToggleActive = async (member: TeamMemberRecord) => {
    const nextVal = !member.isActive;
    const res = await authFetch(`/api/admin/team-members/${member.id}`, {
      method: 'PUT',
      body: JSON.stringify({ isActive: nextVal }),
    });
    if (res.ok) {
      setMembers((prev) =>
        prev.map((m) => (m.id === member.id ? { ...m, isActive: nextVal } : m))
      );
      showToast(
        'ok',
        nextVal ? `"${member.name}" is now visible on /about.` : `"${member.name}" hidden from /about.`
      );
    } else {
      showToast('error', 'Could not update member visibility.');
    }
  };

  const persistOrder = async (orderedSlice: TeamMemberRecord[]) => {
    const updatedOrderMap = new Map<number, number>();
    orderedSlice.forEach((m, idx) => {
      updatedOrderMap.set(m.id, idx + 1);
    });

    setMembers((prev) =>
      prev.map((m) =>
        updatedOrderMap.has(m.id) ? { ...m, sortOrder: updatedOrderMap.get(m.id)! } : m
      )
    );

    const res = await authFetch('/api/admin/team-members/reorder', {
      method: 'POST',
      body: JSON.stringify({
        items: orderedSlice.map((m, idx) => ({ id: m.id, sort_order: idx + 1 })),
      }),
    });
    if (res.ok) {
      showToast('ok', 'Display order saved.');
    } else {
      showToast('error', 'Could not save display order.');
      await loadMembers();
    }
  };

  const moveOrder = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= filteredMembers.length) return;
    const next = [...filteredMembers];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await persistOrder(next);
  };

  const handleCardDrop = async (targetId: number) => {
    if (dragId === null || dragId === targetId) {
      setDragId(null);
      setDragOverId(null);
      return;
    }
    const fromIdx = filteredMembers.findIndex((m) => m.id === dragId);
    const toIdx = filteredMembers.findIndex((m) => m.id === targetId);
    setDragId(null);
    setDragOverId(null);
    if (fromIdx < 0 || toIdx < 0) return;

    const next = [...filteredMembers];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    await persistOrder(next);
  };

  const confirmDeleteMember = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await authFetch(`/api/admin/team-members/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setMembers((prev) => prev.filter((m) => m.id !== deleteTarget.id));
        showToast('ok', `Permanently deleted "${deleteTarget.name}".`);
        setDeleteTarget(null);
      } else {
        const data = await res.json();
        showToast('error', data?.error || 'Could not delete team member.');
      }
    } finally {
      setDeleting(false);
    }
  };

  const previewPhotoUrl = pendingPhotoPreview
    ? pendingPhotoPreview
    : !removeExistingPhoto && editingMember?.photoUrl
    ? editingMember.photoUrl
    : null;

  return (
    <div className="space-y-7">
      {/* Hidden Quick Portrait Upload Input */}
      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        onChange={(e) => {
          void handleQuickPhotoChange(e.target.files?.[0] || null);
        }}
        className="hidden"
      />

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">ABOUT PAGE CMS</p>
          <h1 className="font-serif-en text-3xl text-[#141414]">Team &amp; Founding Members</h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Manage portraits, roles, social links, and display order shown live on the public{' '}
            <a href="/about" target="_blank" rel="noopener noreferrer" className="underline text-[#141414] hover:text-[#A97A1D]">
              /about
            </a>{' '}
            page.
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Team Member
        </button>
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

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E3E3DD] p-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'founder', label: `Founding Members (${counts.founder})` },
              { id: 'member', label: `Team Members (${counts.member})` },
            ] as const
          ).map((tab) => {
            const active = filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilterTab(tab.id)}
                className={`px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#101010] text-[#E9B949]'
                    : 'text-[#5F5F5A] hover:text-[#141414]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="text-xs text-[#5F5F5A] px-2">
          Drag cards or use arrows to reorder
        </span>
      </div>

      {/* Members List / Grid */}
      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-sm text-[#5F5F5A]">
          Loading team members...
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="bg-white border border-[#E3E3DD] p-12 text-center space-y-3">
          <Users className="w-8 h-8 mx-auto text-[#A97A1D]" />
          <h2 className="font-serif-en text-2xl text-[#141414]">
            {filterTab === 'founder'
              ? 'No Founding Members Yet'
              : filterTab === 'member'
              ? 'No Team Members Added Yet'
              : 'No Team Members Yet'}
          </h2>
          <p className="text-sm text-[#5F5F5A] max-w-md mx-auto">
            {filterTab === 'member'
              ? 'Add photographers, cinematographers, and editors here to automatically show the "Our Team" section on /about.'
              : 'Add your founders or crew members with their portrait photos, roles, and social profiles.'}
          </p>
          <button
            type="button"
            onClick={() => openCreateModal(filterTab === 'founder' ? 'founder' : 'member')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add {filterTab === 'founder' ? 'Founding Member' : 'Team Member'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredMembers.map((member, idx) => {
            const isDragOver = dragOverId === member.id && dragId !== member.id;
            const isUploading = uploadingMemberId === member.id;
            return (
              <article
                key={member.id}
                draggable
                onDragStart={() => setDragId(member.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverId(member.id);
                }}
                onDragLeave={() => setDragOverId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleCardDrop(member.id);
                }}
                onDragEnd={() => {
                  setDragId(null);
                  setDragOverId(null);
                }}
                className={`bg-white border flex flex-col justify-between p-5 transition-all ${
                  isDragOver
                    ? 'border-[#A97A1D] ring-2 ring-[#E9B949]/60'
                    : member.isActive
                    ? 'border-[#E3E3DD]'
                    : 'border-[#E3E3DD] opacity-75 bg-[#F6F6F3]/60'
                }`}
              >
                {/* Top Strip: Drag Handle + Group Badge + Visibility */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1 px-2 py-1 bg-[#F6F6F3] border border-[#E3E3DD] text-[11px] text-[#5F5F5A] cursor-grab"
                        title="Drag to reorder"
                      >
                        <GripVertical className="w-3 h-3 text-[#A97A1D]" />
                        <span className="tabular-nums">#{idx + 1}</span>
                      </span>
                      <span
                        className={`px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${
                          member.groupType === 'founder'
                            ? 'bg-[#101010] text-[#E9B949]'
                            : 'bg-[#F6F6F3] border border-[#E3E3DD] text-[#141414]'
                        }`}
                      >
                        {member.groupType === 'founder' ? 'Founding Member' : 'Team Member'}
                      </span>
                    </div>

                    <span
                      className={`text-[11px] font-medium ${
                        member.isActive ? 'text-[#141414]' : 'text-[#A97A1D]'
                      }`}
                    >
                      {member.isActive ? 'Visible' : 'Hidden'}
                    </span>
                  </div>

                  {/* Circular Portrait + Name + Role */}
                  <div className="flex flex-col items-center text-center pt-1">
                    <div className="relative group">
                      <div className="w-28 h-28 rounded-full overflow-hidden border-2 border-[#E3E3DD] bg-[#101010] flex items-center justify-center shadow-sm">
                        {member.photoUrl ? (
                          <ResilientImage
                            src={member.photoUrl}
                            alt={member.name}
                            fallbackTitle={member.name}
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <span className="font-serif-en text-2xl font-bold text-[#E9B949]">
                            {getInitials(member.name)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => triggerQuickPhotoUpload(member.id)}
                        title="Upload / Replace Portrait Photo"
                        className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-[#101010] text-[#E9B949] border-2 border-white flex items-center justify-center hover:bg-[#A97A1D] hover:text-white transition-colors cursor-pointer shadow"
                      >
                        <Camera className="w-4 h-4" />
                      </button>
                    </div>

                    {isUploading && (
                      <p className="text-[11px] text-[#A97A1D] mt-2 font-medium">
                        Uploading &amp; optimizing portrait...
                      </p>
                    )}

                    <h2 className="font-serif-en text-xl text-[#141414] mt-3 leading-snug">
                      {member.name}
                    </h2>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A97A1D] mt-0.5">
                      {member.role}
                    </p>

                    {member.bio && (
                      <p className="text-xs text-[#5F5F5A] mt-2.5 line-clamp-2 max-w-xs">
                        {member.bio}
                      </p>
                    )}

                    {/* Social Links */}
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                      {isSafeExternalUrl(member.facebookUrl) && (
                        <a
                          href={member.facebookUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#F6F6F3] border border-[#E3E3DD] text-xs text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D]"
                        >
                          Facebook
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {isSafeExternalUrl(member.instagramUrl) && (
                        <a
                          href={member.instagramUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#F6F6F3] border border-[#E3E3DD] text-xs text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D]"
                        >
                          Instagram
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Controls */}
                <div className="mt-5 pt-3.5 border-t border-[#E3E3DD] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveOrder(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move ${member.name} up`}
                      className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveOrder(idx, 1)}
                      disabled={idx === filteredMembers.length - 1}
                      aria-label={`Move ${member.name} down`}
                      className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(member)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                        member.isActive
                          ? 'bg-[#F6F6F3] border-[#141414] text-[#141414]'
                          : 'bg-white border-[#E3E3DD] text-[#5F5F5A]'
                      }`}
                      title={member.isActive ? 'Hide from /about' : 'Show on /about'}
                    >
                      {member.isActive ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                      {member.isActive ? 'Hide' : 'Show'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(member)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#E3E3DD] text-xs font-medium text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(member)}
                      aria-label={`Delete ${member.name}`}
                      className="p-1.5 border border-[#E3E3DD] text-[#5F5F5A] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ==================== MODAL: ADD / EDIT TEAM MEMBER ==================== */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => {
            if (!saving) {
              setModalOpen(false);
              clearPendingPhoto();
            }
          }}
        >
          <form
            onSubmit={handleSaveMember}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white border border-[#E3E3DD] p-6 sm:p-8 space-y-5 my-auto"
          >
            <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
              <h2 className="font-serif-en text-2xl text-[#141414]">
                {editingMember ? `Edit ${editingMember.name}` : 'Add Team Member'}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setModalOpen(false);
                  clearPendingPhoto();
                }}
                className="text-[#5F5F5A] hover:text-[#141414] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Portrait Photo Preview & Uploader */}
            <div className="flex flex-col sm:flex-row items-center gap-5 p-4 bg-[#F6F6F3] border border-[#E3E3DD]">
              <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-[#A97A1D]/50 bg-[#101010] shrink-0 flex items-center justify-center">
                {previewPhotoUrl ? (
                  <img
                    src={previewPhotoUrl}
                    alt="Portrait preview"
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <User className="w-9 h-9 text-[#E9B949]/70" />
                )}
              </div>

              <div className="flex-1 space-y-2 text-center sm:text-left">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#141414]">
                  Portrait Photo (Auto-Cropped WebP)
                </p>
                <p className="text-xs text-[#5F5F5A]">
                  Upload a clear portrait photo (JPG, PNG, WebP). Saved cleanly as a circular
                  avatar framed from the top.
                </p>
                <input
                  ref={modalPhotoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  onChange={(e) => handleModalFilePick(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => modalPhotoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#101010] text-[#E9B949] text-xs font-semibold hover:bg-[#A97A1D] hover:text-white cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {previewPhotoUrl ? 'Change Photo' : 'Upload Photo'}
                  </button>
                  {previewPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        clearPendingPhoto();
                        if (editingMember?.photoUrl) setRemoveExistingPhoto(true);
                      }}
                      className="px-3 py-1.5 border border-[#E3E3DD] bg-white text-xs text-[#5F5F5A] hover:text-[#A97A1D] hover:border-[#A97A1D] cursor-pointer"
                    >
                      Remove Photo
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">Full Name *</span>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="e.g. Raju Ahmed"
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm focus:outline-none focus:border-[#A97A1D]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">Role / Designation *</span>
                <input
                  type="text"
                  required
                  list="pk-team-roles"
                  value={form.role}
                  onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
                  placeholder="e.g. Senior Photographer"
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm focus:outline-none focus:border-[#A97A1D]"
                />
                <datalist id="pk-team-roles">
                  {ROLE_SUGGESTIONS.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">Section Group</span>
                <select
                  value={form.groupType}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      groupType: e.target.value === 'founder' ? 'founder' : 'member',
                    }))
                  }
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm bg-white focus:outline-none focus:border-[#A97A1D]"
                >
                  <option value="founder">Founding Member (Top Section)</option>
                  <option value="member">Team Member (Our Team Grid)</option>
                </select>
              </label>

              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2.5 text-sm text-[#141414] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                    className="w-4 h-4 accent-[#A97A1D]"
                  />
                  <span>Active (Visible on /about)</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">
                  Facebook Profile URL (optional)
                </span>
                <input
                  type="url"
                  value={form.facebookUrl}
                  onChange={(e) => setForm((p) => ({ ...p, facebookUrl: e.target.value }))}
                  placeholder="https://www.facebook.com/..."
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm focus:outline-none focus:border-[#A97A1D]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#141414]">
                  Instagram URL (optional)
                </span>
                <input
                  type="url"
                  value={form.instagramUrl}
                  onChange={(e) => setForm((p) => ({ ...p, instagramUrl: e.target.value }))}
                  placeholder="https://www.instagram.com/..."
                  className="w-full px-3 py-2 border border-[#E3E3DD] text-sm focus:outline-none focus:border-[#A97A1D]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#141414]">Short Bio (optional)</span>
              <textarea
                rows={3}
                value={form.bio}
                onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                placeholder="Brief note about specialty, camera craft, or years with PK Photography..."
                className="w-full px-3 py-2 border border-[#E3E3DD] text-sm focus:outline-none focus:border-[#A97A1D]"
              />
            </label>

            <div className="pt-4 border-t border-[#E3E3DD] flex justify-end gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setModalOpen(false);
                  clearPendingPhoto();
                }}
                className="px-5 py-2 border border-[#E3E3DD] text-sm text-[#141414] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {saving
                  ? 'Saving...'
                  : editingMember
                  ? 'Save Changes'
                  : 'Create Member'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MODAL: CONFIRM DELETE ==================== */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => {
            if (!deleting) setDeleteTarget(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white border border-[#E3E3DD] p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[#A97A1D] shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2 className="font-serif-en text-xl text-[#141414]">
                  Delete &ldquo;{deleteTarget.name}&rdquo;?
                </h2>
                <p className="text-sm text-[#5F5F5A] leading-relaxed">
                  This member and their uploaded portrait photo will be permanently removed from the
                  database and will no longer appear on the About page.
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-[#E3E3DD] flex justify-end gap-3">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 border border-[#E3E3DD] text-sm text-[#141414] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteMember}
                className="px-5 py-2 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
