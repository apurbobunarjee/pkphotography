import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  List,
  Lock,
  Mail,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import type {
  AdminBookingRecord,
  AdminBookingStatus,
  BlockedDateRecord,
} from '../types/cms';

type ViewMode = 'list' | 'calendar';
type StatusFilter = 'All' | AdminBookingStatus;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const BOOKING_STATUS_OPTIONS: readonly AdminBookingStatus[] = [
  'Pending',
  'Confirmed',
  'Completed',
  'Cancelled',
] as const;

function normalizeBookingStatusValue(raw: unknown): AdminBookingStatus | null {
  const normalized = String(raw ?? '').trim().toLowerCase();
  if (normalized === 'pending') return 'Pending';
  if (normalized === 'confirmed') return 'Confirmed';
  if (normalized === 'completed') return 'Completed';
  if (normalized === 'cancelled' || normalized === 'canceled') return 'Cancelled';
  return null;
}

function formatBdt(amount: number): string {
  return `${Math.max(0, Math.round(amount || 0)).toLocaleString('en-IN')} BDT`;
}

function getMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function buildCalendarDays(year: number, monthIndex: number): Array<{ iso: string; day: number } | null> {
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<{ iso: string; day: number } | null> = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      iso: `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      day: d,
    });
  }
  return cells;
}

export function AdminBookingsPage() {
  const { authFetch } = useAuth();
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [bookings, setBookings] = useState<AdminBookingRecord[]>([]);
  const [blockedDates, setBlockedDates] = useState<BlockedDateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Calendar state
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [selectedDateModal, setSelectedDateModal] = useState<string | null>(null);
  const [blockReason, setBlockReason] = useState<'manual_block' | 'holiday'>('manual_block');
  const [blockNote, setBlockNote] = useState('');
  const [savingBlock, setSavingBlock] = useState(false);

  // Detail Drawer state
  const [activeBookingId, setActiveBookingId] = useState<number | null>(null);
  const [editStatus, setEditStatus] = useState<AdminBookingStatus>('Pending');
  const [editEventDate, setEditEventDate] = useState('');
  const [editTotal, setEditTotal] = useState('0');
  const [editAdvance, setEditAdvance] = useState('0');
  const [editNotes, setEditNotes] = useState('');
  const [savingDrawer, setSavingDrawer] = useState(false);
  const [invoiceBusy, setInvoiceBusy] = useState(false);

  // Per-lead permanent delete confirmation state
  const [pendingDelete, setPendingDelete] = useState<AdminBookingRecord | null>(null);
  const [deletingBooking, setDeletingBooking] = useState(false);

  // Per-row inline status update tracking (prevents concurrent PATCH races & disables active row dropdown)
  const [updatingStatusIds, setUpdatingStatusIds] = useState<Record<number, boolean>>({});
  const [pendingStatusById, setPendingStatusById] = useState<Record<number, AdminBookingStatus>>({});
  const updatingStatusRef = useRef<Set<number>>(new Set());

  const monthKey = useMemo(() => getMonthKey(calYear, calMonth), [calYear, calMonth]);

  const loadBookingsAndDates = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = Boolean(options?.silent);
      if (!silent) {
        setLoading(true);
        setError('');
      }
      try {
        const [bRes, dRes] = await Promise.all([
          authFetch('/api/admin/bookings', { cache: 'no-store' }),
          authFetch(`/api/admin/blocked-dates?month=${monthKey}`, { cache: 'no-store' }),
        ]);
        const bData = await bRes.json();
        const dData = await dRes.json();
        if (!bRes.ok) throw new Error(bData?.error || 'Failed to load bookings.');
        setBookings(bData.bookings || []);
        if (dRes.ok) setBlockedDates(dData.blockedDates || []);
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Unable to load bookings.');
        }
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [authFetch, monthKey]
  );

  useEffect(() => {
    loadBookingsAndDates();
  }, [loadBookingsAndDates]);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingBooking) {
        setPendingDelete(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingDelete, deletingBooking]);

  const activeBooking = useMemo(
    () => bookings.find((b) => b.id === activeBookingId) || null,
    [bookings, activeBookingId]
  );

  const openDrawer = (b: AdminBookingRecord) => {
    setActiveBookingId(b.id);
    setEditStatus(b.status);
    setEditEventDate(b.eventDate || '');
    setEditTotal(String(b.totalAmountBdt || 0));
    setEditAdvance(String(b.advanceAmountBdt || 0));
    setEditNotes(b.adminNotes || '');
    setError('');
  };

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== 'All' && b.status !== statusFilter) return false;
      if (!q) return true;
      return (
        b.clientName.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.bookingCode.toLowerCase().includes(q) ||
        b.packageInterest.toLowerCase().includes(q)
      );
    });
  }, [bookings, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const pending = bookings.filter((b) => b.status === 'Pending').length;
    const confirmed = bookings.filter((b) => b.status === 'Confirmed').length;
    const confirmedRev = bookings
      .filter((b) => b.status === 'Confirmed' || b.status === 'Completed')
      .reduce((acc, b) => acc + (b.totalAmountBdt || 0), 0);
    return { total: bookings.length, pending, confirmed, confirmedRev };
  }, [bookings]);

  const handleQuickStatusChange = async (b: AdminBookingRecord, rawNextStatus: string) => {
    const nextStatus = BOOKING_STATUS_OPTIONS.find((opt) => opt === rawNextStatus);
    if (!nextStatus) return;

    const currentStatus = normalizeBookingStatusValue(b.status) ?? 'Pending';
    if (nextStatus === currentStatus) return;
    if (updatingStatusRef.current.has(b.id)) return;

    updatingStatusRef.current.add(b.id);
    setUpdatingStatusIds((prev) => ({ ...prev, [b.id]: true }));
    setPendingStatusById((prev) => ({ ...prev, [b.id]: nextStatus }));
    setError('');
    setNotice('');

    try {
      const res = await authFetch(`/api/admin/bookings/${b.id}`, {
        method: 'PATCH',
        cache: 'no-store',
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not update booking status.');
        return;
      }

      const confirmedStatus = normalizeBookingStatusValue(data?.status);
      if (!confirmedStatus) {
        setError('Server returned an unexpected booking status. No changes were applied.');
        return;
      }

      setBookings((prev) =>
        prev.map((item) => {
          if (item.id !== b.id) return item;
          const totalAmountBdt =
            typeof data.totalAmountBdt === 'number' ? data.totalAmountBdt : item.totalAmountBdt;
          const advanceAmountBdt =
            typeof data.advanceAmountBdt === 'number'
              ? data.advanceAmountBdt
              : item.advanceAmountBdt;
          return {
            ...item,
            status: confirmedStatus,
            eventDate: typeof data.eventDate === 'string' ? data.eventDate : item.eventDate,
            totalAmountBdt,
            advanceAmountBdt,
            dueAmountBdt: Math.max(0, totalAmountBdt - advanceAmountBdt),
            paymentStatus:
              typeof data.paymentStatus === 'string' ? data.paymentStatus : item.paymentStatus,
            adminNotes: typeof data.adminNotes === 'string' ? data.adminNotes : item.adminNotes,
            invoiceNumber: data.invoice?.invoiceNumber ?? item.invoiceNumber,
            invoiceEmailStatus: data.invoice?.emailStatus ?? item.invoiceEmailStatus,
          };
        })
      );

      if (activeBookingId === b.id) {
        setEditStatus(confirmedStatus);
      }

      if (confirmedStatus === 'Confirmed' && data.invoice) {
        setNotice(
          `Booking ${b.bookingCode} confirmed & date blocked. ${
            data.invoice.previewNote || `Invoice ${data.invoice.invoiceNumber} generated.`
          }`
        );
      } else if (confirmedStatus === 'Confirmed') {
        setNotice(`Booking ${b.bookingCode} confirmed.`);
      } else if (confirmedStatus === 'Cancelled') {
        setNotice(
          `Booking ${b.bookingCode} cancelled — event date freed on availability calendar.`
        );
      } else {
        setNotice(`Updated ${b.bookingCode} status to ${confirmedStatus}.`);
      }

      await loadBookingsAndDates({ silent: true });
    } catch {
      setError('Network error while updating booking status.');
    } finally {
      updatingStatusRef.current.delete(b.id);
      setPendingStatusById((prev) => {
        if (!(b.id in prev)) return prev;
        const next = { ...prev };
        delete next[b.id];
        return next;
      });
      setUpdatingStatusIds((prev) => {
        if (!(b.id in prev)) return prev;
        const next = { ...prev };
        delete next[b.id];
        return next;
      });
    }
  };

  const handleSaveDrawer = async (overrideStatus?: AdminBookingStatus, forceEmail = false) => {
    if (!activeBooking) return;
    setSavingDrawer(true);
    setError('');
    try {
      const nextStatus = overrideStatus || editStatus;
      const res = await authFetch(`/api/admin/bookings/${activeBooking.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          eventDate: editEventDate.trim() || activeBooking.eventDate,
          totalAmountBdt: Math.max(0, Math.round(Number(editTotal) || 0)),
          advanceAmountBdt: Math.max(0, Math.round(Number(editAdvance) || 0)),
          adminNotes: editNotes,
          sendEmail: forceEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not update booking.');
        return;
      }
      setEditStatus(nextStatus);
      setNotice(
        data.invoice?.previewNote ||
          `Saved changes for ${activeBooking.bookingCode}.`
      );
      await loadBookingsAndDates();
    } catch {
      setError('Network error while saving booking details.');
    } finally {
      setSavingDrawer(false);
    }
  };

  const handleGenerateOrResendInvoice = async (booking: AdminBookingRecord) => {
    setInvoiceBusy(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/bookings/${booking.id}/invoice`, {
        method: 'POST',
        body: JSON.stringify({ sendEmail: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Failed to generate invoice.');
      setNotice(data.invoice?.previewNote || `Invoice ${data.invoice?.invoiceNumber} ready.`);
      await loadBookingsAndDates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate invoice.');
    } finally {
      setInvoiceBusy(false);
    }
  };

  const handleDownloadPdf = async (booking: AdminBookingRecord) => {
    setInvoiceBusy(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/bookings/${booking.id}/invoice.pdf`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d?.error || 'Could not download PDF invoice.');
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `PK-Photography-${booking.invoiceNumber || booking.bookingCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objUrl);
      await loadBookingsAndDates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF download failed.');
    } finally {
      setInvoiceBusy(false);
    }
  };

  const handleConfirmDeleteBooking = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setDeletingBooking(true);
    setError('');
    setNotice('');
    try {
      const res = await authFetch(`/api/admin/bookings/${target.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Could not delete booking. Please try again.');
        setPendingDelete(null);
        return;
      }

      setBookings((prev) => prev.filter((item) => item.id !== target.id));
      setBlockedDates((prev) => prev.filter((d) => d.bookingId !== target.id));
      if (activeBookingId === target.id) {
        setActiveBookingId(null);
      }
      setPendingDelete(null);

      const extras: string[] = [];
      if (Number(data?.deletedInvoices || 0) > 0) extras.push('linked invoice removed');
      if (Number(data?.releasedBlockedDates || 0) > 0) extras.push('blocked calendar date released');
      setNotice(
        `Permanently deleted booking ${target.bookingCode} (${target.clientName})${
          extras.length > 0 ? ` — ${extras.join(', ')}.` : '.'
        }`
      );
    } catch {
      setError('Network error while deleting booking. No changes were saved.');
      setPendingDelete(null);
    } finally {
      setDeletingBooking(false);
    }
  };

  // Calendar Map & Actions
  const blockedMap = useMemo(() => {
    const map = new Map<string, BlockedDateRecord>();
    for (const d of blockedDates) {
      map.set(d.eventDate, d);
    }
    return map;
  }, [blockedDates]);

  const calendarCells = useMemo(() => buildCalendarDays(calYear, calMonth), [calYear, calMonth]);
  const monthLabel = new Date(calYear, calMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const stepMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const handleCalendarCellClick = (iso: string) => {
    const existing = blockedMap.get(iso);
    if (existing && existing.reason === 'booked' && existing.bookingId) {
      const found = bookings.find((b) => b.id === existing.bookingId);
      if (found) {
        openDrawer(found);
        return;
      }
    }
    setSelectedDateModal(iso);
    setBlockReason(existing?.reason === 'holiday' ? 'holiday' : 'manual_block');
    setBlockNote(existing?.note || '');
  };

  const handleSaveDateBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDateModal) return;
    setSavingBlock(true);
    setError('');
    try {
      const res = await authFetch('/api/admin/blocked-dates', {
        method: 'POST',
        body: JSON.stringify({
          eventDate: selectedDateModal,
          reason: blockReason,
          note: blockNote.trim() || (blockReason === 'holiday' ? 'Studio Holiday' : 'Manually Blocked'),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not block date.');
      setSelectedDateModal(null);
      setNotice(`Date ${selectedDateModal} blocked on public calendar.`);
      await loadBookingsAndDates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to block date.');
    } finally {
      setSavingBlock(false);
    }
  };

  const handleUnblockDate = async (iso: string) => {
    setSavingBlock(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/blocked-dates/${encodeURIComponent(iso)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not unblock date.');
      setSelectedDateModal(null);
      setNotice(`Date ${iso} is now available again.`);
      await loadBookingsAndDates();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unblock date.');
    } finally {
      setSavingBlock(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E3E3DD] pb-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
            Studio Operations & Billing
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414] mt-1">
            Bookings, Calendar &amp; Invoices
          </h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Confirming a booking automatically blocks that date on /book and generates a luxury Black &amp; Gold PDF invoice.
          </p>
        </div>

        <div className="inline-flex border border-[#E3E3DD] bg-white p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase tracking-[0.14em] cursor-pointer ${
              viewMode === 'list' ? 'bg-[#101010] text-[#E9B949]' : 'text-[#5F5F5A] hover:text-[#141414]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            Quotations
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase tracking-[0.14em] cursor-pointer ${
              viewMode === 'calendar' ? 'bg-[#101010] text-[#E9B949]' : 'text-[#5F5F5A] hover:text-[#141414]'
            }`}
          >
            <CalendarIcon className="w-3.5 h-3.5" />
            Availability Calendar
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E3E3DD] p-5">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">Total Requests</p>
          <p className="font-serif-en text-3xl text-[#141414] mt-2 tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-white border border-[#E3E3DD] p-5">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">Pending Review</p>
          <p className="font-serif-en text-3xl text-[#A97A1D] mt-2 tabular-nums">{stats.pending}</p>
        </div>
        <div className="bg-white border border-[#E3E3DD] p-5">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">Confirmed Dates</p>
          <p className="font-serif-en text-3xl text-emerald-800 mt-2 tabular-nums">{stats.confirmed}</p>
        </div>
        <div className="bg-white border border-[#E3E3DD] p-5">
          <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">Confirmed Volume</p>
          <p className="font-serif-en text-2xl text-[#141414] mt-2 tabular-nums">
            {formatBdt(stats.confirmedRev)}
          </p>
        </div>
      </div>

      {notice && (
        <div className="bg-[#F6F6F3] border border-[#E3E3DD] px-4 py-3 flex items-center justify-between gap-4 text-sm text-[#141414]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="text-[#5F5F5A] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 text-sm">{error}</div>
      )}

      {/* VIEW 1: BOOKINGS LIST & QUOTATIONS */}
      {viewMode === 'list' ? (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(['All', 'Pending', 'Confirmed', 'Completed', 'Cancelled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3.5 py-1.5 text-xs uppercase tracking-[0.14em] border transition-colors cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#000000] text-white border-[#000000]'
                      : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#141414]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-[#5F5F5A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search client, phone, PK-2026..."
                className="w-full bg-white border border-[#E3E3DD] pl-9 pr-3 py-2 text-xs text-[#141414] focus:outline-none focus:border-[#141414]"
              />
            </div>
          </div>

          <div className="bg-white border border-[#E3E3DD] overflow-hidden">
            {loading ? (
              <div className="p-12 text-center text-sm text-[#5F5F5A]">Loading bookings...</div>
            ) : filteredBookings.length === 0 ? (
              <div className="p-12 text-center text-sm text-[#5F5F5A]">
                No booking inquiries match your current filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E3E3DD] bg-[#F6F6F3] text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                      <th className="py-3.5 px-5 font-semibold">Ref & Client</th>
                      <th className="py-3.5 px-4 font-semibold">Event & Date</th>
                      <th className="py-3.5 px-4 font-semibold">Package & Add-Ons</th>
                      <th className="py-3.5 px-4 font-semibold">Quotation (BDT)</th>
                      <th className="py-3.5 px-4 font-semibold">Status</th>
                      <th className="py-3.5 px-5 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3E3DD] text-sm">
                    {filteredBookings.map((b) => (
                      <tr key={b.id} className="hover:bg-[#F6F6F3]/60 align-top">
                        <td className="py-4 px-5">
                          <p className="font-mono text-xs text-[#A97A1D] font-semibold">
                            {b.bookingCode}
                          </p>
                          <p className="font-semibold text-[#141414] mt-0.5">{b.clientName}</p>
                          <p className="text-xs text-[#5F5F5A] tabular-nums">{b.phone}</p>
                          {b.email && <p className="text-[11px] text-[#5F5F5A]">{b.email}</p>}
                        </td>

                        <td className="py-4 px-4">
                          <p className="font-semibold text-[#141414] tabular-nums">{b.eventDate}</p>
                          <p className="text-xs text-[#5F5F5A] mt-0.5">{b.shootTypes.join(', ')}</p>
                          <p className="text-xs text-[#5F5F5A]">{b.venue}</p>
                        </td>

                        <td className="py-4 px-4 max-w-xs">
                          <p className="font-bn text-xs font-medium text-[#141414]">
                            {b.packageInterest}
                          </p>
                          {b.addons.length > 0 && (
                            <p className="text-[11px] text-[#5F5F5A] mt-1">
                              + {b.addons.map((a) => a.name).join(', ')}
                            </p>
                          )}
                          {b.invoiceNumber && (
                            <p className="font-mono text-[11px] text-[#A97A1D] mt-1">
                              {b.invoiceNumber}
                            </p>
                          )}
                        </td>

                        <td className="py-4 px-4 tabular-nums">
                          <p className="font-semibold text-[#141414]">
                            {b.totalAmountBdt > 0 ? formatBdt(b.totalAmountBdt) : 'Custom Quote'}
                          </p>
                          <p className="text-xs text-[#5F5F5A] mt-0.5">
                            Adv: {formatBdt(b.advanceAmountBdt)}
                          </p>
                          <p className="text-[11px] uppercase tracking-[0.12em] text-[#A97A1D] mt-0.5">
                            {b.paymentStatus}
                          </p>
                        </td>

                        <td className="py-4 px-4">
                          <select
                            aria-label={`Booking status for ${b.bookingCode}`}
                            value={
                              pendingStatusById[b.id] ??
                              normalizeBookingStatusValue(b.status) ??
                              'Pending'
                            }
                            disabled={Boolean(updatingStatusIds[b.id])}
                            onChange={(e) => {
                              const selectedStatus = e.target.value;
                              void handleQuickStatusChange(b, selectedStatus);
                            }}
                            className="border border-[#E3E3DD] bg-white px-2.5 py-1.5 text-xs text-[#141414] focus:outline-none focus:border-[#141414] disabled:opacity-50 disabled:cursor-wait"
                          >
                            {BOOKING_STATUS_OPTIONS.map((statusOption) => (
                              <option key={statusOption} value={statusOption}>
                                {statusOption}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-4 px-5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openDrawer(b)}
                              className="px-3 py-1.5 bg-[#000000] hover:bg-[#141414] text-white text-[11px] uppercase tracking-[0.14em] cursor-pointer"
                            >
                              Manage
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDelete(b)}
                              aria-label={`Delete booking ${b.bookingCode} for ${b.clientName}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-red-200 text-red-700 hover:bg-red-600 hover:text-white hover:border-red-600 text-[11px] uppercase tracking-[0.12em] transition-colors cursor-pointer"
                              title="Delete booking permanently"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadPdf(b)}
                              className="p-1.5 border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                              title="Download PDF Invoice"
                              aria-label={`Download PDF invoice for ${b.bookingCode}`}
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* VIEW 2: INTERACTIVE MONTHLY AVAILABILITY CALENDAR */
        <div className="bg-white border border-[#E3E3DD] p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                className="p-2 border border-[#E3E3DD] hover:border-[#141414] cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h2 className="font-serif-en text-2xl text-[#141414] min-w-[190px] text-center">
                {monthLabel}
              </h2>
              <button
                type="button"
                onClick={() => stepMonth(1)}
                className="p-2 border border-[#E3E3DD] hover:border-[#141414] cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-[#5F5F5A]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 bg-[#E9B949] inline-block" />
                Confirmed Booking
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 bg-[#101010] inline-block" />
                Manually Blocked / Holiday
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 bg-white border border-[#E3E3DD] inline-block" />
                Available (Click to Block)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] py-2 font-semibold"
              >
                {wd}
              </div>
            ))}

            {calendarCells.map((cell, i) => {
              if (!cell) {
                return <div key={`empty-${i}`} className="h-24 bg-[#F6F6F3]/40" />;
              }
              const blk = blockedMap.get(cell.iso);
              const isConfirmed = blk?.reason === 'booked';
              const isManual = blk && !isConfirmed;

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => handleCalendarCellClick(cell.iso)}
                  className={`h-24 p-2.5 border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                    isConfirmed
                      ? 'bg-[#E9B949]/20 border-[#A97A1D] text-[#141414]'
                      : isManual
                      ? 'bg-[#101010] border-[#101010] text-white'
                      : 'bg-white border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D]'
                  }`}
                >
                  <span className="text-sm font-semibold tabular-nums">{cell.day}</span>
                  {blk ? (
                    <div className="space-y-0.5 overflow-hidden">
                      <p
                        className={`text-[10px] uppercase tracking-[0.12em] font-semibold truncate ${
                          isConfirmed ? 'text-[#A97A1D]' : 'text-[#E9B949]'
                        }`}
                      >
                        {isConfirmed ? 'Booked' : blk.reason === 'holiday' ? 'Holiday' : 'Blocked'}
                      </p>
                      <p
                        className={`text-[11px] truncate ${
                          isConfirmed ? 'text-[#141414]' : 'text-white/75'
                        }`}
                      >
                        {blk.clientName || blk.note}
                      </p>
                    </div>
                  ) : (
                    <span className="text-[10px] text-[#5F5F5A]">Open</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* MANUAL BLOCK / UNBLOCK DATE MODAL */}
      {selectedDateModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E3E3DD] w-full max-w-md">
            <div className="bg-[#101010] text-white px-6 py-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#E9B949]">
                  Availability Override
                </p>
                <h3 className="font-serif-en text-xl tabular-nums">{selectedDateModal}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDateModal(null)}
                className="text-white/70 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDateBlock} className="p-6 space-y-4">
              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Block Reason
                </label>
                <select
                  value={blockReason}
                  onChange={(e) =>
                    setBlockReason(e.target.value as 'manual_block' | 'holiday')
                  }
                  className="w-full border border-[#E3E3DD] px-3 py-2 text-sm bg-white"
                >
                  <option value="manual_block">Manual Studio Block</option>
                  <option value="holiday">Studio Holiday / Unavailable</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Internal Note (Not shown publicly)
                </label>
                <input
                  type="text"
                  value={blockNote}
                  onChange={(e) => setBlockNote(e.target.value)}
                  placeholder="e.g., Outstation shoot in Sylhet"
                  className="w-full border border-[#E3E3DD] px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#E3E3DD]">
                {blockedMap.has(selectedDateModal) ? (
                  <button
                    type="button"
                    disabled={savingBlock}
                    onClick={() => handleUnblockDate(selectedDateModal)}
                    className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.14em] text-red-700 hover:underline cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Unblock Date
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedDateModal(null)}
                    className="px-4 py-2 text-xs border border-[#E3E3DD] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingBlock}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs uppercase tracking-[0.14em] bg-[#000000] text-white cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#E9B949]" />
                    Block Date
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BOOKING DETAIL DRAWER */}
      {activeBooking && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex justify-end"
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveBookingId(null)}
        >
          <div
            className="w-full max-w-xl bg-white h-full overflow-y-auto flex flex-col justify-between"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="bg-[#101010] text-white px-6 py-5 flex items-start justify-between gap-4 sticky top-0 z-10">
                <div>
                  <p className="font-mono text-xs text-[#E9B949]">{activeBooking.bookingCode}</p>
                  <h2 className="font-serif-en text-2xl mt-0.5">{activeBooking.clientName}</h2>
                  <p className="text-xs text-white/70 mt-0.5 tabular-nums">
                    {activeBooking.phone}
                    {activeBooking.email ? ` · ${activeBooking.email}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveBookingId(null)}
                  className="text-white/70 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-6">
                {/* Package & Add-Ons Breakdown */}
                <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 space-y-2 text-xs">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#A97A1D] font-semibold">
                    Requested Coverage
                  </p>
                  <p className="font-bn text-sm font-semibold text-[#141414]">
                    {activeBooking.packageInterest}
                  </p>
                  <p className="text-[#5F5F5A]">
                    Events: <span className="text-[#141414]">{activeBooking.shootTypes.join(', ')}</span>
                  </p>
                  <p className="text-[#5F5F5A]">
                    Venue: <span className="text-[#141414]">{activeBooking.venue}</span>
                  </p>
                  {activeBooking.addons.length > 0 && (
                    <div className="pt-2 border-t border-[#E3E3DD] space-y-1">
                      <p className="font-semibold text-[#141414]">Selected Add-Ons:</p>
                      {activeBooking.addons.map((a, idx) => (
                        <div key={idx} className="flex justify-between text-[#5F5F5A] tabular-nums">
                          <span>{a.name}</span>
                          <span className="text-[#141414] font-medium">{formatBdt(a.priceBdt)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {activeBooking.notes && (
                    <p className="pt-2 border-t border-[#E3E3DD] text-[#5F5F5A]">
                      Client Notes: <span className="text-[#141414]">{activeBooking.notes}</span>
                    </p>
                  )}
                </div>

                {/* Quotation & Status Form */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                      Booking Status
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as AdminBookingStatus)}
                      className="w-full border border-[#E3E3DD] px-3 py-2 text-sm bg-white"
                    >
                      <option value="Pending">Pending</option>
                      <option value="Confirmed">Confirmed (Auto-Blocks Date)</option>
                      <option value="Completed">Completed</option>
                      <option value="Cancelled">Cancelled (Frees Date)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                      Event Date (YYYY-MM-DD)
                    </label>
                    <input
                      type="date"
                      value={/^\d{4}-\d{2}-\d{2}$/.test(editEventDate) ? editEventDate : ''}
                      onChange={(e) => setEditEventDate(e.target.value)}
                      className="w-full border border-[#E3E3DD] px-3 py-2 text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                      Total Quotation (BDT)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editTotal}
                      onChange={(e) => setEditTotal(e.target.value)}
                      className="w-full border border-[#E3E3DD] px-3 py-2 text-sm tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                      Advance Received (BDT)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editAdvance}
                      onChange={(e) => setEditAdvance(e.target.value)}
                      className="w-full border border-[#E3E3DD] px-3 py-2 text-sm tabular-nums"
                    />
                  </div>
                </div>

                <div className="bg-[#101010] text-white px-4 py-3 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-white/70 uppercase tracking-[0.14em]">Balance Due</span>
                  <span className="text-base font-bold text-[#E9B949]">
                    {formatBdt(Math.max(0, (Number(editTotal) || 0) - (Number(editAdvance) || 0)))}
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Internal Studio Notes
                  </label>
                  <textarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Assigned photographers, transport arrangement, custom discount reason..."
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="button"
                  disabled={savingDrawer}
                  onClick={() => handleSaveDrawer()}
                  className="w-full py-2.5 bg-[#141414] hover:bg-[#000000] text-white text-xs uppercase tracking-[0.16em] font-medium cursor-pointer"
                >
                  {savingDrawer ? 'Saving...' : 'Save Quotation & Notes'}
                </button>

                {/* Invoice & Contract Actions */}
                <div className="border-t border-[#E3E3DD] pt-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] uppercase tracking-[0.16em] text-[#A97A1D] font-semibold">
                      Invoice &amp; Digital Contract
                    </p>
                    {activeBooking.invoiceNumber && (
                      <span className="font-mono text-xs text-[#141414]">
                        {activeBooking.invoiceNumber}
                        {activeBooking.invoiceEmailStatus
                          ? ` · ${activeBooking.invoiceEmailStatus}`
                          : ''}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={savingDrawer}
                      onClick={() => handleSaveDrawer('Confirmed', true)}
                      className="inline-flex items-center justify-center gap-2 bg-[#E9B949] hover:bg-[#d8a634] text-black font-semibold px-4 py-2.5 text-xs uppercase tracking-[0.12em] cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirm &amp; Generate Invoice
                    </button>

                    <button
                      type="button"
                      disabled={invoiceBusy}
                      onClick={() => handleDownloadPdf(activeBooking)}
                      className="inline-flex items-center justify-center gap-2 bg-[#000000] hover:bg-[#141414] text-white px-4 py-2.5 text-xs uppercase tracking-[0.12em] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#E9B949]" />
                      Download Invoice PDF
                    </button>

                    <Link
                      to={`/admin/bookings/${activeBooking.id}/contract`}
                      className="inline-flex items-center justify-center gap-2 border border-[#141414] text-[#141414] hover:bg-[#141414] hover:text-white px-4 py-2.5 text-xs uppercase tracking-[0.12em] transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Open Bilingual Contract
                    </Link>

                    <button
                      type="button"
                      disabled={invoiceBusy}
                      onClick={() => handleGenerateOrResendInvoice(activeBooking)}
                      className="inline-flex items-center justify-center gap-2 border border-[#E3E3DD] hover:border-[#141414] text-[#141414] px-4 py-2.5 text-xs uppercase tracking-[0.12em] cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#A97A1D]" />
                      Resend Email
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PERMANENT BOOKING DELETE CONFIRMATION POPUP */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-booking-modal-title"
          onClick={() => {
            if (!deletingBooking) setPendingDelete(null);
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
                  id="delete-booking-modal-title"
                  className="font-serif-en text-xl m-0 text-white"
                >
                  Delete Booking Lead?
                </h3>
              </div>
              <button
                type="button"
                disabled={deletingBooking}
                onClick={() => setPendingDelete(null)}
                aria-label="Close confirmation dialog"
                className="text-white/70 hover:text-white cursor-pointer disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 space-y-1.5 text-sm">
                <p className="m-0">
                  <span className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] block">
                    Client Name
                  </span>
                  <span className="font-semibold text-[#141414]">{pendingDelete.clientName}</span>
                </p>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <p className="m-0">
                    <span className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] block">
                      Booking Code
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#A97A1D]">
                      {pendingDelete.bookingCode}
                    </span>
                  </p>
                  <p className="m-0">
                    <span className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] block">
                      Event Date
                    </span>
                    <span className="font-semibold text-[#141414] tabular-nums">
                      {pendingDelete.eventDate || 'TBD'}
                    </span>
                  </p>
                </div>
              </div>

              <p className="text-sm text-red-800 bg-red-50 border border-red-200 p-3.5 leading-relaxed m-0">
                This will <strong>permanently delete</strong> this booking lead and its linked
                invoice (and release its blocked calendar date if it reserved one). This cannot be
                undone. To keep a record instead, change its status to <strong>Cancelled</strong>.
              </p>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  disabled={deletingBooking}
                  onClick={() => setPendingDelete(null)}
                  className="px-4 py-2 min-h-[44px] text-xs uppercase tracking-[0.14em] border border-[#E3E3DD] text-[#141414] hover:border-[#141414] cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingBooking}
                  onClick={handleConfirmDeleteBooking}
                  className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[44px] text-xs uppercase tracking-[0.14em] font-semibold bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {deletingBooking ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
