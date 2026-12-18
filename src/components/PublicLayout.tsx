import { ShoppingBag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND } from '../data/brand';
import { CartDrawer } from './CartDrawer';

export function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5h1.3V4.9c-.3 0-1.1-.1-2-.1-2 0-3.4 1.2-3.4 3.5V11H8.5v3H11v7h2.5Z" />
    </svg>
  );
}

export function InstagramIcon() {
  return (
    <svg
      className="stroke-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.3" cy="6.7" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function YouTubeIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8c1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8ZM10 15.2V8.8L15.5 12Z" />
    </svg>
  );
}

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
      : 'w-[50px] h-[50px] px-1 text-[10px] leading-[1.15]';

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

export function OfficeBlock({
  showDirections = false,
  showYouTube = false,
}: {
  showDirections?: boolean;
  showYouTube?: boolean;
}) {
  const { settings } = useSiteSettings();
  const phoneDisplay = settings.phone || BRAND.phoneDisplay;
  const phoneHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '') || '+8801617666229'}`;
  const email = settings.email || BRAND.email;
  const facebookUrl = settings.facebook_url || BRAND.socials.facebook;
  const instagramUrl = settings.instagram_url || BRAND.socials.instagram;
  const youtubeUrl = settings.youtube_url || BRAND.socials.youtube;

  return (
    <div className="office wrap-narrow">
      <h2>Our Office</h2>
      <p>
        <b>College Road, 3rd Floor</b> — opposite Sreemangal Thana Masjid,
        <br />
        Sreemangal, Moulvibazar 3210, Bangladesh
      </p>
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
      <div className="off-socials">
        <a
          href={facebookUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="PK Photography on Facebook"
        >
          <FacebookIcon />
        </a>
        <a
          href={instagramUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="PK Photography on Instagram"
        >
          <InstagramIcon />
        </a>
        {showYouTube && (
          <a
            href={youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="PK Photography on YouTube"
          >
            <YouTubeIcon />
          </a>
        )}
      </div>
      {showDirections && (
        <a
          className="directions-link"
          href={BRAND.mapsUrl}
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

const PRIMARY_DRAWER_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Packages', to: '/packages' },
  { label: 'Book Us', to: '/book' },
  { label: 'Why Us', to: '/why-us' },
  { label: 'Career', to: '/career' },
];

const SECONDARY_DRAWER_LINKS = [
  { label: 'Stories', to: '/#featured' },
  { label: 'Services', to: '/services' },
  { label: 'Owners', to: '/about#ownersBlock' },
  { label: 'Store', to: '/store' },
  { label: 'Journal', to: '/journal' },
];

const FOOTER_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Packages', to: '/packages' },
  { label: 'Why us', to: '/why-us' },
  { label: 'Contact', to: '/book' },
  { label: 'Career', to: '/career' },
  { label: 'Store', to: '/store' },
  { label: 'Journal', to: '/journal' },
];

export function PublicLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();
  const { itemCount, openDrawer: openCartDrawer } = useCart();
  const { settings } = useSiteSettings();

  const brandName = settings.brand_name || BRAND.nameEn;
  const phoneDisplay = settings.phone || BRAND.phoneDisplay;
  const phoneHref = `tel:${phoneDisplay.replace(/[^+\d]/g, '') || '+8801617666229'}`;
  const facebookUrl = settings.facebook_url || BRAND.socials.facebook;
  const instagramUrl = settings.instagram_url || BRAND.socials.instagram;
  const youtubeUrl = settings.youtube_url || BRAND.socials.youtube;
  const customLogoUrl = settings.logo_url?.trim() || '';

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
  const isStoryRoute = location.pathname.startsWith('/story');

  return (
    <div className="pk-public-shell">
      {/* ================= HEADER : Fixed 72px Black Bar ================= */}
      <header className="topbar">
        <div className="topbar-in">
          <Link className="brand" to="/" aria-label="PK Photography — home">
            {customLogoUrl ? (
              <img
                className="brand-logo"
                src={customLogoUrl}
                alt="PK Photography logo — পিকে ফটোগ্রাফি"
              />
            ) : (
              <BrandBoxLogo variant="dark" size="sm" />
            )}
          </Link>

          <div className="top-actions">
            <a
              href={facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="PK Photography on Facebook"
            >
              <FacebookIcon />
            </a>
            <a
              href={instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="PK Photography on Instagram"
            >
              <InstagramIcon />
            </a>
            <a
              href={youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="PK Photography on YouTube"
            >
              <YouTubeIcon />
            </a>
            {itemCount > 0 && (
              <button
                type="button"
                className="top-icon-btn"
                onClick={openCartDrawer}
                aria-label={`Open shopping cart (${itemCount} items)`}
              >
                <ShoppingBag className="w-[19px] h-[19px]" strokeWidth={1.9} />
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#e9b949] text-black text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {itemCount}
                </span>
              </button>
            )}
            <button
              className="burger"
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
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

      {/* ================= SLIDE-IN MENU ================= */}
      <div
        className={`menu-overlay${drawerOpen ? ' open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden={!drawerOpen}
      />
      <aside
        className={`menu-panel${drawerOpen ? ' open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Site menu"
        aria-hidden={!drawerOpen}
      >
        <button
          className="menu-x"
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close menu"
        >
          ✕
        </button>

        <nav>
          {PRIMARY_DRAWER_LINKS.map((item) => {
            const activeOverride =
              (item.to === '/packages' && isPackagesRoute) ||
              (item.to === '/' && (location.pathname === '/' || isStoryRoute));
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

          {SECONDARY_DRAWER_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="small"
              onClick={() => setDrawerOpen(false)}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="menu-foot">
          {brandName} · {BRAND.city}
          <br />
          Call us — <a href={phoneHref}>{phoneDisplay}</a>
          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-xs">
            <Link
              to="/admin/login"
              onClick={() => setDrawerOpen(false)}
              className="!text-white/45 hover:!text-[#e8c877] !font-normal transition-colors"
            >
              Studio Admin Portal
            </Link>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                openCartDrawer();
              }}
              className="text-white/55 hover:text-[#e8c877] transition-colors cursor-pointer bg-transparent border-0 p-0 text-xs"
            >
              Cart ({itemCount})
            </button>
          </div>
        </div>
      </aside>

      {/* ================= MAIN CONTENT ================= */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* ================= FOOTER ================= */}
      <footer className="site-foot">
        <div className="foot-socials">
          <a
            href={facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="PK Photography on Facebook"
          >
            <FacebookIcon />
          </a>
          <a
            href={instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="PK Photography on Instagram"
          >
            <InstagramIcon />
          </a>
          <a
            href={youtubeUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="PK Photography on YouTube"
          >
            <YouTubeIcon />
          </a>
        </div>

        <nav className="foot-nav" aria-label="Footer">
          {FOOTER_LINKS.map((item) => (
            <Link key={item.to} to={item.to}>
              {item.label}
            </Link>
          ))}
          <Link to="/admin/login">Admin</Link>
        </nav>

        <p className="foot-copy">{BRAND.copyright}</p>
        <a className="foot-phone" href={phoneHref}>
          {phoneDisplay}
        </a>
      </footer>

      <CartDrawer />
    </div>
  );
}
