import { ArrowLeft, ArrowRight, Check, CheckCircle2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

const ROLES = [
  'Photographer',
  'Cinematographer',
  'Photo Editor',
  'Video Editor',
  'Others',
];

const EXPERIENCE_OPTIONS = [
  'Less than 1 Year / Trainee',
  '1–2 Years',
  '3–5 Years',
  '5+ Years (Senior)',
];

export function CareerPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [roles, setRoles] = useState<string[]>(['Photographer']);
  const [experienceYears, setExperienceYears] = useState('1–2 Years');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [gearSummary, setGearSummary] = useState('');
  const [applicantName, setApplicantName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('Sreemangal / Moulvibazar');
  const [coverNote, setCoverNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedId, setSubmittedId] = useState<number | null>(null);

  const toggleRole = (role: string) => {
    setRoles((prev) =>
      prev.includes(role) ? prev.filter((item) => item !== role) : [...prev, role]
    );
    setError('');
  };

  const handleNext = () => {
    setError('');
    if (step === 1) {
      if (roles.length === 0) {
        setError('Please select at least one role you are applying for.');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (portfolioUrl.trim()) {
        try {
          const parsed = new URL(portfolioUrl.trim());
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            setError('Portfolio link must start with https:// or http://');
            return;
          }
        } catch {
          setError('Please enter a valid portfolio URL starting with https://');
          return;
        }
      }
      setStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!applicantName.trim() || !phone.trim() || !email.trim()) {
      setError('Please fill in your name, phone number, and email.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/careers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roles,
          applicantName,
          phone,
          email,
          city,
          experienceYears,
          portfolioUrl: portfolioUrl.trim(),
          gearSummary,
          coverNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not submit your application.');
        return;
      }
      setSubmittedId(data.id ?? 1);
    } catch {
      setError('Network error while submitting. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const progressPct = submittedId ? 100 : step === 1 ? 33 : step === 2 ? 66 : 100;

  return (
    <div className="bg-white">
      <section className="py-16 sm:py-20 px-6 bg-[#F6F6F3] border-b border-[#E3E3DD]">
        <div className="max-w-3xl mx-auto text-center space-y-3">
          <p className="text-xs tracking-[0.22em] text-[#A97A1D] font-semibold">
            CAREERS AT PK PHOTOGRAPHY
          </p>
          <h1 className="font-serif-en text-3xl sm:text-5xl text-[#141414]">
            Start Your Career With Us
          </h1>
          <p className="text-sm sm:text-base text-[#5F5F5A]">
            We are building Bangladesh’s most thoughtful wedding storytelling collective from
            Sreemangal. Share your role, portfolio, and passion below.
          </p>
        </div>
      </section>

      <section className="py-16 sm:py-20 px-6">
        <div className="max-w-3xl mx-auto">
          {/* Progress Bar */}
          <div className="mb-8 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#5F5F5A]">
              <span className={step >= 1 ? 'text-[#141414] font-medium' : ''}>1. Role</span>
              <span className={step >= 2 ? 'text-[#141414] font-medium' : ''}>
                2. Experience &amp; Portfolio
              </span>
              <span className={step >= 3 ? 'text-[#141414] font-medium' : ''}>
                3. Contact Info
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#E3E3DD] overflow-hidden">
              <div
                className="h-full bg-[#A97A1D] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="border border-[#E3E3DD] bg-white p-6 sm:p-10">
            {submittedId ? (
              <div className="text-center py-6 space-y-5">
                <div className="w-14 h-14 mx-auto bg-[#F6F6F3] border border-[#A97A1D] text-[#A97A1D] inline-flex items-center justify-center">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <div className="space-y-2">
                  <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold tabular-nums">
                    APPLICATION #{submittedId} RECEIVED
                  </p>
                  <h2 className="font-serif-en text-3xl text-[#141414]">
                    Thank You for Applying, {applicantName}
                  </h2>
                  <p className="text-sm sm:text-base text-[#5F5F5A] max-w-lg mx-auto">
                    Our creative directors review every portfolio personally. Shortlisted applicants
                    will be invited for a studio meeting or test shoot in Sreemangal.
                  </p>
                </div>
                <div className="pt-2 flex flex-wrap justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedId(null);
                      setStep(1);
                      setCoverNote('');
                    }}
                    className="px-6 py-2.5 border border-[#141414] text-sm text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] transition-colors cursor-pointer"
                  >
                    Submit Another Application
                  </button>
                  <Link
                    to="/"
                    className="px-6 py-2.5 bg-[#141414] text-white text-sm font-medium hover:bg-[#A97A1D] transition-colors"
                  >
                    Return Home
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

                {step === 1 && (
                  <div className="space-y-5">
                    <div className="space-y-1">
                      <h2 className="font-serif-en text-2xl text-[#141414]">
                        Which role are you applying for?
                      </h2>
                      <p className="text-sm text-[#5F5F5A]">
                        Select all creative or production disciplines that fit your skills.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {ROLES.map((role) => {
                        const selected = roles.includes(role);
                        return (
                          <button
                            key={role}
                            type="button"
                            onClick={() => toggleRole(role)}
                            aria-pressed={selected}
                            className={`flex items-center justify-between gap-3 px-4 py-3.5 text-left text-sm border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#101010] border-[#101010] text-[#E9B949] font-medium'
                                : 'bg-white border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D]'
                            }`}
                          >
                            <span>{role}</span>
                            {selected && <Check className="w-4 h-4 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-6">
                    <div className="space-y-1">
                      <h2 className="font-serif-en text-2xl text-[#141414]">
                        Portfolio &amp; Experience
                      </h2>
                      <p className="text-sm text-[#5F5F5A]">
                        Share a link to your best photography gallery, YouTube/Vimeo showreel, or
                        Behance/Google Drive folder.
                      </p>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#141414]">
                        Experience Level
                      </span>
                      <select
                        value={experienceYears}
                        onChange={(e) => setExperienceYears(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                      >
                        {EXPERIENCE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#141414]">
                        Portfolio / Showreel Link (https://...)
                      </span>
                      <input
                        type="url"
                        value={portfolioUrl}
                        onChange={(e) => setPortfolioUrl(e.target.value)}
                        placeholder="https://behance.net/yourname or Google Drive link"
                        className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#141414]">
                        Camera Gear / Editing Software (Optional)
                      </span>
                      <input
                        type="text"
                        value={gearSummary}
                        onChange={(e) => setGearSummary(e.target.value)}
                        placeholder="e.g. Sony A7IV, 35mm f/1.4, Premiere Pro, DaVinci Resolve, Lightroom"
                        className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                      />
                    </label>
                  </div>
                )}

                {step === 3 && (
                  <div className="space-y-6">
                    <div className="space-y-1">
                      <h2 className="font-serif-en text-2xl text-[#141414]">
                        Contact Information
                      </h2>
                      <p className="text-sm text-[#5F5F5A]">
                        Let us know how to reach you for a portfolio review or studio interview.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#141414]">Full Name *</span>
                        <input
                          type="text"
                          required
                          value={applicantName}
                          onChange={(e) => setApplicantName(e.target.value)}
                          placeholder="Your full name"
                          className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                        />
                      </label>

                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#141414]">Phone Number *</span>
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

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#141414]">Email Address *</span>
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                        />
                      </label>

                      <label className="block space-y-1.5">
                        <span className="text-xs font-medium text-[#141414]">Current City</span>
                        <input
                          type="text"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Sreemangal / Sylhet / Dhaka"
                          className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                        />
                      </label>
                    </div>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-medium text-[#141414]">
                        Short Introduction (Optional)
                      </span>
                      <textarea
                        rows={4}
                        value={coverNote}
                        onChange={(e) => setCoverNote(e.target.value)}
                        placeholder="Tell us about your creative style and why you want to work with PK Photography..."
                        className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
                      />
                    </label>
                  </div>
                )}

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
                      {submitting ? 'Submitting...' : 'Submit Application'}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
