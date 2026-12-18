import { Menu, Phone, ShoppingBag, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND } from '../data/brand';
import { CartDrawer } from './CartDrawer';

function FacebookIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.5 21v-7.5h2.5l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 4v2.2H8v3h2.5V21h3z" />
    </svg>
  );
}

function InstagramIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function YouTubeIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 7.2 28.4 28.4 0 0 0 2 12a28.4 28.4 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9c.3-1.6.4-3.2.4-4.8s-.1-3.2-.4-4.8zM10 15.1V8.9l5.2 3.1-5.2 3.1z" />
    </svg>
  );
}

export function BrandBoxLogo({
  variant = 'dark',
  size = 'sm',
}: {
  variant?: 'dark' | 'light';
  size?: 'sm' | 'lg';
}) {
  const isDark = variant === 'dark';
  const boxClasses =
    size === 'lg'
      ? 'w-20 h-20 px-2 text-base leading-tight'
      : 'w-11 h-11 px-1 text-[10px] leading-[1.15]';

  return (
    <span
      className={`inline-flex flex-col items-center justify-center text-center font-bn font-semibold tracking-normal select-none border transition-colors ${boxClasses} ${
        isDark
          ? 'border-[#E9B949]/80 text-white bg-black'
          : 'border-[#141414] text-[#141414] bg-white'
      }`}
    >
      <span>পিকে</span>
      <span className={isDark ? 'text-[#E9B949]' : 'text-[#A97A1D]'}>ফটোগ্রাফি</span>
    </span>
  );
}

const PRIMARY_DRAWER_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Packages', to: '/packages' },
  { label: 'Store', to: '/store' },
  { label: 'Journal', to: '/journal' },
  { label: 'Book Us', to: '/book' },
  { label: 'Why Us', to: '/why-us' },
  { label: 'Career', to: '/career' },
];

const SECONDARY_DRAWER_LINKS = [
  { label: 'Stories', to: '/stories' },
  { label: 'Services', to: '/services' },
  { label: 'Owners', to: '/about#founders' },
];

const FOOTER_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Packages', to: '/packages' },
  { label: 'Store', to: '/store' },
  { label: 'Journal', to: '/journal' },
  { label: 'Why Us', to: '/why-us' },
  { label: 'Contact', to: '/book' },
  { label: 'Career', to: '/career' },
];

export function PublicLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const { itemCount, openDrawer: openCartDrawer } = useCart();
  const { settings } = useSiteSettings();

  const brandName = settings.brand_name || BRAND.nameEn;
  const phoneDisplay = settings.phone || BRAND.phoneDisplay;
  const phoneHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '') || '+8801725086812'}`;
  const facebookUrl = settings.facebook_url || BRAND.socials.facebook;
  const instagramUrl = settings.instagram_url || BRAND.socials.instagram;
  const youtubeUrl = settings.youtube_url || BRAND.socials.youtube;

  // Close drawer and scroll to top (or hash) on route change
  useEffect(() => {
    setDrawerOpen(false);
    if (location.hash) {
      const targetId = location.hash.slice(1);
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname, location.hash]);

  // Escape key closes drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#141414]">
      {/* Exact Black Top Header Bar */}
      <header className="sticky top-0 z-40 h-16 bg-black text-white border-b border-white/10">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-8 flex items-center justify-between gap-6">
          {/* Left: Square boxed Bengali logo linking to / */}
          <Link
            to="/"
            className="inline-flex items-center gap-3 group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E9B949] shrink-0"
            aria-label="PK Photography Home"
          >
            <BrandBoxLogo variant="dark" size="sm" />
            <span className="hidden sm:inline font-serif-en text-base tracking-wide text-white/95 group-hover:text-[#E9B949] transition-colors whitespace-nowrap">
              {brandName}
            </span>
          </Link>

          {/* Right: 3 Social Icons + Hamburger Menu Button */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <a
              href={facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="PK Photography on Facebook"
              className="w-9 h-9 inline-flex items-center justify-center rounded-full text-white/80 hover:text-[#E9B949] hover:bg-white/10 transition-colors"
            >
              <FacebookIcon className="w-4 h-4" />
            </a>
            <a
              href={instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="PK Photography on Instagram"
              className="w-9 h-9 inline-flex items-center justify-center rounded-full text-white/80 hover:text-[#E9B949] hover:bg-white/10 transition-colors"
            >
              <InstagramIcon className="w-4 h-4" />
            </a>
            <a
              href={youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="PK Photography on YouTube"
              className="w-9 h-9 inline-flex items-center justify-center rounded-full text-white/80 hover:text-[#E9B949] hover:bg-white/10 transition-colors"
            >
              <YouTubeIcon className="w-4 h-4" />
            </a>

            <span className="h-5 w-px bg-white/15 mx-1" aria-hidden="true" />

            <button
              type="button"
              onClick={openCartDrawer}
              aria-label={`Open shopping cart (${itemCount} items)`}
              className="relative h-10 px-2 inline-flex items-center justify-center gap-1.5 text-white hover:text-[#E9B949] transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-5 h-5" strokeWidth={1.75} />
              {itemCount > 0 && (
                <span className="text-xs font-semibold text-[#E9B949] tabular-nums">
                  {itemCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="w-10 h-10 inline-flex items-center justify-center text-white hover:text-[#E9B949] transition-colors cursor-pointer"
            >
              <Menu className="w-6 h-6" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </header>

      {/* Right-Side Dark Slide-Out Navigation Drawer */}
      <div
        className={`fixed inset-0 z-50 transition-opacity duration-200 ${
          drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-hidden={!drawerOpen}
      >
        {/* Backdrop */}
        <div
          className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
          onClick={() => setDrawerOpen(false)}
        />

        {/* Drawer Panel (#101010) */}
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Site navigation"
          className={`absolute top-0 right-0 h-full w-full max-w-[340px] bg-[#101010] text-white border-l border-white/10 flex flex-col justify-between transition-transform duration-200 ease-out ${
            drawerOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        >
          {/* Drawer Header */}
          <div className="px-7 pt-6 pb-5 border-b border-white/10 flex items-center justify-between">
            <Link
              to="/"
              onClick={() => setDrawerOpen(false)}
              className="inline-flex items-center gap-3"
            >
              <BrandBoxLogo variant="dark" size="sm" />
              <span className="font-serif-en text-base tracking-wide text-white">
                {brandName}
              </span>
            </Link>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="w-10 h-10 inline-flex items-center justify-center text-white/75 hover:text-[#E9B949] transition-colors cursor-pointer"
            >
              <X className="w-6 h-6" strokeWidth={1.75} />
            </button>
          </div>

          {/* Drawer Navigation Links */}
          <nav className="flex-1 overflow-y-auto px-7 py-6">
            <ul className="space-y-1">
              {PRIMARY_DRAWER_LINKS.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      `block py-2.5 text-lg font-serif-en tracking-wide transition-colors ${
                        isActive
                          ? 'text-[#E9B949] font-medium'
                          : 'text-white/90 hover:text-[#E9B949]'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>

            <div className="my-6 border-t border-white/12" />

            <ul className="space-y-1">
              {SECONDARY_DRAWER_LINKS.map((item) => {
                const isOwnersActive =
                  item.to === '/about#founders' &&
                  location.pathname === '/about' &&
                  location.hash === '#founders';
                const isRouteActive =
                  item.to !== '/about#founders' && location.pathname === item.to;

                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      onClick={() => setDrawerOpen(false)}
                      className={`block py-2 text-sm tracking-wide transition-colors ${
                        isOwnersActive || isRouteActive
                          ? 'text-[#E9B949] font-medium'
                          : 'text-white/70 hover:text-[#E9B949]'
                      }`}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Drawer Footer */}
          <div className="px-7 py-6 border-t border-white/10 bg-black/40 space-y-2.5">
            <p className="text-xs text-white/65 tracking-wide">
              {brandName} · {BRAND.city}
            </p>
            <a
              href={phoneHref}
              className="inline-flex items-center gap-2 text-sm font-medium text-[#E9B949] hover:text-white transition-colors tabular-nums"
            >
              <Phone className="w-4 h-4" />
              {phoneDisplay}
            </a>
            <div className="pt-2">
              <Link
                to="/admin/login"
                onClick={() => setDrawerOpen(false)}
                className="text-xs text-white/45 hover:text-white/80 transition-colors"
              >
                Studio Admin Portal
              </Link>
            </div>
          </div>
        </aside>
      </div>

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Clean White Footer */}
      <footer className="bg-white border-t border-[#E3E3DD] py-14 px-4 sm:px-8">
        <div className="max-w-[1160px] mx-auto flex flex-col items-center text-center space-y-7">
          {/* 3 Dark Circular Social Icons */}
          <div className="flex items-center gap-4">
            <a
              href={facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook"
              className="w-10 h-10 rounded-full bg-[#141414] text-white hover:bg-[#A97A1D] transition-colors inline-flex items-center justify-center"
            >
              <FacebookIcon className="w-4 h-4" />
            </a>
            <a
              href={instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram"
              className="w-10 h-10 rounded-full bg-[#141414] text-white hover:bg-[#A97A1D] transition-colors inline-flex items-center justify-center"
            >
              <InstagramIcon className="w-4 h-4" />
            </a>
            <a
              href={youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="YouTube"
              className="w-10 h-10 rounded-full bg-[#141414] text-white hover:bg-[#A97A1D] transition-colors inline-flex items-center justify-center"
            >
              <YouTubeIcon className="w-4 h-4" />
            </a>
          </div>

          {/* Clean Navigation Links */}
          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap items-center justify-center gap-x-7 gap-y-2.5 text-sm text-[#141414]"
          >
            {FOOTER_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="hover:text-[#A97A1D] transition-colors whitespace-nowrap"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Copyright & Phone */}
          <div className="space-y-1.5 pt-2 border-t border-[#E3E3DD]/70 w-full max-w-md">
            <p className="text-xs tracking-[0.14em] text-[#5F5F5A]">{BRAND.copyright}</p>
            <div className="flex items-center justify-center gap-3 text-sm">
              <a
                href={phoneHref}
                className="text-[#A97A1D] hover:text-[#141414] font-medium transition-colors tabular-nums"
              >
                {phoneDisplay}
              </a>
              <span className="text-[#E3E3DD]" aria-hidden="true">
                ·
              </span>
              <Link
                to="/admin/login"
                className="text-xs text-[#5F5F5A] hover:text-[#141414] transition-colors"
              >
                Admin
              </Link>
            </div>
          </div>
        </div>
      </footer>

      <CartDrawer />
    </div>
  );
}
