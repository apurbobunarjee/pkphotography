import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FacebookIcon, InstagramIcon, OfficeBlock } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import type { TeamMemberRecord } from '../types/cms';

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

function getFacebookButtonLabel(name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return first ? `${first} on Facebook` : 'Facebook';
}

export function AboutPage() {
  const { getBlock } = useSiteSettings();
  const [members, setMembers] = useState<TeamMemberRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/team-members')
      .then((res) => (res.ok ? res.json() : { members: [] }))
      .then((data) => {
        if (!active) return;
        setMembers(Array.isArray(data?.members) ? data.members : []);
      })
      .catch(() => {
        if (active) setMembers([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const founders = useMemo(
    () => members.filter((m) => m.groupType === 'founder'),
    [members]
  );

  const teamMembers = useMemo(
    () => members.filter((m) => m.groupType === 'member'),
    [members]
  );

  const pageTitle = getBlock('about.page.title', 'About Us');
  const welcomeHeading = getBlock('about.welcome.heading', 'PK Photography-তে স্বাগতম');
  const storyBodyRaw = getBlock('about.story.body', '');
  const storyParagraphs = useMemo(
    () =>
      storyBodyRaw
        ? storyBodyRaw
            .split(/\n{2,}/)
            .map((p) => p.trim())
            .filter(Boolean)
        : [],
    [storyBodyRaw]
  );
  const aboutTagline = getBlock(
    'about.tagline',
    'PK Photography — Capturing Moments. Preserving Emotions.'
  );
  const aboutMeta = getBlock('about.meta', 'শ্রীমঙ্গল, বাংলাদেশ | পথচলা ২০১৬ থেকে');
  const foundersHeading = getBlock('about.founders.heading', 'Founding Members');
  const foundersSubtext = getBlock(
    'about.founders.subtext',
    'Meet the owners — the photographers who started PK Photography and still lead every shoot.'
  );
  const teamHeading = getBlock('about.team.heading', 'Our Team');
  const teamSubtext = getBlock(
    'about.team.subtext',
    'The people behind the camera with Bijoy & Bikash on every shoot.'
  );
  const careerHeading = getBlock('about.career.heading', 'Start your career with us');
  const careerCtaLabel = getBlock('about.career.cta_label', 'See Openings');

  return (
    <div className="pk-page-animate">
      <section className="page-sec" style={{ paddingBottom: '10px' }}>
        <div className="wrap-narrow">
          <h1 className="sec-title-sans">{pageTitle}</h1>
          <div className="about-copy bn">
            <h2 className="about-welcome">{welcomeHeading}</h2>
            {storyParagraphs.length > 0 ? (
              storyParagraphs.map((para, idx) => <p key={`about-p-${idx}`}>{para}</p>)
            ) : (
              <>
                <p>
                  বাংলাদেশের শ্রীমঙ্গল থেকে যাত্রা শুরু করা একটি সৃজনশীল ওয়েডিং ফটোগ্রাফি ও
                  সিনেমাটোগ্রাফি প্রতিষ্ঠান।
                </p>
                <p>
                  <span className="bn-year">২০১৬</span> সালে আমাদের পথচলার শুরু—মানুষের জীবনের অনন্য
                  মুহূর্ত, অকৃত্রিম অনুভূতি এবং সময়ের কাছে হারিয়ে যেতে বসা গল্পগুলোকে ধরে রাখার এক
                  ভালোবাসা থেকে।
                </p>
              </>
            )}
            <p className="about-tagline">
              <strong>{aboutTagline}</strong>
            </p>
            <p className="about-meta">{aboutMeta}</p>
          </div>
        </div>

        {/* Founding Members (100% DB-Driven) */}
        {!loading && founders.length > 0 && (
          <div className="about-block" id="ownersBlock">
            <div id="founders" />
            <p className="caps-label">Our Team</p>
            <h2 className="sec-title">{foundersHeading}</h2>
            <p className="sec-intro">{foundersSubtext}</p>
            <div className="people-grid">
              {founders.map((founder) => (
                <article className="person" key={founder.id}>
                  {founder.photoUrl ? (
                    <ResilientImage
                      src={founder.photoUrl}
                      alt={`${founder.name} — ${founder.role} at PK Photography`}
                      fallbackTitle={founder.name}
                      loading="lazy"
                      className="w-[212px] h-[212px] rounded-full object-cover object-top mx-auto mb-[18px]"
                    />
                  ) : (
                    <div
                      className="w-[212px] h-[212px] rounded-full bg-[#101010] text-[#E9B949] font-serif-en text-4xl font-bold flex items-center justify-center mx-auto mb-[18px] shadow-[0_10px_30px_rgba(0,0,0,0.14)]"
                      aria-hidden="true"
                    >
                      {getInitials(founder.name)}
                    </div>
                  )}
                  <h3>{founder.name}</h3>
                  <p className="role">{founder.role}</p>
                  {(isSafeHttpUrl(founder.facebookUrl) || isSafeHttpUrl(founder.instagramUrl)) && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {isSafeHttpUrl(founder.facebookUrl) && (
                        <a
                          className="fb-btn"
                          href={founder.facebookUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <FacebookIcon /> {getFacebookButtonLabel(founder.name)}
                        </a>
                      )}
                      {isSafeHttpUrl(founder.instagramUrl) && (
                        <a
                          className="fb-btn"
                          href={founder.instagramUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <InstagramIcon /> Instagram
                        </a>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}

        {/* Our Team (100% DB-Driven — Neatly hidden if zero active team members) */}
        {!loading && teamMembers.length > 0 && (
          <div className="about-block" id="teamBlock">
            <h2 className="sec-title" style={{ fontSize: 'clamp(1.6rem, 3.2vw, 2.1rem)' }}>
              {teamHeading}
            </h2>
            <p className="sec-intro">{teamSubtext}</p>
            <div className="team-grid px-5">
              {teamMembers.map((member) => (
                <article className="person" key={member.id}>
                  {member.photoUrl ? (
                    <ResilientImage
                      src={member.photoUrl}
                      alt={`${member.name} — ${member.role} at PK Photography`}
                      fallbackTitle={member.name}
                      loading="lazy"
                      className="w-[152px] h-[152px] sm:w-[172px] sm:h-[172px] rounded-full object-cover object-top mx-auto mb-[14px]"
                    />
                  ) : (
                    <div
                      className="w-[152px] h-[152px] sm:w-[172px] sm:h-[172px] rounded-full bg-[#101010] text-[#E9B949] font-serif-en text-2xl font-bold flex items-center justify-center mx-auto mb-[14px] shadow-[0_10px_24px_rgba(0,0,0,0.12)]"
                      aria-hidden="true"
                    >
                      {getInitials(member.name)}
                    </div>
                  )}
                  <h3 style={{ fontSize: '1.18rem' }}>{member.name}</h3>
                  <p className="role">{member.role}</p>
                  {(isSafeHttpUrl(member.facebookUrl) || isSafeHttpUrl(member.instagramUrl)) && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {isSafeHttpUrl(member.facebookUrl) && (
                        <a
                          className="fb-btn"
                          style={{ minHeight: '36px', padding: '7px 14px', fontSize: '0.82rem' }}
                          href={member.facebookUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <FacebookIcon /> Facebook
                        </a>
                      )}
                      {isSafeHttpUrl(member.instagramUrl) && (
                        <a
                          className="fb-btn"
                          style={{ minHeight: '36px', padding: '7px 14px', fontSize: '0.82rem' }}
                          href={member.instagramUrl!}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <InstagramIcon /> Instagram
                        </a>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}

        {/* Career Callout */}
        <div className="career-callout wrap-narrow">
          <h2>{careerHeading}</h2>
          <Link className="btn-outline" to="/career">
            {careerCtaLabel}
          </Link>
        </div>

        {/* Our Office */}
        <OfficeBlock showDirections />
      </section>
    </div>
  );
}
