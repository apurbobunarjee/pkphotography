import { ArrowRight, MessageCircle, Phone } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FacebookIcon, InstagramIcon } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { Reveal } from '../components/Reveal';
import { normalizeWhatsAppSocialUrl } from '../components/SocialLinks';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND, WHY_US_FAQS } from '../data/brand';
import type { FaqItemRecord, TeamMemberRecord } from '../types/cms';
import { formatCount } from '../utils/formatCount';

function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function WhyUsPage() {
  const { settings, getBlock } = useSiteSettings();
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const [liveFaqs, setLiveFaqs] = useState<FaqItemRecord[] | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMemberRecord[]>([]);
  const [storyCount, setStoryCount] = useState<number>(0);
  const [packageCount, setPackageCount] = useState<number>(0);
  const [statsLoaded, setStatsLoaded] = useState(false);

  const brandName = settings.brand_name?.trim() || BRAND.nameEn;
  const phoneDisplay = getBlock('contact.phone', settings.phone || BRAND.phoneDisplay);
  const phoneHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '') || '+8801617666229'}`;

  useEffect(() => {
    let active = true;

    Promise.all([
      fetch('/api/faqs', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
      fetch('/api/albums?type=photo', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
      fetch('/api/packages', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
      fetch('/api/team-members', { cache: 'no-store' })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
    ]).then(([faqData, albumData, pkgData, teamData]) => {
      if (!active) return;
      if (Array.isArray(faqData?.faqs)) {
        setLiveFaqs(faqData.faqs as FaqItemRecord[]);
      }
      if (Array.isArray(albumData?.albums)) {
        setStoryCount(albumData.albums.length);
      }
      if (Array.isArray(pkgData?.packages)) {
        setPackageCount(pkgData.packages.length);
      }
      if (Array.isArray(teamData?.members)) {
        setTeamMembers(teamData.members as TeamMemberRecord[]);
      }
      setStatsLoaded(true);
    });

    return () => {
      active = false;
    };
  }, []);

  // Existing CMS content blocks (admin-editable)
  const heading = getBlock('why_us.page.title', 'Why Us');
  const intro = getBlock(
    'why_us.page.intro',
    `Everything couples and families usually ask us before booking. If your question is not here, call us at ${phoneDisplay} — we are happy to talk.`
  );
  const studioTagline = getBlock(
    'home.intro.tagline',
    'Others Capture Images, We Capture Emotions'
  );
  const teamHeading = getBlock('about.founders.heading', 'The People Behind the Camera');
  const teamSubtext = getBlock(
    'about.founders.subtext',
    'Meet the studio team who lead every wedding and outdoor shoot.'
  );
  const bookTitle = getBlock('book.page.title', 'Ready to Reserve Your Date?');
  const bookIntro = getBlock(
    'book.page.intro',
    'Check availability for your wedding or outdoor session and review transparent packages directly with our team.'
  );

  // Use live DB FAQs (with dynamic package prices resolved server-side); fallback omits outdated static price contradiction
  const displayItems = useMemo(
    () =>
      liveFaqs !== null
        ? liveFaqs.map((f) => ({
            key: `faq-${f.id}`,
            question: f.questionEn,
            answer: f.answerEn,
          }))
        : WHY_US_FAQS.filter((item) => !item.answer.includes('Contact for price')).map((item) => ({
            key: item.question,
            question: item.question,
            answer: item.answer,
          })),
    [liveFaqs]
  );

  // Verified facts strictly from BRAND constants & live DB counts (no invented numbers or claims)
  const verifiedStats = useMemo(() => {
    const items: Array<{ value: string; label: string; detail: string }> = [
      {
        value: `Est. ${BRAND.foundedYear}`,
        label: BRAND.city,
        detail: 'In-house wedding photography & cinematography studio.',
      },
    ];
    if (storyCount > 0) {
      items.push({
        value: String(storyCount),
        label: storyCount === 1 ? 'Published Story' : 'Published Stories',
        detail: 'Real wedding monographs and galleries in our live portfolio.',
      });
    }
    if (packageCount > 0) {
      items.push({
        value: String(packageCount),
        label: packageCount === 1 ? 'Transparent Package' : 'Transparent Packages',
        detail: 'Published wedding and outdoor tiers with clear BDT pricing.',
      });
    }
    if (teamMembers.length > 0) {
      items.push({
        value: String(teamMembers.length),
        label: teamMembers.length === 1 ? 'Lead Studio Member' : 'Lead Studio Members',
        detail: 'Dedicated photographers and directors leading every shoot.',
      });
    }
    return items;
  }, [storyCount, packageCount, teamMembers.length]);

  const whatsappBase = normalizeWhatsAppSocialUrl(
    settings.whatsapp_url || settings.whatsapp_number || ''
  );
  const whatsappHref = useMemo(() => {
    if (!whatsappBase) return '';
    try {
      const u = new URL(whatsappBase);
      u.searchParams.set(
        'text',
        `Hello ${brandName}, I have a question about booking wedding coverage.`
      );
      return u.toString();
    } catch {
      return whatsappBase;
    }
  }, [whatsappBase, brandName]);

  return (
    <div className="pk-page-animate bg-white">
      {/* ================= 1. INTRO & STUDIO OVERVIEW ================= */}
      <section className="page-sec pb-14 sm:pb-16 border-b border-[#E3E3DD]">
        <div className="max-w-[820px] mx-auto px-5 text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-[#A97A1D] m-0 mb-2">
            {`Est. ${BRAND.foundedYear} · ${BRAND.city}`}
          </p>
          <h1 className="sec-title-sans">{heading}</h1>
          <p className="sec-intro">{intro}</p>
          {studioTagline && (
            <p className="font-serif-en italic text-lg sm:text-xl text-[#A97A1D] mt-5 mb-0">
              {studioTagline}
            </p>
          )}
        </div>

        {/* ================= 2. VERIFIED LIVE FACTS ================= */}
        <div className="max-w-[1080px] mx-auto px-5 mt-12">
          {!statsLoaded ? (
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 min-h-[124px]"
              aria-busy="true"
            >
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="border-t border-[#E3E3DD] pt-4 space-y-2 animate-pulse">
                  <div className="h-7 w-24 bg-[#F6F6F3]" />
                  <div className="h-4 w-32 bg-[#F6F6F3]" />
                  <div className="h-3.5 w-full bg-[#F6F6F3]" />
                </div>
              ))}
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-8 ${
                verifiedStats.length >= 4
                  ? 'lg:grid-cols-4'
                  : verifiedStats.length === 3
                  ? 'lg:grid-cols-3'
                  : 'lg:grid-cols-2 max-w-[720px] mx-auto'
              }`}
            >
              {verifiedStats.map((stat) => (
                <div key={stat.label} className="border-t border-[#141414] pt-4 space-y-1.5">
                  <p className="font-serif-en text-2xl sm:text-3xl font-extrabold text-[#141414] tabular-nums m-0">
                    {stat.value}
                  </p>
                  <p className="text-sm font-semibold text-[#141414] m-0">{stat.label}</p>
                  <p className="text-sm text-[#5F5F5A] leading-relaxed m-0">{stat.detail}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ================= 3. LIVE STUDIO TEAM (Hidden cleanly if empty) ================= */}
      {statsLoaded && teamMembers.length > 0 && (
        <Reveal
          as="section"
          aria-label="Studio Team"
          className="bg-[#F6F6F3] border-b border-[#E3E3DD] py-16 sm:py-20 px-5"
        >
          <div className="max-w-[1060px] mx-auto">
            <div className="text-center max-w-[660px] mx-auto mb-12">
              <p className="text-xs font-semibold tracking-[0.18em] text-[#A97A1D] m-0 mb-2">
                {formatCount(teamMembers.length, 'Team Member')}
              </p>
              <h2 className="sec-title">{teamHeading}</h2>
              <p className="sec-intro">{teamSubtext}</p>
            </div>

            <div
              className={`grid grid-cols-1 gap-8 ${
                teamMembers.length === 1
                  ? 'max-w-[420px] mx-auto'
                  : teamMembers.length === 2
                  ? 'md:grid-cols-2 max-w-[820px] mx-auto'
                  : 'md:grid-cols-2 lg:grid-cols-3'
              }`}
            >
              {teamMembers.map((member) => (
                <article
                  key={member.id}
                  className="bg-white border border-[#E3E3DD] p-6 sm:p-7 text-center flex flex-col items-center"
                >
                  {member.photoUrl ? (
                    <ResilientImage
                      src={member.photoUrl}
                      alt={`${member.name} — ${member.role} at ${brandName}`}
                      fallbackTitle={member.name}
                      loading="lazy"
                      className="w-28 h-28 rounded-full object-cover object-top mb-4 border border-[#E3E3DD]"
                    />
                  ) : (
                    <div
                      className="w-28 h-28 rounded-full bg-[#101010] text-[#E9B949] font-serif-en text-2xl font-bold flex items-center justify-center mb-4"
                      aria-hidden="true"
                    >
                      {getInitials(member.name)}
                    </div>
                  )}

                  <h3 className="font-serif-en text-xl font-bold text-[#141414] m-0">
                    {member.name}
                  </h3>
                  <p className="text-xs font-semibold tracking-[0.12em] text-[#A97A1D] mt-1 mb-0">
                    {member.role}
                  </p>
                  {member.bio && member.bio.trim() && (
                    <p className="text-sm text-[#5F5F5A] leading-relaxed mt-3 mb-0 max-w-[34ch]">
                      {member.bio.trim()}
                    </p>
                  )}

                  {(isSafeHttpUrl(member.facebookUrl) || isSafeHttpUrl(member.instagramUrl)) && (
                    <div className="mt-auto pt-5 flex flex-wrap items-center justify-center gap-2">
                      {isSafeHttpUrl(member.facebookUrl) && (
                        <a
                          href={member.facebookUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="fb-btn !min-h-[38px] !py-1.5 !px-3.5 !text-xs"
                        >
                          <FacebookIcon />
                          Facebook
                        </a>
                      )}
                      {isSafeHttpUrl(member.instagramUrl) && (
                        <a
                          href={member.instagramUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="fb-btn !min-h-[38px] !py-1.5 !px-3.5 !text-xs"
                        >
                          <InstagramIcon />
                          Instagram
                        </a>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        </Reveal>
      )}

      {/* ================= 4. EXISTING LIVE FAQ ACCORDION ================= */}
      {displayItems.length > 0 && (
        <section className="py-16 sm:py-20 px-5" aria-label="Frequently Asked Questions">
          <div className="max-w-[820px] mx-auto text-center mb-10">
            <h2 className="sec-title">Frequently Asked Questions</h2>
            <p className="sec-intro">
              Straight answers on packages, team coverage, booking dates, and deliverables.
            </p>
          </div>

          <div className="faq">
            {displayItems.map((item, idx) => {
              const isOpen = openIndex === idx;
              return (
                <div className={`faq-item${isOpen ? ' open' : ''}`} key={item.key}>
                  <button
                    className="faq-q"
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIndex(isOpen ? null : idx)}
                  >
                    <span>{item.question}</span>
                    <span className="chev" aria-hidden="true">
                      <svg viewBox="0 0 24 24">
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </span>
                  </button>
                  {isOpen && <div className="faq-a">{item.answer}</div>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ================= 5. CTA TO BOOK / WHATSAPP ================= */}
      <Reveal as="section" className="bg-[#101010] text-white py-16 sm:py-20 px-5">
        <div className="max-w-[820px] mx-auto text-center space-y-5">
          <p className="text-xs font-semibold tracking-[0.2em] text-[#E9B949] m-0">
            {`${brandName} · ${BRAND.city}`}
          </p>
          <h2 className="font-serif-en font-extrabold text-[clamp(1.85rem,3.8vw,2.65rem)] leading-tight text-white m-0 [text-wrap:balance]">
            {bookTitle}
          </h2>
          <p className="text-[#cfcaba] text-base max-w-[56ch] mx-auto leading-relaxed m-0">
            {bookIntro}
          </p>
          <div className="pt-3 flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Link to="/book" className="btn-gold w-full sm:w-auto">
              Book Your Date
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 border border-white/35 rounded-[3px] text-white hover:border-[#E9B949] hover:text-[#E9B949] font-semibold text-[0.96rem] no-underline whitespace-nowrap transition-colors w-full sm:w-auto"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                Chat on WhatsApp
              </a>
            )}
            <a
              href={phoneHref}
              className="inline-flex items-center justify-center gap-2 min-h-[48px] px-7 border border-white/25 rounded-[3px] text-white/90 hover:border-[#E9B949] hover:text-[#E9B949] font-semibold text-[0.96rem] no-underline whitespace-nowrap transition-colors w-full sm:w-auto"
            >
              <Phone className="w-4 h-4" aria-hidden="true" />
              <span className="tabular-nums">{phoneDisplay}</span>
            </a>
          </div>
        </div>
      </Reveal>
    </div>
  );
}
