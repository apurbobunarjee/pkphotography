import { Clock, ExternalLink, Mail, MapPin, Phone } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SocialLinks } from '../components/SocialLinks';
import {
  StepWizard,
  type WizardAnswers,
  type WizardOptionObject,
  type WizardStepConfig,
} from '../components/StepWizard';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND, type PackageItem } from '../data/brand';
import type { CmsPackageTab } from '../types/cms';
import { validateAndNormalizeBdPhone } from '../utils/phoneValidation';

const SHOOT_TYPES = [
  'Wedding',
  'Gaye Holud',
  'Reception',
  'Post / Pre Wedding Outdoor',
  'Birthday / Annaprashan',
  'Corporate / Event Documentation',
];

const SOURCES = ['Facebook', 'Instagram', 'YouTube', 'Friend or family', 'Google', 'Other'];

function cleanPrice(raw: string): string {
  return String(raw || '')
    .replace(/^[^\d]+/, '')
    .trim();
}

export function BookPage() {
  const { settings, getBlock } = useSiteSettings();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'book' | 'inquire'>('book');
  const [livePackages, setLivePackages] = useState<PackageItem[]>([]);
  const [livePackageTabs, setLivePackageTabs] = useState<CmsPackageTab[]>([]);
  const [unavailableDates, setUnavailableDates] = useState<Set<string>>(new Set());

  const brandName = settings.brand_name || BRAND.nameEn;
  const phoneDisplay = getBlock('contact.phone', settings.phone || BRAND.phoneDisplay);
  const phoneHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '') || '+8801617666229'}`;
  const emailDisplay = getBlock('contact.email', settings.email || BRAND.email);
  const addressDisplay = getBlock(
    'contact.address',
    settings.address || BRAND.officeAddress
  );
  const hoursDisplay = getBlock('contact.hours', 'Daily: 10:00 AM – 9:00 PM');
  const officeHeading = getBlock('contact.office.heading', 'PK Photography Office');
  const mapsUrl = getBlock('contact.maps_url', BRAND.mapsUrl);

  const pageTitle = getBlock('book.page.title', 'Book a Shoot');
  const pageIntro = getBlock(
    'book.page.intro',
    `Tell us about your day, one step at a time. When you finish, your booking request is sent directly to our studio team — or simply call ${phoneDisplay}.`
  );
  const bookTabLabel = getBlock('book.tab.booking', 'Book a Date');
  const quoteTabLabel = getBlock('book.tab.quote', 'Request Custom Quote');

  useEffect(() => {
    let active = true;

    Promise.all([
      fetch('/api/packages', { cache: 'no-store' }).then((res) => res.json()),
      fetch('/api/package-tabs', { cache: 'no-store' }).then((res) => res.json()),
    ])
      .then(([pkgData, tabData]) => {
        if (!active) return;
        if (Array.isArray(pkgData?.packages)) {
          setLivePackages(pkgData.packages as PackageItem[]);
        }
        if (Array.isArray(tabData?.tabs)) {
          setLivePackageTabs(tabData.tabs as CmsPackageTab[]);
        }
      })
      .catch(() => {
        /* graceful fallback */
      });

    fetch('/api/availability', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active || !Array.isArray(data?.unavailableDates)) return;
        setUnavailableDates(new Set(data.unavailableDates as string[]));
      })
      .catch(() => {
        /* ignore availability fetch errors */
      });

    return () => {
      active = false;
    };
  }, []);

  // Build grouped wedding and outdoor package options from live DB packages & live package_tabs
  const { weddingPkgOptions, outdoorPkgOptions } = useMemo(() => {
    const weddingTabOrder = livePackageTabs
      .filter((t) => t.category === 'wedding')
      .map((t) => t.name);
    const outdoorTabOrder = livePackageTabs
      .filter((t) => t.category === 'outdoor')
      .map((t) => t.name);

    const weddingPkgs = livePackages
      .filter(
        (p) =>
          p.category === 'wedding' &&
          (weddingTabOrder.length === 0 || weddingTabOrder.includes(p.subCategory))
      )
      .sort((a, b) => {
        const ai = weddingTabOrder.indexOf(a.subCategory);
        const bi = weddingTabOrder.indexOf(b.subCategory);
        if (ai !== bi) return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
        return a.id - b.id;
      });

    const outdoorPkgs = livePackages
      .filter(
        (p) =>
          p.category === 'outdoor' &&
          (outdoorTabOrder.length === 0 || outdoorTabOrder.includes(p.subCategory))
      )
      .sort((a, b) => {
        const ai = outdoorTabOrder.indexOf(a.subCategory);
        const bi = outdoorTabOrder.indexOf(b.subCategory);
        if (ai !== bi) return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
        return a.id - b.id;
      });

    const mapWedding: WizardOptionObject[] = weddingPkgs.map((p) => {
      const pr = cleanPrice(p.priceDisplay) || p.priceDisplay;
      return {
        group: p.subCategory || weddingTabOrder[0] || '',
        label: p.title,
        value: `${p.subCategory} — ${p.title} — ${pr}`,
        price: pr,
        packageId: p.id,
      };
    });

    const showOutdoorGroups = outdoorTabOrder.length > 1;
    const mapOutdoor: WizardOptionObject[] = outdoorPkgs.map((p) => {
      const pr = cleanPrice(p.priceDisplay) || p.priceDisplay;
      return {
        group: showOutdoorGroups ? p.subCategory || '' : '',
        label: p.title,
        value: showOutdoorGroups ? `${p.subCategory} — ${p.title} — ${pr}` : `${p.title} — ${pr}`,
        price: pr,
        packageId: p.id,
      };
    });

    return { weddingPkgOptions: mapWedding, outdoorPkgOptions: mapOutdoor };
  }, [livePackages, livePackageTabs]);

  // Preselection when navigating from a Package card or Details modal
  const initialBookAnswers = useMemo<WizardAnswers>(() => {
    const fromPackage = searchParams.get('fromPackage') === '1';
    const storyParam = searchParams.get('story');
    if (fromPackage) {
      const category = searchParams.get('category') || 'Wedding Packages';
      const packageVal = searchParams.get('package') || '';
      const displayName = searchParams.get('displayName') || packageVal;
      const price = searchParams.get('price') || '';
      const packageIdParam = Number(searchParams.get('packageId') || 0);
      return {
        _fromPackage: true,
        _preselectedDisplay: displayName,
        _preselectedPrice: price,
        package: category,
        packageChoice: packageVal,
        packageChoice_price: price,
        packageChoice_id: packageIdParam > 0 ? packageIdParam : undefined,
      };
    }
    if (storyParam) {
      return {
        story: `Inspired by: ${storyParam}`,
      };
    }
    return {};
  }, [searchParams]);

  const bookSteps = useMemo<WizardStepConfig[]>(
    () => [
      {
        key: 'type',
        label: 'Shoot type',
        q: 'What type of shoot do you want to book?',
        type: 'multi',
        options: SHOOT_TYPES,
        required: true,
        visibleIf: (a) => !a._fromPackage,
      },
      {
        key: 'date',
        label: 'Event date',
        q: 'When is your event?',
        type: 'date',
        required: true,
        customValidate: (v) => {
          const dateStr = typeof v === 'string' ? v.trim() : '';
          if (dateStr && unavailableDates.has(dateStr)) {
            return 'This date is already reserved with PK Photography. Please select another available date or switch to Inquire.';
          }
          return null;
        },
      },
      {
        key: 'venue',
        label: 'Venue',
        q: 'What is the name of the venue?',
        type: 'text',
        ph: 'e.g. A community centre in Sreemangal',
        required: true,
      },
      {
        key: 'story',
        label: 'Anything we should know',
        q: 'Is there anything we should know about your event?',
        hint: 'Or tell us your love story — we would love to hear it.',
        type: 'textarea',
      },
      {
        key: 'name',
        label: 'Your name',
        q: 'What is your name?',
        type: 'text',
        ph: 'Your full name',
        required: true,
        autocomplete: 'name',
      },
      {
        key: 'email',
        label: 'Your email',
        q: 'What is your email address?',
        type: 'email',
        ph: 'you@example.com',
        required: true,
        autocomplete: 'email',
      },
      {
        key: 'phone',
        label: 'Phone number',
        q: 'What is your phone number?',
        hint: 'Bangladeshi mobile format: 01XXXXXXXXX or +8801XXXXXXXXX.',
        type: 'tel',
        ph: '017XX-XXXXXX or +880 17XX-XXXXXX',
        required: true,
        autocomplete: 'tel',
        customValidate: (v) => {
          const check = validateAndNormalizeBdPhone(typeof v === 'string' ? v : '');
          return check.valid ? null : check.error || 'Please enter a valid Bangladeshi mobile number.';
        },
      },
      {
        key: 'package',
        label: 'Package / service',
        q: 'Which package or service are you interested in?',
        type: 'single',
        options: ['Wedding Packages', 'Outdoor'],
        visibleIf: (a) => !a._fromPackage,
      },
      {
        key: 'packageChoice',
        label: 'Selected package',
        q: (a) =>
          a.package === 'Outdoor'
            ? 'Which outdoor package would you like?'
            : 'Which wedding package would you like?',
        hint: 'Tap a package to select it — its price is shown with it and confirmed below.',
        type: 'single',
        layout: 'packages',
        required: true,
        visibleIf: (a) =>
          !a._fromPackage &&
          (a.package === 'Wedding Packages' || a.package === 'Outdoor'),
        options: (a) => (a.package === 'Outdoor' ? outdoorPkgOptions : weddingPkgOptions),
      },
      {
        key: 'planned',
        label: 'What you have planned',
        q: 'What do you have planned for the day?',
        type: 'textarea',
      },
      {
        key: 'otherteam',
        label: 'Other professional team',
        q: 'Do you have any other professional team booked?',
        hint: 'For example — a decorator, makeup artist or event planner.',
        type: 'single',
        options: ['Yes', 'No', 'Not yet'],
      },
      {
        key: 'source',
        label: 'How you found us',
        q: 'How did you discover our work?',
        type: 'single',
        options: SOURCES,
      },
    ],
    [weddingPkgOptions, outdoorPkgOptions, unavailableDates]
  );

  const inquireSteps = useMemo<WizardStepConfig[]>(
    () => [
      {
        key: 'type',
        label: 'Shoot type',
        q: 'What type of shoot are you asking about?',
        type: 'multi',
        options: SHOOT_TYPES,
        required: true,
      },
      {
        key: 'questions',
        label: 'Your questions',
        q: 'What would you like to ask us?',
        type: 'textarea',
        ph: 'Ask us anything about packages, dates or coverage…',
        required: true,
      },
      {
        key: 'planned',
        label: 'What you have planned',
        q: 'What do you have planned?',
        type: 'textarea',
      },
      {
        key: 'name',
        label: 'Your name',
        q: 'What is your name?',
        type: 'text',
        ph: 'Your full name',
        required: true,
        autocomplete: 'name',
      },
      {
        key: 'email',
        label: 'Your email',
        q: 'What is your email address?',
        type: 'email',
        ph: 'you@example.com',
        required: true,
        autocomplete: 'email',
      },
      {
        key: 'phone',
        label: 'Phone number',
        q: 'What is your phone number?',
        hint: 'Bangladeshi mobile format: 01XXXXXXXXX or +8801XXXXXXXXX.',
        type: 'tel',
        ph: '017XX-XXXXXX or +880 17XX-XXXXXX',
        required: true,
        autocomplete: 'tel',
        customValidate: (v) => {
          const check = validateAndNormalizeBdPhone(typeof v === 'string' ? v : '');
          return check.valid ? null : check.error || 'Please enter a valid Bangladeshi mobile number.';
        },
      },
      {
        key: 'source',
        label: 'How you found us',
        q: 'How did you discover our work?',
        type: 'single',
        options: SOURCES,
      },
    ],
    []
  );

  const submitBookRequest = async (answers: WizardAnswers) => {
    const selectedTypes =
      Array.isArray(answers.type) && answers.type.length > 0
        ? answers.type
        : answers.package === 'Outdoor'
        ? ['Post / Pre Wedding Outdoor']
        : ['Wedding'];

    const notesParts: string[] = [];
    if (answers.story) notesParts.push(`Story / Notes: ${String(answers.story)}`);
    if (answers.planned) notesParts.push(`Day Plan: ${String(answers.planned)}`);
    if (answers.otherteam) notesParts.push(`Other Professional Team: ${String(answers.otherteam)}`);
    if (answers.source) notesParts.push(`Discovered via: ${String(answers.source)}`);

    const pkgIdNum = Number(answers.packageChoice_id || 0);
    const packageInterest = String(
      answers.packageChoice || answers.package || 'Custom / To be discussed'
    );

    const phoneCheck = validateAndNormalizeBdPhone(String(answers.phone || ''));
    if (!phoneCheck.valid) {
      throw new Error(phoneCheck.error || 'Please enter a valid Bangladeshi mobile number.');
    }

    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inquiryMode: 'book',
        shootTypes: selectedTypes,
        eventDate: String(answers.date || ''),
        venue: String(answers.venue || ''),
        clientName: String(answers.name || ''),
        email: String(answers.email || ''),
        phone: phoneCheck.normalized,
        packageId: pkgIdNum > 0 ? pkgIdNum : undefined,
        packageInterest,
        budgetRange: String(answers.packageChoice_price || 'As per package'),
        notes: notesParts.join('\n'),
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Could not submit your booking request.');
    }

    return {
      referenceCode: data.bookingCode || undefined,
      message:
        'Your booking request has been saved with PK Photography — our studio team will contact you shortly to confirm your date.',
    };
  };

  const submitInquireRequest = async (answers: WizardAnswers) => {
    const selectedTypes =
      Array.isArray(answers.type) && answers.type.length > 0 ? answers.type : ['Wedding'];

    const notesParts: string[] = [];
    if (answers.questions) notesParts.push(`Questions: ${String(answers.questions)}`);
    if (answers.planned) notesParts.push(`Planned: ${String(answers.planned)}`);
    if (answers.source) notesParts.push(`Discovered via: ${String(answers.source)}`);

    const phoneCheck = validateAndNormalizeBdPhone(String(answers.phone || ''));
    if (!phoneCheck.valid) {
      throw new Error(phoneCheck.error || 'Please enter a valid Bangladeshi mobile number.');
    }

    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        inquiryMode: 'inquire',
        shootTypes: selectedTypes,
        eventDate: '',
        venue: 'Inquiry — To be decided',
        clientName: String(answers.name || ''),
        email: String(answers.email || ''),
        phone: phoneCheck.normalized,
        packageInterest: 'General Inquiry',
        budgetRange: 'Flexible',
        notes: notesParts.join('\n'),
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Could not submit your inquiry.');
    }

    return {
      referenceCode: data.bookingCode || undefined,
      message:
        'Your inquiry has been received by PK Photography — we will get back to you as soon as possible.',
    };
  };

  return (
    <div className="pk-page-animate">
      <section className="page-sec">
        <div className="max-w-[820px] mx-auto px-5 text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-[#A97A1D] mb-2">
            Reserve Your Date
          </p>
          <h1 className="sec-title-sans">{pageTitle}</h1>
          <p className="sec-intro">{pageIntro}</p>
        </div>

        {/* 2-Column Split: Booking / Inquiry Form + Studio Contact Block */}
        <div className="max-w-[1140px] mx-auto px-5 mt-11 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-8 lg:gap-10 items-start">
          {/* Left Column: Toggle + StepWizard */}
          <div className="min-w-0">
            <div
              className="grid grid-cols-2 p-1 bg-[#F6F6F3] border border-[#E3E3DD] mb-6"
              role="tablist"
              aria-label="Choose booking or inquiry mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'book'}
                onClick={() => setMode('book')}
                className={`min-h-[48px] px-4 py-2.5 text-sm sm:text-[0.95rem] font-semibold transition-colors cursor-pointer border-0 ${
                  mode === 'book'
                    ? 'bg-[#141414] text-white'
                    : 'bg-transparent text-[#5F5F5A] hover:text-[#141414]'
                }`}
              >
                {bookTabLabel}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'inquire'}
                onClick={() => setMode('inquire')}
                className={`min-h-[48px] px-4 py-2.5 text-sm sm:text-[0.95rem] font-semibold transition-colors cursor-pointer border-0 ${
                  mode === 'inquire'
                    ? 'bg-[#141414] text-white'
                    : 'bg-transparent text-[#5F5F5A] hover:text-[#141414]'
                }`}
              >
                {quoteTabLabel}
              </button>
            </div>

            {mode === 'book' ? (
              <StepWizard
                className="!w-full !m-0"
                steps={bookSteps}
                initialAnswers={initialBookAnswers}
                submitLabel="Submit Booking Request"
                reviewHint="Check everything looks right, then send your booking request to PK Photography."
                phoneDisplay={phoneDisplay}
                onSubmit={submitBookRequest}
                renderStepExtra={(step, answers) => {
                  if (step.key !== 'date') return null;
                  const picked = typeof answers.date === 'string' ? answers.date.trim() : '';
                  if (!picked) return null;
                  const isBooked = unavailableDates.has(picked);
                  return (
                    <p
                      role="status"
                      className={`mt-3 text-sm font-medium px-3.5 py-2.5 border ${
                        isBooked
                          ? 'bg-[#fef2f2] border-[#f5c2c0] text-[#9b1c1c]'
                          : 'bg-[#f2f9f4] border-[#b7dfc2] text-[#225932]'
                      }`}
                    >
                      {isBooked
                        ? 'Reserved date — please select another available date or switch to Inquire.'
                        : 'Available — this date is currently open for booking.'}
                    </p>
                  );
                }}
              />
            ) : (
              <StepWizard
                className="!w-full !m-0"
                steps={inquireSteps}
                submitLabel="Send Inquiry"
                reviewHint="Check everything looks right, then send your inquiry to PK Photography."
                phoneDisplay={phoneDisplay}
                onSubmit={submitInquireRequest}
              />
            )}
          </div>

          {/* Right Column: Contact Block beside Form (100% CMS Driven) */}
          <aside
            aria-label="Studio contact details"
            className="bg-[#F6F6F3] border border-[#E3E3DD] p-7 sm:p-8 space-y-6 lg:sticky lg:top-[96px]"
          >
            <div className="space-y-1.5 border-b border-[#E3E3DD] pb-5">
              <p className="text-xs font-semibold tracking-[0.18em] text-[#A97A1D] m-0">
                Direct Studio Desk
              </p>
              <h2 className="font-serif-en text-2xl font-extrabold text-[#141414] m-0 leading-snug">
                {officeHeading}
              </h2>
            </div>

            <div className="space-y-5 text-sm text-[#33322e]">
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-[#A97A1D] shrink-0 mt-1" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[#5F5F5A] m-0 mb-0.5">Address</p>
                  <p className="m-0 leading-relaxed">{addressDisplay}</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Phone className="w-4 h-4 text-[#A97A1D] shrink-0 mt-1" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[#5F5F5A] m-0 mb-0.5">Phone</p>
                  <a
                    href={phoneHref}
                    className="inline-flex items-center min-h-[44px] font-bold text-base text-[#141414] hover:text-[#A97A1D] no-underline tabular-nums transition-colors"
                  >
                    {phoneDisplay}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Mail className="w-4 h-4 text-[#A97A1D] shrink-0 mt-1" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#5F5F5A] m-0 mb-0.5">Email</p>
                  <a
                    href={`mailto:${emailDisplay}`}
                    className="inline-flex items-center min-h-[44px] font-medium text-[#141414] hover:text-[#A97A1D] no-underline break-all transition-colors"
                  >
                    {emailDisplay}
                  </a>
                </div>
              </div>

              {hoursDisplay && (
                <div className="flex items-start gap-3">
                  <Clock className="w-4 h-4 text-[#A97A1D] shrink-0 mt-1" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-semibold text-[#5F5F5A] m-0 mb-0.5">Studio Hours</p>
                    <p className="m-0 leading-relaxed">{hoursDisplay}</p>
                  </div>
                </div>
              )}
            </div>

            {mapsUrl && (
              <div className="pt-1">
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-outline w-full !min-h-[46px] !text-sm"
                >
                  Open in Google Maps
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
              </div>
            )}

            <div className="pt-4 border-t border-[#E3E3DD]">
              <p className="text-xs font-semibold text-[#5F5F5A] m-0 mb-3">Follow &amp; Connect</p>
              <SocialLinks
                settings={settings}
                brandName={brandName}
                className="flex flex-wrap gap-2.5 [&_a]:w-11 [&_a]:h-11 [&_a]:rounded-full [&_a]:bg-[#141414] [&_a]:text-white [&_a]:inline-grid [&_a]:place-items-center [&_a]:transition-colors [&_a:hover]:bg-[#A97A1D] [&_svg]:w-[18px] [&_svg]:h-[18px]"
              />
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
