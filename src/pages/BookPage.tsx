import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Mail,
  MapPin,
  Phone,
  Sparkles,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BRAND } from '../data/brand';
import type { CmsPackage, CmsPackageAddon } from '../types/cms';

const SHOOT_TYPES = [
  'Wedding',
  'Gaye Holud',
  'Reception',
  'Post / Pre Wedding Outdoor',
  'Birthday / Annaprashan',
  'Corporate / Event Documentation',
];

const BUDGET_OPTIONS = [
  'Under 30,000 BDT (Outdoor / Single Session)',
  '50,000 – 1,00,000 BDT',
  '1,00,000 – 1,50,000 BDT',
  '1,50,000 – 2,00,000+ BDT (Luxury Premium)',
  'Flexible / Need Guidance',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatBdt(amount: number): string {
  return `${Math.max(0, Math.round(amount || 0)).toLocaleString('en-IN')} BDT`;
}

function buildMonthCells(year: number, monthIndex: number): Array<{ iso: string; day: number } | null> {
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

export function BookPage() {
  const [searchParams] = useSearchParams();
  const initialPackageIdParam = searchParams.get('packageId') || '';
  const initialPackageText = searchParams.get('package') || '';
  const initialStory = searchParams.get('story') || '';

  const [packages, setPackages] = useState<CmsPackage[]>([]);
  const [addons, setAddons] = useState<CmsPackageAddon[]>([]);

  const [inquiryMode, setInquiryMode] = useState<'book' | 'inquire'>('book');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [shootTypes, setShootTypes] = useState<string[]>(['Wedding']);

  // Live availability calendar picker
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(
    () =>
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
        today.getDate()
      ).padStart(2, '0')}`,
    [today]
  );
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [unavailableDates, setUnavailableDates] = useState<string[]>([]);
  const [eventDate, setEventDate] = useState('');

  // Package & Add-Ons selection
  const [selectedPackageId, setSelectedPackageId] = useState<string>(initialPackageIdParam);
  const [selectedAddonIds, setSelectedAddonIds] = useState<number[]>([]);
  const [packageInterest, setPackageInterest] = useState(
    initialPackageText || (initialStory ? `Inspired by ${initialStory}` : '')
  );
  const [budgetRange, setBudgetRange] = useState('1,00,000 – 1,50,000 BDT');
  const [venue, setVenue] = useState('');
  const [clientName, setClientName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedRef, setSubmittedRef] = useState<{
    id: number;
    bookingCode: string;
    totalAmountBdt: number;
  } | null>(null);

  // Load live packages and add-ons
  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/packages').then((r) => r.json()).catch(() => ({ packages: [] })),
      fetch('/api/package-addons').then((r) => r.json()).catch(() => ({ addons: [] })),
    ]).then(([pkgData, addonData]) => {
      if (!active) return;
      const pkgList: CmsPackage[] = Array.isArray(pkgData.packages) ? pkgData.packages : [];
      setPackages(pkgList);
      if (Array.isArray(addonData.addons)) setAddons(addonData.addons);

      if (initialPackageIdParam) {
        const match = pkgList.find((p) => String(p.id) === initialPackageIdParam);
        if (match) {
          setSelectedPackageId(String(match.id));
          setPackageInterest(`${match.title} (${match.priceDisplay})`);
        }
      } else if (initialPackageText) {
        const match = pkgList.find((p) =>
          initialPackageText.toLowerCase().includes(p.title.toLowerCase())
        );
        if (match) setSelectedPackageId(String(match.id));
      }
    });
    return () => {
      active = false;
    };
  }, [initialPackageIdParam, initialPackageText]);

  // Load unavailable dates for the currently displayed calendar month
  const calMonthKey = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  useEffect(() => {
    let active = true;
    fetch(`/api/availability?month=${calMonthKey}`)
      .then((r) => r.json())
      .then((data) => {
        if (active && Array.isArray(data.unavailableDates)) {
          setUnavailableDates(data.unavailableDates);
        }
      })
      .catch(() => {
        if (active) setUnavailableDates([]);
      });
    return () => {
      active = false;
    };
  }, [calMonthKey]);

  const unavailableSet = useMemo(() => new Set(unavailableDates), [unavailableDates]);
  const calendarCells = useMemo(() => buildMonthCells(calYear, calMonth), [calYear, calMonth]);
  const monthLabel = new Date(calYear, calMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const selectedPackage = useMemo(
    () => packages.find((p) => String(p.id) === selectedPackageId) || null,
    [packages, selectedPackageId]
  );

  const selectedAddons = useMemo(
    () => addons.filter((a) => selectedAddonIds.includes(a.id)),
    [addons, selectedAddonIds]
  );

  const estimatedTotalBdt = useMemo(() => {
    const pkgPrice = selectedPackage ? selectedPackage.priceBdt || selectedPackage.priceNumeric : 0;
    const addonSum = selectedAddons.reduce((sum, a) => sum + a.priceBdt, 0);
    return pkgPrice + addonSum;
  }, [selectedPackage, selectedAddons]);

  const toggleShootType = (type: string) => {
    setShootTypes((prev) =>
      prev.includes(type) ? prev.filter((item) => item !== type) : [...prev, type]
    );
    setError('');
  };

  const toggleAddon = (id: number) => {
    setSelectedAddonIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const stepCalMonth = (delta: number) => {
    const next = new Date(calYear, calMonth + delta, 1);
    setCalYear(next.getFullYear());
    setCalMonth(next.getMonth());
  };

  const handleNext = () => {
    setError('');
    if (step === 1) {
      if (shootTypes.length === 0) {
        setError('Please choose at least one event or shoot type.');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (inquiryMode === 'book' && !eventDate) {
        setError('Please choose an available event date (or switch to Inquire if undecided).');
        return;
      }
      if (inquiryMode === 'book' && unavailableSet.has(eventDate)) {
        setError('That date is already booked. Please select an open date.');
        return;
      }
      setStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!clientName.trim() || !phone.trim()) {
      setError('Please provide your full name and phone number.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inquiryMode,
          shootTypes,
          eventDate: eventDate || 'Flexible / TBD',
          packageId: selectedPackage ? selectedPackage.id : null,
          addonIds: selectedAddonIds,
          packageInterest: selectedPackage
            ? `${selectedPackage.title} (${selectedPackage.priceDisplay})`
            : packageInterest || 'Custom / To be discussed',
          budgetRange,
          clientName,
          phone,
          email,
          venue,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not submit your request. Please try again.');
        return;
      }
      setSubmittedRef({
        id: data.id ?? 1,
        bookingCode: data.bookingCode || `PK-${new Date().getFullYear()}-${data.id ?? 1}`,
        totalAmountBdt: Number(data.totalAmountBdt || 0),
      });
    } catch {
      setError('Network error while submitting. Please call 01617-666229 or try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const progressPct = submittedRef ? 100 : step === 1 ? 33 : step === 2 ? 66 : 100;

  return (
    <div className="bg-white">
      {/* Header Banner */}
      <section className="py-16 sm:py-20 px-6 bg-[#F6F6F3] border-b border-[#E3E3DD]">
        <div className="max-w-3xl mx-auto text-center space-y-3">
          <p className="text-xs tracking-[0.22em] text-[#A97A1D] font-semibold">
            RESERVE YOUR DATE
          </p>
          <h1 className="font-serif-en text-3xl sm:text-5xl text-[#141414]">Book Us</h1>
          <p className="text-sm sm:text-base text-[#5F5F5A]">
            Check live studio availability, customize your package with optional add-ons, and
            request your instant quotation from our Sreemangal team.
          </p>
        </div>
      </section>

      {/* Multi-Step Interactive Wizard */}
      <section className="py-16 sm:py-20 px-6">
        <div className="max-w-3xl mx-auto">
          {/* 2 Tabs: I want to book / I want to inquire */}
          <div className="grid grid-cols-2 border border-[#E3E3DD] bg-[#F6F6F3] p-1 mb-8">
            <button
              type="button"
              onClick={() => setInquiryMode('book')}
              className={`py-3 px-4 text-sm font-medium transition-colors cursor-pointer ${
                inquiryMode === 'book'
                  ? 'bg-[#101010] text-[#E9B949]'
                  : 'text-[#5F5F5A] hover:text-[#141414]'
              }`}
            >
              I want to book
            </button>
            <button
              type="button"
              onClick={() => setInquiryMode('inquire')}
              className={`py-3 px-4 text-sm font-medium transition-colors cursor-pointer ${
                inquiryMode === 'inquire'
                  ? 'bg-[#101010] text-[#E9B949]'
                  : 'text-[#5F5F5A] hover:text-[#141414]'
              }`}
            >
              I want to inquire
            </button>
          </div>

          {/* Progress Bar */}
          <div className="mb-8 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#5F5F5A]">
              <span className={step >= 1 ? 'text-[#141414] font-medium' : ''}>
                1. Shoot Type
              </span>
              <span className={step >= 2 ? 'text-[#141414] font-medium' : ''}>
                2. Availability, Package &amp; Add-Ons
              </span>
              <span className={step >= 3 ? 'text-[#141414] font-medium' : ''}>
                3. Contact Details
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#E3E3DD] overflow-hidden">
              <div
                className="h-full bg-[#A97A1D] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Main Wizard Card */}
          <div className="border border-[#E3E3DD] bg-white p-6 sm:p-10">
            {submittedRef ? (
              <div className="text-center py-6 space-y-5">
                <div className="w-14 h-14 mx-auto bg-[#F6F6F3] border border-[#A97A1D] text-[#A97A1D] inline-flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div className="space-y-2">
                  <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">
                    BOOKING REFERENCE CODE
                  </p>
                  <p className="font-mono text-2xl sm:text-3xl font-bold text-[#141414]">
                    {submittedRef.bookingCode}
                  </p>
                  <h2 className="font-serif-en text-2xl sm:text-3xl text-[#141414] pt-1">
                    Thank You, {clientName}
                  </h2>
                  <p className="text-sm sm:text-base text-[#5F5F5A] max-w-lg mx-auto">
                    Your {inquiryMode === 'book' ? 'booking request' : 'inquiry'} has been received.
                    Our studio team will contact you at{' '}
                    <span className="text-[#141414] font-medium tabular-nums">{phone}</span> within
                    24 hours to finalize your date and invoice.
                  </p>
                </div>

                <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-5 max-w-md mx-auto text-left text-xs text-[#5F5F5A] space-y-2">
                  <p>
                    <strong className="text-[#141414]">Booking Code:</strong>{' '}
                    <span className="font-mono text-[#A97A1D] font-semibold">
                      {submittedRef.bookingCode}
                    </span>
                  </p>
                  <p>
                    <strong className="text-[#141414]">Events:</strong> {shootTypes.join(', ')}
                  </p>
                  <p>
                    <strong className="text-[#141414]">Preferred Date:</strong>{' '}
                    <span className="tabular-nums">{eventDate || 'Flexible / TBD'}</span>
                  </p>
                  <p>
                    <strong className="text-[#141414]">Package:</strong>{' '}
                    <span className="font-bn">
                      {selectedPackage
                        ? `${selectedPackage.title} (${selectedPackage.priceDisplay})`
                        : packageInterest || budgetRange}
                    </span>
                  </p>
                  {selectedAddons.length > 0 && (
                    <p>
                      <strong className="text-[#141414]">Add-Ons:</strong>{' '}
                      {selectedAddons.map((a) => a.name).join(', ')}
                    </p>
                  )}
                  {submittedRef.totalAmountBdt > 0 && (
                    <p className="pt-2 border-t border-[#E3E3DD] text-sm text-[#141414] font-semibold tabular-nums">
                      Estimated Total: {formatBdt(submittedRef.totalAmountBdt)}
                    </p>
                  )}
                </div>

                <div className="pt-3 flex flex-wrap items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedRef(null);
                      setStep(1);
                      setNotes('');
                    }}
                    className="px-6 py-2.5 border border-[#141414] text-[#141414] text-sm font-medium hover:border-[#A97A1D] hover:text-[#A97A1D] transition-colors cursor-pointer"
                  >
                    Submit Another Request
                  </button>
                  <Link
                    to="/packages"
                    className="px-6 py-2.5 bg-[#141414] text-white text-sm font-medium hover:bg-[#A97A1D] transition-colors"
                  >
                    Browse Packages
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-8">
                {error && (
                  <div
                    role="alert"
                    className="p-4 bg-[#F6F6F3] border border-[#A97A1D] text-sm text-[#141414]"
                  >
                    {error}
                  </div>
                )}

                {/* Step 1: Selectable Shoot Types */}
                {step === 1 && (
                  <div className="space-y-5">
                    <div className="space-y-1">
                      <h2 className="font-serif-en text-2xl text-[#141414]">
                        What events would you like us to cover?
                      </h2>
                      <p className="text-sm text-[#5F5F5A]">
                        Select one or more celebrations so we can recommend the ideal team size.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {SHOOT_TYPES.map((type) => {
                        const selected = shootTypes.includes(type);
                        return (
                          <button
                            key={type}
                            type="button"
                            onClick={() => toggleShootType(type)}
                            aria-pressed={selected}
                            className={`flex items-center justify-between gap-3 px-4 py-3.5 text-left text-sm border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#101010] border-[#101010] text-[#E9B949] font-medium'
                                : 'bg-white border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D]'
                            }`}
                          >
                            <span>{type}</span>
                            {selected && <Check className="w-4 h-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Step 2: Live Availability Date Picker, Package, Add-Ons & Live Estimated Total */}
                {step === 2 && (
                  <div className="space-y-7">
                    <div className="space-y-1">
                      <h2 className="font-serif-en text-2xl text-[#141414]">
                        Check Availability &amp; Customize Plan
                      </h2>
                      <p className="text-sm text-[#5F5F5A]">
                        Dates marked unavailable are already reserved. Choose an open date and any optional add-ons.
                      </p>
                    </div>

                    {/* Interactive Availability Calendar */}
                    <div className="border border-[#E3E3DD] bg-[#F6F6F3] p-4 sm:p-5 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[#141414] flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-[#A97A1D]" />
                          Live Availability {inquiryMode === 'book' ? '*' : '(Optional)'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => stepCalMonth(-1)}
                            className="p-1.5 bg-white border border-[#E3E3DD] hover:border-[#141414] cursor-pointer"
                            aria-label="Previous month"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-semibold text-[#141414] min-w-[118px] text-center">
                            {monthLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() => stepCalMonth(1)}
                            className="p-1.5 bg-white border border-[#E3E3DD] hover:border-[#141414] cursor-pointer"
                            aria-label="Next month"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-7 gap-1.5 text-center">
                        {WEEKDAYS.map((wd) => (
                          <div key={wd} className="text-[10px] uppercase tracking-wider text-[#5F5F5A] py-1">
                            {wd}
                          </div>
                        ))}
                        {calendarCells.map((cell, idx) => {
                          if (!cell) return <div key={`e-${idx}`} />;
                          const isBooked = unavailableSet.has(cell.iso);
                          const isPast = cell.iso < todayIso;
                          const disabled = isPast || (inquiryMode === 'book' && isBooked);
                          const isSelected = eventDate === cell.iso;

                          return (
                            <button
                              key={cell.iso}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                setEventDate(cell.iso);
                                setError('');
                              }}
                              className={`py-2 px-1 text-xs border transition-colors tabular-nums ${
                                isSelected
                                  ? 'bg-[#101010] border-[#101010] text-[#E9B949] font-semibold'
                                  : isBooked
                                  ? 'bg-[#E3E3DD]/70 border-[#E3E3DD] text-[#5F5F5A] line-through cursor-not-allowed'
                                  : isPast
                                  ? 'bg-transparent border-transparent text-[#5F5F5A]/40 cursor-not-allowed'
                                  : 'bg-white border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] cursor-pointer'
                              }`}
                              title={isBooked ? 'Already Booked / Unavailable' : cell.iso}
                            >
                              <span className="block">{cell.day}</span>
                              {isBooked && (
                                <span className="block text-[9px] leading-none no-underline text-[#5F5F5A] mt-0.5">
                                  Booked
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E3E3DD] text-[11px] text-[#5F5F5A]">
                        <span>
                          Selected Date:{' '}
                          <strong className="text-[#141414] tabular-nums">
                            {eventDate || 'Not selected yet'}
                          </strong>
                        </span>
                        <span>Strikethrough dates are already reserved</span>
                      </div>
                    </div>

                    {/* Package Selector from Live DB */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#141414]">
                          Choose Package (Optional)
                        </span>
                        <select
                          value={selectedPackageId}
                          onChange={(e) => {
                            const id = e.target.value;
                            setSelectedPackageId(id);
                            const found = packages.find((p) => String(p.id) === id);
                            setPackageInterest(
                              found ? `${found.title} (${found.priceDisplay})` : 'Custom / To be discussed'
                            );
                          }}
                          className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] font-bn bg-white focus:outline-none focus:border-[#A97A1D]"
                        >
                          <option value="">Custom / Need Studio Recommendation</option>
                          {packages.map((pkg) => (
                            <option key={pkg.id} value={pkg.id}>
                              {pkg.title} — {pkg.priceDisplay}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#141414]">Estimated Budget</span>
                        <select
                          value={budgetRange}
                          onChange={(e) => setBudgetRange(e.target.value)}
                          className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                        >
                          {BUDGET_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {/* Optional Add-Ons Checkboxes */}
                    {addons.length > 0 && (
                      <div className="space-y-3">
                        <p className="text-xs font-medium text-[#141414] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#A97A1D]" />
                          Optional Studio Add-Ons
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {addons.map((addon) => {
                            const checked = selectedAddonIds.includes(addon.id);
                            return (
                              <label
                                key={addon.id}
                                className={`flex items-start justify-between gap-3 p-3.5 border cursor-pointer transition-colors ${
                                  checked
                                    ? 'bg-[#101010] border-[#101010] text-white'
                                    : 'bg-white border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D]'
                                }`}
                              >
                                <span className="flex items-start gap-2.5">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleAddon(addon.id)}
                                    className="mt-1 accent-[#E9B949] w-4 h-4"
                                  />
                                  <span>
                                    <span className="block text-xs font-semibold">
                                      {addon.name}
                                    </span>
                                    {addon.nameBn && (
                                      <span
                                        className={`block font-bn text-[11px] ${
                                          checked ? 'text-white/70' : 'text-[#5F5F5A]'
                                        }`}
                                      >
                                        {addon.nameBn}
                                      </span>
                                    )}
                                  </span>
                                </span>
                                <span
                                  className={`text-xs font-semibold tabular-nums shrink-0 ${
                                    checked ? 'text-[#E9B949]' : 'text-[#A97A1D]'
                                  }`}
                                >
                                  +{formatBdt(addon.priceBdt)}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Live Estimated Total Summary */}
                    {estimatedTotalBdt > 0 && (
                      <div className="bg-[#101010] text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-0.5 text-xs">
                          <p className="text-[10px] uppercase tracking-[0.2em] text-[#E9B949]">
                            Live Quotation Estimate
                          </p>
                          <p className="font-bn text-white/80">
                            {selectedPackage ? selectedPackage.title : 'Selected Add-Ons'}
                            {selectedAddons.length > 0
                              ? ` + ${selectedAddons.length} Add-On${selectedAddons.length > 1 ? 's' : ''}`
                              : ''}
                          </p>
                        </div>
                        <p className="text-2xl font-bold text-[#E9B949] tabular-nums">
                          {formatBdt(estimatedTotalBdt)}
                        </p>
                      </div>
                    )}

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#141414]">
                        Venue / City Location
                      </span>
                      <input
                        type="text"
                        value={venue}
                        onChange={(e) => setVenue(e.target.value)}
                        placeholder="e.g. Grand Sultan Resort, Sreemangal / Sylhet / Dhaka"
                        className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                      />
                    </label>
                  </div>
                )}

                {/* Step 3: Contact Info & Notes */}
                {step === 3 && (
                  <div className="space-y-6">
                    <div className="space-y-1">
                      <h2 className="font-serif-en text-2xl text-[#141414]">
                        Your Contact Information
                      </h2>
                      <p className="text-sm text-[#5F5F5A]">
                        We will reach out directly via phone or WhatsApp and send your digital invoice to your email.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#141414]">Full Name *</span>
                        <input
                          type="text"
                          required
                          value={clientName}
                          onChange={(e) => setClientName(e.target.value)}
                          placeholder="Your name"
                          className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                        />
                      </label>

                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#141414]">
                          Phone / WhatsApp *
                        </span>
                        <input
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="01XXX-XXXXXX"
                          className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#141414]">
                        Email Address (For PDF Invoice &amp; Contract)
                      </span>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#141414]">
                        Tell us about your event schedule or special requests
                      </span>
                      <textarea
                        rows={4}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Number of days, guest count, female photographer request, outdoor location ideas..."
                        className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                      />
                    </label>
                  </div>
                )}

                {/* Navigation Controls */}
                <div className="pt-6 border-t border-[#E3E3DD] flex items-center justify-between gap-4">
                  {step > 1 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setError('');
                        setStep((prev) => (prev === 3 ? 2 : 1));
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] hover:border-[#141414] transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Back
                    </button>
                  ) : (
                    <span className="text-xs text-[#5F5F5A]">Step {step} of 3</span>
                  )}

                  {step < 3 ? (
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center gap-2 px-7 py-3 bg-[#141414] text-white text-sm font-medium hover:bg-[#A97A1D] transition-colors cursor-pointer"
                    >
                      Continue
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 px-8 py-3 bg-[#E9B949] text-[#141414] text-sm font-semibold hover:bg-[#141414] hover:text-white disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {submitting
                        ? 'Submitting...'
                        : inquiryMode === 'book'
                        ? 'Submit Booking Request'
                        : 'Send Inquiry'}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* Our Office Section */}
      <section className="py-16 sm:py-20 px-6 bg-[#F6F6F3] border-t border-[#E3E3DD]">
        <div className="max-w-3xl mx-auto space-y-6">
          <div className="space-y-1">
            <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">OUR OFFICE</p>
            <h2 className="font-serif-en text-3xl text-[#141414]">
              Meet Us in Sreemangal
            </h2>
          </div>

          <div className="bg-white border border-[#E3E3DD] p-7 sm:p-9 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-8 space-y-3 text-sm text-[#141414]">
              <p className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-[#A97A1D] shrink-0 mt-0.5" />
                <span>{BRAND.officeAddress}</span>
              </p>
              <p className="flex items-center gap-3">
                <Phone className="w-5 h-5 text-[#A97A1D] shrink-0" />
                <a
                  href={BRAND.phoneHref}
                  className="font-medium hover:text-[#A97A1D] tabular-nums"
                >
                  {BRAND.phoneDisplay}
                </a>
              </p>
              <p className="flex items-center gap-3">
                <Mail className="w-5 h-5 text-[#A97A1D] shrink-0" />
                <a href={`mailto:${BRAND.email}`} className="hover:text-[#A97A1D]">
                  {BRAND.email}
                </a>
              </p>
            </div>
            <div className="md:col-span-4">
              <a
                href={BRAND.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-[#141414] text-white text-sm font-medium hover:bg-[#A97A1D] transition-colors whitespace-nowrap"
              >
                Google Maps
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
