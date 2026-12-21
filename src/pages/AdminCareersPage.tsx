import { AlertTriangle, ExternalLink, Save, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import type { AdminCareerRecord, AdminCareerStatus } from '../types/cms';

const ROLE_FILTERS = [
  'All',
  'Photographer',
  'Cinematographer',
  'Photo Editor',
  'Video Editor',
  'Others',
] as const;

const STATUS_FILTERS: Array<'All' | AdminCareerStatus> = [
  'All',
  'New',
  'Shortlisted',
  'Interviewed',
  'Hired',
  'Rejected',
];

function isSafeExternalUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function AdminCareersPage() {
  const { authFetch } = useAuth();
  const [careers, setCareers] = useState<AdminCareerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [roleFilter, setRoleFilter] = useState<(typeof ROLE_FILTERS)[number]>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | AdminCareerStatus>('All');
  const [noteDrafts, setNoteDrafts] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminCareerRecord | null>(null);
  const [deletingCareer, setDeletingCareer] = useState(false);

  const loadCareers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await authFetch('/api/admin/careers');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to load career applications.');
      const list: AdminCareerRecord[] = data.careers || [];
      setCareers(list);
      const drafts: Record<number, string> = {};
      for (const c of list) drafts[c.id] = c.adminNotes || '';
      setNoteDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load applications.');
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    loadCareers();
  }, [loadCareers]);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingCareer) {
        setPendingDelete(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDelete, deletingCareer]);

  const statusCounts = useMemo(() => {
    const counts: Record<'All' | AdminCareerStatus, number> = {
      All: careers.length,
      New: 0,
      Shortlisted: 0,
      Interviewed: 0,
      Hired: 0,
      Rejected: 0,
    };
    for (const c of careers) {
      if (c.status in counts) {
        counts[c.status] += 1;
      }
    }
    return counts;
  }, [careers]);

  const filtered = useMemo(() => {
    return careers.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (roleFilter === 'All') return true;
      if (roleFilter === 'Others') {
        const standard = ['Photographer', 'Cinematographer', 'Photo Editor', 'Video Editor'];
        return c.roles.some((r) => !standard.includes(r)) || c.roles.includes('Others');
      }
      return c.roles.some((r) => r.toLowerCase().includes(roleFilter.toLowerCase()));
    });
  }, [careers, roleFilter, statusFilter]);

  const handleUpdateCareer = async (
    id: number,
    patch: { status?: AdminCareerStatus; adminNotes?: string }
  ) => {
    setSavingId(id);
    setError('');
    try {
      const res = await authFetch(`/api/admin/careers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to update application.');
      setCareers((prev) =>
        prev.map((c) =>
          c.id === id
            ? {
                ...c,
                status: (data.status as AdminCareerStatus) || c.status,
                adminNotes: data.adminNotes !== undefined ? data.adminNotes : c.adminNotes,
              }
            : c
        )
      );
      setNotice('Application updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setSavingId(null);
    }
  };

  const handleConfirmDeleteCareer = async () => {
    if (!pendingDelete || deletingCareer) return;
    const target = pendingDelete;
    setDeletingCareer(true);
    setError('');
    setNotice('');
    try {
      const res = await authFetch(`/api/admin/careers/${target.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not delete application. Please try again.');
        setPendingDelete(null);
        return;
      }

      setCareers((prev) => prev.filter((item) => item.id !== target.id));
      setNoteDrafts((prev) => {
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
      setPendingDelete(null);
      setNotice(`Permanently deleted application from ${target.applicantName}.`);
    } catch {
      setError('Network error while deleting application. No changes were saved.');
      setPendingDelete(null);
    } finally {
      setDeletingCareer(false);
    }
  };

  return (
    <div className="space-y-7">
      <div className="border-b border-[#E3E3DD] pb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
            Creative Team Recruitment
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414] mt-1">Career Applications</h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Review photographer, cinematographer, and editor applications with portfolio previews and interview notes.
          </p>
        </div>
        {!loading && (
          <p className="text-xs uppercase tracking-[0.14em] text-[#5F5F5A] tabular-nums">
            Showing <strong className="text-[#141414]">{filtered.length}</strong> of{' '}
            <strong className="text-[#141414]">{careers.length}</strong>{' '}
            {careers.length === 1 ? 'application' : 'applications'}
          </p>
        )}
      </div>

      {/* Role & Status Filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mr-1">Role:</span>
          {ROLE_FILTERS.map((role) => (
            <button
              key={role}
              type="button"
              onClick={() => setRoleFilter(role)}
              className={`px-3.5 py-1.5 text-xs uppercase tracking-[0.12em] border transition-colors cursor-pointer ${
                roleFilter === role
                  ? 'bg-[#000000] text-white border-[#000000]'
                  : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#141414]'
              }`}
            >
              {role}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] mr-1">
            Status:
          </span>
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 text-xs border transition-colors cursor-pointer tabular-nums ${
                statusFilter === st
                  ? 'bg-[#101010] text-[#E9B949] border-[#101010]'
                  : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#141414]'
              }`}
            >
              {st} ({statusCounts[st]})
            </button>
          ))}
        </div>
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
          Loading applications...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E3E3DD] p-12 text-center text-sm text-[#5F5F5A]">
          No career applications match the selected filters.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((app) => (
            <div key={app.id} className="bg-white border border-[#E3E3DD] p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#A97A1D] font-semibold">
                    {app.roles.join(' · ')}
                  </p>
                  <h2 className="font-serif-en text-2xl text-[#141414]">{app.applicantName}</h2>
                  <p className="text-xs text-[#5F5F5A] tabular-nums">
                    {app.phone} · {app.email} · {app.city} · {app.experienceYears}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {isSafeExternalUrl(app.portfolioUrl) && (
                    <a
                      href={app.portfolioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#141414] text-xs uppercase tracking-[0.12em] text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
                    >
                      View Portfolio
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                  <select
                    disabled={savingId === app.id || (deletingCareer && pendingDelete?.id === app.id)}
                    value={app.status}
                    onChange={(e) =>
                      handleUpdateCareer(app.id, { status: e.target.value as AdminCareerStatus })
                    }
                    className="border border-[#E3E3DD] bg-white px-3 py-2 text-xs text-[#141414] focus:outline-none focus:border-[#141414]"
                  >
                    <option value="New">New</option>
                    <option value="Shortlisted">Shortlisted</option>
                    <option value="Interviewed">Interviewed</option>
                    <option value="Hired">Hired</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                  <button
                    type="button"
                    disabled={deletingCareer}
                    onClick={() => setPendingDelete(app)}
                    aria-label={`Delete application from ${app.applicantName}`}
                    className="inline-flex items-center gap-1 px-2.5 py-2 border border-red-200 text-red-700 hover:bg-red-600 hover:text-white hover:border-red-600 text-[11px] uppercase tracking-[0.12em] transition-colors cursor-pointer disabled:opacity-50"
                    title="Delete application permanently"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </div>

              {(app.gearSummary || app.coverNote) && (
                <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 text-xs text-[#5F5F5A] space-y-1.5">
                  {app.gearSummary && (
                    <p>
                      <strong className="text-[#141414]">Gear:</strong> {app.gearSummary}
                    </p>
                  )}
                  {app.coverNote && (
                    <p>
                      <strong className="text-[#141414]">Note:</strong> {app.coverNote}
                    </p>
                  )}
                </div>
              )}

              {/* Internal Admin Notes */}
              <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#E3E3DD]">
                <input
                  type="text"
                  value={noteDrafts[app.id] ?? ''}
                  onChange={(e) =>
                    setNoteDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))
                  }
                  placeholder="Add internal interview feedback or test shoot notes..."
                  className="flex-1 border border-[#E3E3DD] px-3 py-2 text-xs text-[#141414] focus:outline-none focus:border-[#141414]"
                />
                <button
                  type="button"
                  disabled={savingId === app.id || (deletingCareer && pendingDelete?.id === app.id)}
                  onClick={() =>
                    handleUpdateCareer(app.id, { adminNotes: noteDrafts[app.id] || '' })
                  }
                  className="inline-flex items-center justify-center gap-1.5 bg-[#000000] hover:bg-[#141414] text-white px-4 py-2 text-xs uppercase tracking-[0.14em] cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5 text-[#E9B949]" />
                  Save Note
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* PERMANENT APPLICATION DELETE CONFIRMATION POPUP */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-career-modal-title"
          onClick={() => {
            if (!deletingCareer) setPendingDelete(null);
          }}
        >
          <div
            className="bg-white border border-[#E3E3DD] w-full max-w-md shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#101010] text-white px-6 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" aria-hidden="true" />
                <h3
                  id="delete-career-modal-title"
                  className="font-serif-en text-xl m-0 text-white"
                >
                  Delete this application permanently?
                </h3>
              </div>
              <button
                type="button"
                disabled={deletingCareer}
                onClick={() => setPendingDelete(null)}
                aria-label="Close confirmation dialog"
                className="text-white/70 hover:text-white cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 space-y-2 text-sm">
                <p className="m-0">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] block">
                    Applicant Name
                  </span>
                  <span className="font-semibold text-[#141414]">
                    {pendingDelete.applicantName}
                  </span>
                </p>
                <p className="m-0">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] block">
                    Role
                  </span>
                  <span className="font-semibold text-[#A97A1D]">
                    {pendingDelete.roles.length > 0
                      ? pendingDelete.roles.join(' · ')
                      : 'General Application'}
                  </span>
                </p>
              </div>

              <p className="text-sm text-red-800 bg-red-50 border border-red-200 p-3.5 leading-relaxed m-0">
                This will <strong>permanently delete</strong> this career application from the
                database. This action cannot be undone.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  disabled={deletingCareer}
                  onClick={() => setPendingDelete(null)}
                  className="px-4 py-2 min-h-[44px] text-xs uppercase tracking-[0.14em] border border-[#E3E3DD] text-[#141414] hover:border-[#141414] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingCareer}
                  onClick={handleConfirmDeleteCareer}
                  className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] text-xs uppercase tracking-[0.14em] font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {deletingCareer ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
