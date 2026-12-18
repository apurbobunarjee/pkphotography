import { ArrowLeft, Download, Printer } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { BRAND } from '../data/brand';
import type { AdminBookingRecord, ContractTermPair } from '../types/cms';

function formatBdt(amount: number): string {
  return `${Math.max(0, Math.round(amount || 0)).toLocaleString('en-IN')} BDT`;
}

export function AdminContractPage() {
  const { id } = useParams<{ id: string }>();
  const { authFetch } = useAuth();
  const [booking, setBooking] = useState<AdminBookingRecord | null>(null);
  const [terms, setTerms] = useState<ContractTermPair[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState(false);

  const loadContract = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await authFetch(`/api/admin/bookings/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not load contract.');
      setBooking(data.booking);
      setTerms(data.contractTerms || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load bilingual contract.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, id]);

  useEffect(() => {
    loadContract();
  }, [loadContract]);

  const handleDownloadPdf = async () => {
    if (!booking) return;
    setDownloading(true);
    try {
      const res = await authFetch(`/api/admin/bookings/${booking.id}/invoice.pdf`);
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PK-Photography-${booking.invoiceNumber || booking.bookingCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-sm text-[#5F5F5A]">
        Preparing bilingual invoice &amp; contract...
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="space-y-4">
        <Link
          to="/admin/bookings"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-[#5F5F5A] hover:text-[#141414]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Bookings
        </Link>
        <div className="bg-red-50 border border-red-200 text-red-800 p-5 text-sm">
          {error || 'Booking record not found.'}
        </div>
      </div>
    );
  }

  const addonsTotal = booking.addons.reduce((acc, a) => acc + a.priceBdt, 0);
  const packageSubtotal = Math.max(0, booking.totalAmountBdt - addonsTotal);

  return (
    <div className="space-y-6">
      {/* Print Action Bar (hidden when printing) */}
      <div className="print:hidden flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E3E3DD] px-5 py-3.5">
        <Link
          to="/admin/bookings"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] text-[#5F5F5A] hover:text-[#141414]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Bookings
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2 border border-[#141414] text-xs uppercase tracking-[0.14em] text-[#141414] hover:bg-[#141414] hover:text-white transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Preparing PDF...' : 'Download PDF Invoice'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2 bg-[#000000] text-white text-xs uppercase tracking-[0.14em] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#E9B949]" />
            Print / Save Bilingual PDF
          </button>
        </div>
      </div>

      {/* Printable A4 Sheet */}
      <article className="bg-white border border-[#E3E3DD] print:border-none max-w-4xl mx-auto overflow-hidden">
        {/* Luxury Black & Gold Header */}
        <header className="bg-[#000000] text-white px-8 py-8 border-b-4 border-[#E9B949] flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div>
            <p className="text-[10px] uppercase tracking-[0.26em] text-[#E9B949] font-semibold">
              Luxury Wedding Photography &amp; Cinematography
            </p>
            <h1 className="font-serif-en text-3xl text-white mt-1">PK PHOTOGRAPHY</h1>
            <p className="font-bn text-sm text-[#E9B949]">পিকে ফটোগ্রাফি · শ্রীমঙ্গল, বাংলাদেশ</p>
            <p className="text-xs text-white/70 mt-2">
              {BRAND.officeAddress} · {BRAND.phoneDisplay} · {BRAND.email}
            </p>
          </div>

          <div className="sm:text-right space-y-1">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#E9B949] font-semibold">
              Invoice &amp; Service Agreement
            </p>
            <p className="font-mono text-xl font-bold text-white">
              {booking.invoiceNumber || booking.bookingCode}
            </p>
            <p className="text-xs text-white/70 tabular-nums">
              Booking Ref: {booking.bookingCode}
            </p>
            <p className="text-xs text-white/70 tabular-nums">
              Date: {(booking.invoiceIssuedAt || booking.createdAt || new Date().toISOString()).slice(0, 10)}
            </p>
          </div>
        </header>

        <div className="p-8 space-y-8">
          {/* Client & Event Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 bg-[#F6F6F3] border border-[#E3E3DD] p-6 text-sm">
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#A97A1D] font-semibold">
                Client Details · ক্লায়েন্টের তথ্য
              </p>
              <p className="text-lg font-semibold text-[#141414]">{booking.clientName}</p>
              <p className="text-xs text-[#5F5F5A] tabular-nums">Phone: {booking.phone}</p>
              {booking.email && <p className="text-xs text-[#5F5F5A]">Email: {booking.email}</p>}
              <p className="text-xs text-[#5F5F5A]">Venue: {booking.venue}</p>
            </div>

            <div className="space-y-1 sm:text-right">
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#A97A1D] font-semibold">
                Event Summary · অনুষ্ঠানের বিবরণ
              </p>
              <p className="text-sm font-semibold text-[#141414] tabular-nums">
                Event Date: {booking.eventDate}
              </p>
              <p className="text-xs text-[#5F5F5A]">{booking.shootTypes.join(' · ')}</p>
              <p className="text-xs uppercase tracking-[0.12em] font-semibold text-[#A97A1D] pt-1">
                Status: {booking.status} · Payment: {booking.paymentStatus}
              </p>
            </div>
          </div>

          {/* Itemized Quotation Table */}
          <div className="border border-[#E3E3DD] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#101010] text-[#E9B949] text-[11px] uppercase tracking-[0.16em]">
                  <th className="py-3 px-5 font-semibold">Package / Studio Deliverable</th>
                  <th className="py-3 px-5 font-semibold text-right">Amount (BDT)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E3DD] text-sm">
                <tr>
                  <td className="py-4 px-5">
                    <p className="font-bn font-semibold text-[#141414]">{booking.packageInterest}</p>
                    <p className="text-xs text-[#5F5F5A]">Primary Coverage Package</p>
                  </td>
                  <td className="py-4 px-5 text-right font-semibold text-[#141414] tabular-nums">
                    {formatBdt(packageSubtotal)}
                  </td>
                </tr>

                {booking.addons.map((addon, idx) => (
                  <tr key={idx}>
                    <td className="py-3.5 px-5">
                      <p className="font-medium text-[#141414]">{addon.name}</p>
                      {addon.nameBn && (
                        <p className="font-bn text-xs text-[#5F5F5A]">{addon.nameBn}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right font-semibold text-[#141414] tabular-nums">
                      {formatBdt(addon.priceBdt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="bg-[#F6F6F3] border-t border-[#E3E3DD] p-5 flex justify-end">
              <div className="w-full max-w-xs space-y-2 text-sm tabular-nums">
                <div className="flex justify-between text-[#5F5F5A]">
                  <span>Total Payable</span>
                  <span className="font-semibold text-[#141414]">
                    {formatBdt(booking.totalAmountBdt)}
                  </span>
                </div>
                <div className="flex justify-between text-[#5F5F5A]">
                  <span>Advance Received</span>
                  <span className="font-semibold text-emerald-800">
                    {formatBdt(booking.advanceAmountBdt)}
                  </span>
                </div>
                <div className="flex justify-between bg-[#101010] text-white px-4 py-2.5 font-semibold">
                  <span className="text-[#E9B949]">Balance Due</span>
                  <span>{formatBdt(booking.dueAmountBdt)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Bilingual Terms & Conditions */}
          <section className="space-y-4">
            <div className="border-b border-[#E9B949] pb-2">
              <h2 className="font-serif-en text-xl text-[#141414]">
                Terms &amp; Digital Service Agreement
              </h2>
              <p className="font-bn text-sm text-[#5F5F5A]">
                চুক্তিপত্র এবং সেবার শর্তাবলী (পিকে ফটোগ্রাফি)
              </p>
            </div>

            <ol className="space-y-4">
              {terms.map((term, idx) => (
                <li key={idx} className="text-xs leading-relaxed space-y-1">
                  <p className="text-[#141414] font-medium">
                    {idx + 1}. {term.en}
                  </p>
                  <p className="font-bn text-[#5F5F5A] pl-4">{term.bn}</p>
                </li>
              ))}
            </ol>
          </section>

          {/* Signature Block */}
          <footer className="pt-12 grid grid-cols-2 gap-10">
            <div className="border-t border-[#141414] pt-2">
              <p className="text-xs font-semibold text-[#141414]">{booking.clientName}</p>
              <p className="text-[11px] text-[#5F5F5A]">
                Client Signature &amp; Date · <span className="font-bn">ক্লায়েন্টের স্বাক্ষর</span>
              </p>
            </div>
            <div className="border-t border-[#141414] pt-2 text-right">
              <p className="text-xs font-semibold text-[#141414]">PK Photography Studio</p>
              <p className="text-[11px] text-[#5F5F5A]">
                Authorized Signature · <span className="font-bn">কর্তৃপক্ষের স্বাক্ষর</span>
              </p>
            </div>
          </footer>
        </div>
      </article>
    </div>
  );
}
