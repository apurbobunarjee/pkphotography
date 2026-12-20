import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { OfficeBlock } from '../components/PublicLayout';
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

  const phoneDisplay = getBlock('contact.phone', settings.phone || BRAND.phoneDisplay);
  const pageTitle = getBlock('book.page.title', 'Book a Shoot');
  const pageIntro = getBlock(
    'book.page.intro',
    `Tell us about your day, one step at a time. When you finish, your booking request is sent directly to our studio team — or simply call ${phoneDisplay}.`
  );
  const bookTabLabel = getBlock('book.tab.booking', 'I want to book');
  const quoteTabLabel = getBlock('book.tab.quote', 'I want to inquire');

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

  // Preselection when navigating from a Package Details popup ("Book us now!")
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
            return 'This date is already reserved with PK Photography. Please select another available date or switch to "I want to inquire".';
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
    const selectedTypes = Array.isArray(answers.type) && answers.type.length > 0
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
    const packageInterest =
      String(answers.packageChoice || answers.package || 'Custom / To be discussed');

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
      <section className="page-sec" style={{ paddingBottom: '10px' }}>
        <h1 className="sec-title-sans">{pageTitle}</h1>
        <p className="sec-intro">{pageIntro}</p>

        <div className="tabs" style={{ marginTop: '30px' }}>
          <button
            className={`tab-btn${mode === 'book' ? ' active' : ''}`}
            type="button"
            onClick={() => setMode('book')}
          >
            {bookTabLabel}
          </button>
          <button
            className={`tab-btn${mode === 'inquire' ? ' active' : ''}`}
            type="button"
            onClick={() => setMode('inquire')}
          >
            {quoteTabLabel}
          </button>
        </div>

        {mode === 'book' ? (
          <StepWizard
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
                  className={`mt-3 text-sm font-medium ${
                    isBooked ? 'text-[#b3261e]' : 'text-[#2e6b3e]'
                  }`}
                >
                  {isBooked
                    ? 'This date is currently reserved — please pick another date or switch to "I want to inquire".'
                    : 'Great news — this date is currently open for booking.'}
                </p>
              );
            }}
          />
        ) : (
          <StepWizard
            steps={inquireSteps}
            submitLabel="Send Inquiry"
            reviewHint="Check everything looks right, then send your inquiry to PK Photography."
            phoneDisplay={phoneDisplay}
            onSubmit={submitInquireRequest}
          />
        )}

        <OfficeBlock showYouTube />
      </section>
    </div>
  );
}
