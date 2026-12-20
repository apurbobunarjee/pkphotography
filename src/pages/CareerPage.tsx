import { useMemo } from 'react';
import { OfficeBlock } from '../components/PublicLayout';
import {
  StepWizard,
  type WizardAnswers,
  type WizardStepConfig,
} from '../components/StepWizard';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND } from '../data/brand';

function normalizePortfolioUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function CareerPage() {
  const { settings, getBlock } = useSiteSettings();
  const phoneDisplay = getBlock('contact.phone', settings.phone || BRAND.phoneDisplay);
  const pageTitle = getBlock('career.page.title', 'Work With Us');
  const pageIntro = getBlock(
    'career.page.intro',
    'PK Photography is a small, busy team, and we are always glad to meet photographers, cinematographers and editors who love weddings as much as we do. Tell us about yourself below — if a position opens up that fits, we will get in touch.'
  );
  const formHeading = getBlock('career.form.heading', 'Join Us');

  const careerSteps = useMemo<WizardStepConfig[]>(
    () => [
      {
        key: 'position',
        label: 'Position',
        q: 'Which position are you applying for?',
        type: 'single',
        options: ['Photographer', 'Cinematographer', 'Photo Editor', 'Video Editor', 'Others'],
        required: true,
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
        key: 'about',
        label: 'About yourself',
        q: 'Tell us about yourself',
        hint: 'Your experience, the gear you use, and why you want to join PK Photography.',
        type: 'textarea',
        required: true,
      },
      {
        key: 'portfolio',
        label: 'Portfolio link',
        q: 'Where can we see your work?',
        type: 'text',
        ph: 'Facebook / Google Drive / YouTube link',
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
        label: 'Contact number',
        q: 'What is your contact number?',
        hint: 'Please include the country code.',
        type: 'tel',
        ph: '+880 1XXX-XXXXXX',
        required: true,
        autocomplete: 'tel',
      },
    ],
    []
  );

  const submitApplication = async (answers: WizardAnswers) => {
    const position = String(answers.position || 'Others');
    const portfolioUrl = normalizePortfolioUrl(String(answers.portfolio || ''));

    const res = await fetch('/api/careers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roles: [position],
        applicantName: String(answers.name || ''),
        email: String(answers.email || ''),
        phone: String(answers.phone || ''),
        portfolioUrl,
        coverNote: String(answers.about || ''),
        city: 'Sreemangal / Bangladesh',
        experienceYears: 'Provided in application',
        gearSummary: '',
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || 'Could not submit your application.');
    }

    return {
      message:
        'Thank you for applying to PK Photography — our studio team will review your portfolio and get in touch if a fitting opportunity opens up.',
    };
  };

  return (
    <div className="pk-page-animate">
      <section className="page-sec" style={{ paddingBottom: '10px' }}>
        <h1 className="sec-title-sans">{pageTitle}</h1>
        <p className="sec-intro">{pageIntro}</p>

        <h2 className="sec-title" style={{ marginTop: '48px' }}>
          {formHeading}
        </h2>

        <StepWizard
          steps={careerSteps}
          submitLabel="Submit Application"
          reviewHint="Check everything looks right, then send your application to PK Photography."
          phoneDisplay={phoneDisplay}
          onSubmit={submitApplication}
        />

        <OfficeBlock />
      </section>
    </div>
  );
}
