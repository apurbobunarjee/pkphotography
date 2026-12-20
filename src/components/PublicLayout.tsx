import { Mail, MapPin, Phone, Clock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND } from '../data/brand';
import { CartDrawer } from './CartDrawer';
import {
  FacebookIcon,
  InstagramIcon,
  SocialLinks,
  YouTubeIcon,
} from './SocialLinks';

export { FacebookIcon, InstagramIcon, YouTubeIcon };

export function BrandBoxLogo({
  variant = 'dark',
  size = 'sm',
}: {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'lg' | 'xs';
}) {
  const isDark = variant === 'dark';
  const boxClasses =
    size === 'lg'
      ? 'w-[76px] h-[76px] px-1.5 text-[15px] leading-[1.2]'
      : size === 'xs'
      ? 'w-[30px] h-[30px] px-0.5 text-[7px] leading-[1.05]'
      : 'w-[46px] h-[46px] px-1 text-[9.5px] leading-[1.15]';

  return (
    <span
      className={`inline-flex flex-col items-center justify-center text-center bn font-bold tracking-normal select-none border-[1.5px] transition-colors ${boxClasses} ${
        isDark
          ? 'border-white/90 text-white bg-black'
          : 'border-[#141414] text-[#141414] bg-white'
      }`}
    >
      <span>পিকে</span>
      <span className={isDark ? 'text-[#e9b949]' : 'text-[#141414]'}>ফটোগ্রাফি</span>
    </span>
  );
}

export function BrandLogo({
  src,
  alt,
  imgClassName,
  fallbackVariant = 'dark',
  fallbackSize = 'sm',
}: {
  src?: string | null;
  alt: string;
  imgClassName?: string;
  fallbackVariant?: 'dark' | 'light';
  fallbackSize?: 'sm' | 'lg' | 'xs';
}) {
  const trimmed = src?.trim() || '';
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [trimmed]);

  if (!trimmed || failed) {
    return <BrandBoxLogo variant={fallbackVariant} size={fallbackSize} />;
  }

  return (
    <img
      src={trimmed}
      alt={alt}
      decoding="async"
      className={imgClassName}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export function OfficeBlock({
  showDirections = false,
}: {
  showDirections?: boolean;
  showYouTube?: boolean;
}) {
  const { settings, getBlock } = useSiteSettings();
  const brandName = settings.brand_name || BRAND.nameEn;
  const heading = getBlock('contact.office.heading', 'Our Office');
  const addressText = getBlock(
    'contact.address',
    settings.address ||
      'College Road, 3rd Floor — opposite Sreemangal Thana Masjid, Sreemangal, Moulvibazar 3210, Bangladesh'
  );
  const phoneDisplay = getBlock('contact.phone', settings.phone || BRAND.phoneDisplay);
  const phoneHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '') || '+8801617666229'}`;
  const email = getBlock('contact.email', settings.email || BRAND.email);
  const hours = getBlock('contact.hours', '');
  const mapsUrl = getBlock('contact.maps_url', BRAND.mapsUrl);

  return (
    <div className="office wrap-narrow">
      <h2>{heading}</h2>
      <p>{addressText}</p>
      {hours && <p>{hours}</p>}
      <p>
        Phone:{' '}
        <a className="inline" href={phoneHref}>
          {phoneDisplay}
        </a>
      </p>
      <p>
        Email:{' '}
        <a className="inline" href={`mailto:${email}`}>
          {email}
        </a>
      </p>
      <SocialLinks settings={settings} brandName={brandName} className="off-socials" />
      {showDirections && mapsUrl && (
        <a
          className="directions-link"
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" />
          </svg>{' '}
          Get Directions
        </a>
      )}
    </div>
  );
}

const HEADER_SOCIAL_PLATFORMS = ['facebook', 'instagram', 'youtube'] as const;

const MENU_PRIMARY_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Portfolio', to: '/portfolio' },
  { label: 'Packages', to: '/packages' },
  { label: 'Why Us', to: '/why-us' },
  { label: 'Book Your Date', to: '/book' },
];

const MENU_SECONDARY_LINKS = [
  { label: 'Journal', to: '/journal' },
  { label: 'Store', to: '/store' },
  { label: 'Career', to: '/career' },
];

const FOOTER_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Portfolio', to: '/portfolio' },
  { label: 'Packages', to: '/packages' },
  { label: 'About', to: '/about' },
  { label: 'Why Us', to: '/why-us' },
  { label: 'Book Us', to: '/book' },
  { label: 'Journal', to: '/journal' },
  { label: 'Store', to: '/store' },
  { label: 'Career', to: '/career' },
];

export function PublicLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const location = useLocation();
  const { itemCount, openDrawer: openCartDrawer } = useCart();
  const { settings, getBlock } = useSiteSettings();

  const brandName = settings.brand_name || BRAND.nameEn;
  const phoneDisplay = getBlock('contact.phone', settings.phone || BRAND.phoneDisplay);
  const phoneHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '') || '+8801617666229'}`;
  const emailDisplay = getBlock('contact.email', settings.email || BRAND.email);
  const addressDisplay = getBlock(
    'contact.address',
    settings.address || BRAND.officeAddress
  );
  const hoursDisplay = getBlock('contact.hours', '');
  const officeHeading = getBlock('contact.office.heading', 'PK Photography Office');
  const customLogoUrl = settings.logo_url?.trim() || '';
  const announcementText = getBlock('announcement.text', '').trim();
  const announcementUrl = getBlock('announcement.url', '').trim();
  const footerTagline = getBlock(
    'footer.tagline',
    'Others Capture Images, We Capture Emotions'
  );
  const footerCopyright = getBlock('footer.copyright', `Copyright © 2026 ${brandName}`);

  // Sticky header scroll elevation
  useEffect(() => {
    const onScroll = () => {
      setIsScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close drawer and scroll to top (or hash) on route change
  useEffect(() => {
    setDrawerOpen(false);
    if (location.hash) {
      const targetId = location.hash.slice(1);
      const timer = setTimeout(() => {
        const el =
          document.getElementById(targetId) ||
          (targetId === 'founders' ? document.getElementById('ownersBlock') : null);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 60);
      return () => clearTimeout(timer);
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname, location.hash]);

  // Body scroll lock & Escape key
  useEffect(() => {
    if (drawerOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen]);

  const isPackagesRoute = location.pathname.startsWith('/packages');
  const isPortfolioRoute =
    location.pathname.startsWith('/portfolio') ||
    location.pathname.startsWith('/stories') ||
    location.pathname.startsWith('/story');
  const isJournalRoute = location.pathname.startsWith('/journal');

  return (
    <div className="pk-public-shell">
      {/* ================= STICKY HEADER (Reference-exact black bar) ================= */}
      <header className={`topbar${isScrolled ? ' scrolled' : ''}`}>
        <div className="topbar-in">
          {/* Extreme top-left: compact PK logo */}
          <Link className="brand" to="/" aria-label={`${brandName} — home`}>
            <BrandLogo
              src={customLogoUrl}
              alt={`${brandName} logo — পিকে ফটোগ্রাফি`}
              imgClassName="brand-logo"
              fallbackVariant="dark"
              fallbackSize="sm"
            />
          </Link>

          {/* Right side ONLY: Facebook, Instagram, YouTube + plain borderless hamburger */}
          <div className="top-actions">
            <SocialLinks
              settings={settings}
              brandName={brandName}
              platforms={[...HEADER_SOCIAL_PLATFORMS]}
              className="top-socials"
            />

            <button
              className="burger"
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-controls="site-menu-panel"
              aria-haspopup="true"
              aria-expanded={drawerOpen}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6h18M3 12h18M3 18h18" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* ================= SLIDE-IN MENU PANEL ================= */}
      <div
        className={`menu-overlay${drawerOpen ? ' open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden={!drawerOpen}
      />
      <aside
        id="site-menu-panel"
        className={`menu-panel${drawerOpen ? ' open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Site navigation menu"
        aria-hidden={!drawerOpen}
      >
        <div className="flex items-center justify-between gap-3">
          <Link
            to="/"
            onClick={() => setDrawerOpen(false)}
            className="inline-flex items-center min-h-[44px]"
            aria-label={`${brandName} — home`}
          >
            <BrandLogo
              src={customLogoUrl}
              alt={`${brandName} logo`}
              imgClassName="max-h-[40px] w-auto object-contain"
              fallbackVariant="dark"
              fallbackSize="sm"
            />
          </Link>
          <button
            className="menu-x"
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
          >
            ✕
          </button>
        </div>

        <nav aria-label="Main navigation">
          {MENU_PRIMARY_LINKS.map((item) => {
            const activeOverride =
              (item.to === '/packages' && isPackagesRoute) ||
              (item.to === '/portfolio' && isPortfolioRoute);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) => (isActive || activeOverride ? 'active' : '')}
              >
                {item.label}
              </NavLink>
            );
          })}

          <hr className="menu-divider" />

          {MENU_SECONDARY_LINKS.map((item) => {
            const activeOverride = item.to === '/journal' && isJournalRoute;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  `small${isActive || activeOverride ? ' active' : ''}`
                }
              >
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="menu-foot">
          <div className="mb-4">
            <SocialLinks
              settings={settings}
              brandName={brandName}
              className="foot-socials"
            />
          </div>
          <p className="m-0">
            {brandName} · {BRAND.city}
          </p>
          <p className="mt-1 mb-0">
            Call us — <a href={phoneHref}>{phoneDisplay}</a>
          </p>
          <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
            <Link
              to="/admin/login"
              onClick={() => setDrawerOpen(false)}
              className="!text-white/55 hover:!text-[#e8c877] !font-normal transition-colors min-h-[44px] inline-flex items-center"
            >
              Studio Admin Portal
            </Link>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                openCartDrawer();
              }}
              className="text-white/65 hover:text-[#e8c877] transition-colors cursor-pointer bg-transparent border-0 p-0 text-xs min-h-[44px] inline-flex items-center"
            >
              Cart ({itemCount})
            </button>
          </div>
        </div>
      </aside>

      {/* ================= MAIN CONTENT ================= */}
      <main className="flex-1">
        {announcementText && (
          <div className="bg-[#141414] text-[#f5f3ee] border-b border-white/10 text-center text-xs py-2.5 px-4 tracking-wide">
            {announcementUrl ? (
              announcementUrl.startsWith('/') ? (
                <Link to={announcementUrl} className="hover:text-[#e9b949] transition-colors">
                  {announcementText}
                </Link>
              ) : (
                <a
                  href={announcementUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-[#e9b949] transition-colors"
                >
                  {announcementText}
                </a>
              )
            ) : (
              <span>{announcementText}</span>
            )}
          </div>
        )}
        <Outlet />
      </main>

      {/* ================= FOOTER ================= */}
      <footer className="site-foot">
        <div className="max-w-[1180px] mx-auto px-5 sm:px-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12">
            {/* Brand, Tagline & 6-Platform Social Row */}
            <div className="md:col-span-5 space-y-5">
              <Link
                to="/"
                className="inline-flex items-center gap-3 text-white no-underline"
                aria-label={`${brandName} — home`}
              >
                <BrandLogo
                  src={customLogoUrl}
                  alt={`${brandName} logo`}
                  imgClassName="max-h-[52px] w-auto object-contain"
                  fallbackVariant="dark"
                  fallbackSize="sm"
                />
              </Link>

              {footerTagline && (
                <p className="font-serif-en italic text-base text-[#e9b949]/90 m-0 max-w-sm leading-relaxed">
                  {footerTagline}
                </p>
              )}

              <SocialLinks
                settings={settings}
                brandName={brandName}
                className="foot-socials pt-1"
              />
            </div>

            {/* Quick Links (No Services) */}
            <div className="md:col-span-3 space-y-3">
              <h2 className="font-serif-en text-lg font-bold text-white m-0 tracking-tight">
                Explore
              </h2>
              <nav className="foot-nav" aria-label="Footer navigation">
                {FOOTER_LINKS.map((item) => (
                  <Link key={item.to} to={item.to}>
                    {item.label}
                  </Link>
                ))}
                <Link to="/admin/login">Admin</Link>
              </nav>
            </div>

            {/* Studio Contact Info */}
            <div className="md:col-span-4 space-y-3">
              <h2 className="font-serif-en text-lg font-bold text-white m-0 tracking-tight">
                {officeHeading}
              </h2>
              <div className="space-y-3 text-sm text-[#cfcaba] leading-relaxed">
                <p className="flex items-start gap-2.5 m-0">
                  <MapPin className="w-4 h-4 text-[#e9b949] shrink-0 mt-1" aria-hidden="true" />
                  <span>{addressDisplay}</span>
                </p>
                {hoursDisplay && (
                  <p className="flex items-start gap-2.5 m-0">
                    <Clock className="w-4 h-4 text-[#e9b949] shrink-0 mt-1" aria-hidden="true" />
                    <span>{hoursDisplay}</span>
                  </p>
                )}
                <div className="flex flex-col gap-1 pt-1">
                  <a className="foot-phone" href={phoneHref}>
                    <Phone className="w-4 h-4 mr-2 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">{phoneDisplay}</span>
                  </a>
                  <a
                    href={`mailto:${emailDisplay}`}
                    className="inline-flex items-center gap-2 text-sm text-[#e6e3da]/85 hover:text-[#e9b949] no-underline min-h-[44px] transition-colors break-all"
                  >
                    <Mail className="w-4 h-4 text-[#e9b949] shrink-0" aria-hidden="true" />
                    <span>{emailDisplay}</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
            <p className="foot-copy">{footerCopyright}</p>
            <p className="text-xs text-white/45 m-0 tracking-wide">
              {BRAND.city} · Est. {BRAND.foundedYear}
            </p>
          </div>
        </div>
      </footer>

      <CartDrawer />
    </div>
  );
}
