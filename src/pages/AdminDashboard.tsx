import {
  Bell,
  Briefcase,
  Calendar,
  CheckCheck,
  ExternalLink,
  FileText,
  FolderKanban,
  HelpCircle,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  Settings,
  ShoppingBag,
  Star,
  Type,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BrandBoxLogo } from '../components/PublicLayout';
import { useAuth } from '../context/AuthContext';
import { formatBdtAmount } from '../context/CartContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND, type PackageItem } from '../data/brand';
import type { AdminAnalyticsPayload, StudioNotificationItem } from '../types/cms';
import { formatCount } from '../utils/formatCount';

interface BookingRecord {
  id: number;
  inquiryMode: string;
  shootTypes: string[];
  eventDate: string;
  packageInterest: string;
  budgetRange: string;
  clientName: string;
  phone: string;
  email: string;
  venue: string;
  notes: string;
  status: string;
  createdAt: string;
}

interface CareerRecord {
  id: number;
  roles: string[];
  applicantName: string;
  phone: string;
  email: string;
  city: string;
  experienceYears: string;
  portfolioUrl: string;
  gearSummary: string;
  coverNote: string;
  status: string;
  createdAt: string;
}

const ADMIN_NAV = [
  { label: 'Dashboard', to: '/admin', icon: LayoutDashboard, end: true, editorAllowed: true },
  { label: 'Portfolio & Galleries', to: '/admin/portfolio', icon: ImageIcon, editorAllowed: true },
  { label: 'Team', to: '/admin/team', icon: Users, editorAllowed: true },
  { label: 'Client Proofing', to: '/admin/proofing', icon: FolderKanban, editorAllowed: false },
  { label: 'Bookings & Calendar', to: '/admin/bookings', icon: Calendar, editorAllowed: false },
  { label: 'Packages', to: '/admin/packages', icon: Package, editorAllowed: false },
  { label: 'Store & Orders', to: '/admin/store', icon: ShoppingBag, editorAllowed: false },
  { label: 'Site Content', to: '/admin/content', icon: Type, editorAllowed: true },
  { label: 'FAQs', to: '/admin/faqs', icon: HelpCircle, editorAllowed: true },
  { label: 'Reviews', to: '/admin/reviews', icon: Star, editorAllowed: true },
  { label: 'Blog & SEO', to: '/admin/blog', icon: FileText, editorAllowed: true },
  { label: 'Careers', to: '/admin/careers', icon: Briefcase, editorAllowed: false },
  { label: 'Users & Settings', to: '/admin/settings', icon: Settings, editorAllowed: true },
];

function isSafeExternalUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function AdminLayout() {
  const { isAuthenticated, authLoading, user, logout, authFetch } = useAuth();
  const { settings } = useSiteSettings();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const customLogoUrl = settings.logo_url?.trim() || '';
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => {
    setLogoFailed(false);
  }, [customLogoUrl]);
  const hasWorkingLogo = Boolean(customLogoUrl) && !logoFailed;
  const brandName = settings.brand_name?.trim() || BRAND.nameEn;
  const showBrandText = settings.admin_show_brand_text !== 'false';
  const brandHasBengali = /[\u0980-\u09FF]/.test(brandName);
  const roleBadgeLabel =
    user?.role === 'super_admin'
      ? 'Super Admin'
      : user?.role === 'editor'
      ? 'Editor'
      : user?.role || 'Studio Admin';

  // Notifications Bell state
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<StudioNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [whatsappNumber, setWhatsappNumber] = useState('8801617666229');
  const [whatsappTemplate, setWhatsappTemplate] = useState(
    'Hello from PK Photography! Regarding: {{title}} — {{message}}'
  );

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await authFetch('/api/admin/notifications');
      const data = await res.json();
      if (res.ok && Array.isArray(data.notifications)) {
        setNotifications(data.notifications);
        setUnreadCount(Number(data.unreadCount || 0));
        if (data.whatsappNumber) setWhatsappNumber(String(data.whatsappNumber));
        if (data.whatsappTemplate) setWhatsappTemplate(String(data.whatsappTemplate));
      }
    } catch {
      // ignore transient errors
    }
  }, [authFetch, isAuthenticated]);

  // Pending reviews count for sidebar badge (hidden when 0)
  const [pendingReviewsCount, setPendingReviewsCount] = useState(0);

  const loadPendingReviewsCount = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await authFetch('/api/admin/reviews?status=pending');
      const data = await res.json();
      if (res.ok && data?.counts && typeof data.counts.pending === 'number') {
        setPendingReviewsCount(data.counts.pending);
      }
    } catch {
      // ignore transient errors
    }
  }, [authFetch, isAuthenticated]);

  useEffect(() => {
    void loadNotifications();
    void loadPendingReviewsCount();
  }, [loadNotifications, loadPendingReviewsCount]);

  useEffect(() => {
    const onReviewsUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ pending?: number }>;
      if (typeof custom.detail?.pending === 'number') {
        setPendingReviewsCount(custom.detail.pending);
      } else {
        void loadPendingReviewsCount();
      }
    };
    window.addEventListener('pk-reviews-updated', onReviewsUpdated);
    return () => window.removeEventListener('pk-reviews-updated', onReviewsUpdated);
  }, [loadPendingReviewsCount]);

  const visibleNav = useMemo(() => {
    if (user?.role === 'super_admin') return ADMIN_NAV;
    return ADMIN_NAV.filter((item) => item.editorAllowed);
  }, [user?.role]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#101010] text-white/80 flex items-center justify-center text-xs uppercase tracking-[0.2em]">
        Verifying Studio Session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/admin/login" replace />;
  }

  const handleSignOut = async () => {
    await logout();
    navigate('/admin/login', { replace: true });
  };

  const handleMarkAllRead = async () => {
    const res = await authFetch('/api/admin/notifications/mark-read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ all: true }),
    });
    if (res.ok) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    }
  };

  const buildWhatsappHref = (item: StudioNotificationItem): string => {
    const text = whatsappTemplate
      .replace(/\{\{title\}\}/g, item.title)
      .replace(/\{\{message\}\}/g, item.message);
    const digits = whatsappNumber.replace(/\D/g, '') || '8801617666229';
    return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="min-h-screen flex bg-[#F6F6F3] text-[#141414]">
      {/* Desktop & Mobile Dark Sidebar (#101010 with #E9B949 active accent) */}
      <div
        className={`fixed inset-0 z-40 bg-black/60 lg:hidden transition-opacity ${
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside
        className={`print:hidden fixed lg:sticky top-0 left-0 z-50 h-screen w-64 shrink-0 bg-[#101010] text-white border-r border-white/10 flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          <div className="min-h-[72px] px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 antialiased">
            <Link
              to="/admin"
              className={`min-w-0 flex-1 ${
                hasWorkingLogo && !showBrandText
                  ? 'flex flex-col items-start gap-1'
                  : 'flex items-center gap-3'
              }`}
            >
              {hasWorkingLogo ? (
                <img
                  src={customLogoUrl}
                  alt={brandName}
                  onError={() => setLogoFailed(true)}
                  className={
                    showBrandText
                      ? 'max-h-11 w-auto max-w-[116px] object-contain shrink-0'
                      : 'max-h-11 w-auto max-w-[184px] object-contain shrink-0'
                  }
                />
              ) : (
                <BrandBoxLogo variant="dark" size="sm" />
              )}
              {(!hasWorkingLogo || showBrandText) ? (
                <div className="min-w-0 leading-tight">
                  <p
                    className={`${
                      brandHasBengali ? 'font-bn' : 'font-serif-en'
                    } text-[15px] font-semibold tracking-wide text-white truncate antialiased`}
                  >
                    {brandName}
                  </p>
                  <p className="text-[10px] font-semibold text-[#E9B949] uppercase tracking-[0.16em] mt-0.5 truncate">
                    {roleBadgeLabel}
                  </p>
                </div>
              ) : (
                <p className="text-[10px] font-semibold text-[#E9B949] uppercase tracking-[0.16em] truncate">
                  {roleBadgeLabel}
                </p>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-white/70 hover:text-[#E9B949] shrink-0 cursor-pointer"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 text-sm transition-colors ${
                      isActive
                        ? 'bg-white/10 text-[#E9B949] font-medium'
                        : 'text-white/75 hover:text-white hover:bg-white/5'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate flex-1">
                    {item.to === '/admin/settings' && user?.role !== 'super_admin'
                      ? 'Account Security'
                      : item.label}
                  </span>
                  {item.to === '/admin/reviews' && pendingReviewsCount > 0 && (
                    <span
                      className="ml-auto inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[11px] font-bold bg-[#E9B949] text-[#101010] tabular-nums shrink-0"
                      aria-label={`${pendingReviewsCount} pending reviews`}
                    >
                      {pendingReviewsCount}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10 space-y-3 bg-black/35">
          <div className="text-xs">
            <p className="text-white font-medium truncate">{user?.name}</p>
            <p className="text-white/55 truncate">{user?.email}</p>
          </div>
          <div className="flex items-center justify-between gap-2 pt-1">
            <Link
              to="/"
              className="text-xs text-white/65 hover:text-[#E9B949] transition-colors"
            >
              View Live Site
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 text-xs text-white/80 hover:text-[#E9B949] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="print:hidden h-16 bg-white border-b border-[#E3E3DD] px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden w-9 h-9 inline-flex items-center justify-center border border-[#E3E3DD] text-[#141414] shrink-0 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link
              to="/admin"
              className="lg:hidden inline-flex items-center gap-2 min-w-0"
              aria-label={brandName}
            >
              {hasWorkingLogo ? (
                <span className="inline-flex items-center bg-[#101010] px-2.5 py-1 shrink-0">
                  <img
                    src={customLogoUrl}
                    alt={brandName}
                    onError={() => setLogoFailed(true)}
                    className="max-h-7 w-auto max-w-[116px] object-contain"
                  />
                </span>
              ) : (
                <span
                  className={`${
                    brandHasBengali ? 'font-bn' : 'font-serif-en'
                  } text-base font-semibold text-[#141414] truncate antialiased`}
                >
                  {brandName}
                </span>
              )}
            </Link>
            <span className="hidden lg:inline font-serif-en text-lg text-[#141414] antialiased truncate">
              Studio Management Workspace
            </span>
          </div>

          <div className="flex items-center gap-4">
            {/* Notifications Bell & Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  if (!notifOpen) void loadNotifications();
                }}
                aria-label="Studio notifications"
                className="relative h-9 px-2.5 border border-[#E3E3DD] inline-flex items-center gap-1.5 text-xs text-[#141414] hover:border-[#A97A1D] cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="font-semibold text-[#A97A1D] tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-[#E3E3DD] shadow-lg z-50">
                  <div className="px-4 py-3 bg-[#101010] text-white flex items-center justify-between">
                    <span className="text-xs uppercase tracking-[0.16em]">
                      Studio Alerts ({unreadCount} unread)
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="inline-flex items-center gap-1 text-[11px] text-[#E9B949] hover:text-white cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Mark All Read
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-[#E3E3DD]">
                    {notifications.length === 0 ? (
                      <p className="p-5 text-xs text-[#5F5F5A] text-center">
                        No notifications logged yet. New bookings, client proofing submissions, and
                        paid store orders will appear here.
                      </p>
                    ) : (
                      notifications.slice(0, 12).map((item) => (
                        <div
                          key={item.id}
                          className={`p-3.5 space-y-1.5 text-xs ${
                            item.isRead ? 'bg-white' : 'bg-[#F6F6F3]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-medium text-[#141414] leading-snug">{item.title}</p>
                            {!item.isRead && (
                              <span className="w-2 h-2 rounded-full bg-[#A97A1D] shrink-0 mt-1" />
                            )}
                          </div>
                          <p className="text-[#5F5F5A] leading-relaxed">{item.message}</p>
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[10px] uppercase tracking-wider text-[#5F5F5A]">
                              {item.eventType.replace('_', ' ')} · {item.status}
                            </span>
                            <a
                              href={buildWhatsappHref(item)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#A97A1D] hover:text-[#141414]"
                            >
                              <MessageCircle className="w-3 h-3" />
                              WhatsApp Alert
                            </a>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/book"
              className="hidden sm:inline text-xs font-medium text-[#A97A1D] hover:text-[#141414] whitespace-nowrap"
            >
              Open Public Site →
            </Link>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-[1280px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

/* Upgraded Admin Analytics & Overview Dashboard (/admin) */
export function AdminOverviewPage() {
  const { authFetch, user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const [analytics, setAnalytics] = useState<AdminAnalyticsPayload | null>(null);
  const [recentBookings, setRecentBookings] = useState<BookingRecord[]>([]);
  const [recentCareers, setRecentCareers] = useState<CareerRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const tasks: Array<Promise<unknown>> = [
      authFetch('/api/admin/analytics').then((r) => r.json()),
    ];
    if (isSuperAdmin) {
      tasks.push(
        authFetch('/api/admin/bookings').then((r) => r.json()),
        authFetch('/api/admin/careers').then((r) => r.json())
      );
    }

    Promise.all(tasks)
      .then((results) => {
        if (!active) return;
        const analyticsData = results[0] as AdminAnalyticsPayload | undefined;
        if (analyticsData?.kpis) setAnalytics(analyticsData);

        if (isSuperAdmin) {
          const bookingsData = results[1] as { bookings?: BookingRecord[] } | undefined;
          const careersData = results[2] as { careers?: CareerRecord[] } | undefined;
          if (Array.isArray(bookingsData?.bookings)) {
            setRecentBookings(bookingsData.bookings.slice(0, 5));
          }
          if (Array.isArray(careersData?.careers)) {
            setRecentCareers(careersData.careers.slice(0, 5));
          }
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authFetch, isSuperAdmin]);

  const kpis = analytics?.kpis;

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">
            STUDIO ANALYTICS &amp; OVERVIEW
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414]">Dashboard</h1>
        </div>
        {analytics?.dbMode && (
          <p className="text-xs text-[#5F5F5A]">
            Storage Engine:{' '}
            <span className="font-medium text-[#141414] uppercase">{analytics.dbMode}</span>
          </p>
        )}
      </div>

      {/* 5 Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-[#E3E3DD] p-5 space-y-1.5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
            Albums &amp; Stories
          </p>
          <p className="font-serif-en text-3xl text-[#141414] tabular-nums">
            {loading ? '—' : kpis?.publishedAlbums ?? 0}
          </p>
          <p className="text-xs text-[#5F5F5A] tabular-nums">
            {formatCount(kpis?.publishedJournalPosts ?? 0, 'Journal post')}
          </p>
        </div>

        <div className="bg-white border border-[#E3E3DD] p-5 space-y-1.5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
            Pending Bookings
          </p>
          <p className="font-serif-en text-3xl text-[#141414] tabular-nums">
            {loading ? '—' : kpis?.pendingBookings ?? 0}
          </p>
          <p className="text-xs text-[#A97A1D]">Awaiting confirmation</p>
        </div>

        <div className="bg-[#101010] text-white border border-[#101010] p-5 space-y-1.5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#E9B949]">
            This Month Revenue
          </p>
          <p className="font-serif-en text-2xl text-white tabular-nums">
            {loading ? '—' : formatBdtAmount(kpis?.thisMonthRevenueBdt ?? 0)}
          </p>
          <p className="text-[11px] text-white/65">Bookings + Paid Store Orders</p>
        </div>

        <div className="bg-white border border-[#E3E3DD] p-5 space-y-1.5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
            Client Galleries
          </p>
          <p className="font-serif-en text-3xl text-[#141414] tabular-nums">
            {loading ? '—' : kpis?.totalClientGalleries ?? 0}
          </p>
          <p className="text-xs text-[#5F5F5A]">Private proofing portals</p>
        </div>

        <div className="bg-white border border-[#E3E3DD] p-5 space-y-1.5">
          <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
            Unread Alerts
          </p>
          <p className="font-serif-en text-3xl text-[#A97A1D] tabular-nums">
            {loading ? '—' : kpis?.unreadNotifications ?? 0}
          </p>
          <p className="text-xs text-[#5F5F5A]">Bell feed in header</p>
        </div>
      </div>

      {/* Recharts Visual Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E3E3DD] p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
            <div>
              <h2 className="font-serif-en text-xl text-[#141414]">
                Monthly Revenue &amp; Bookings Trend
              </h2>
              <p className="text-xs text-[#5F5F5A]">
                Confirmed booking advances &amp; paid store orders (BDT) across last 6 months
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics?.monthlySeries || []}
                margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E3E3DD" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#5F5F5A' }} />
                <YAxis tick={{ fontSize: 11, fill: '#5F5F5A' }} />
                <Tooltip
                  formatter={(value: unknown) => [formatBdtAmount(Number(value || 0)), 'Revenue']}
                  contentStyle={{
                    border: '1px solid #E3E3DD',
                    borderRadius: 0,
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="bookingRevenueBdt" name="Bookings (BDT)" fill="#101010" />
                <Bar dataKey="storeRevenueBdt" name="Store Orders (BDT)" fill="#E9B949" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E3E3DD] p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E3E3DD] pb-3">
            <div>
              <h2 className="font-serif-en text-xl text-[#141414]">Top Viewed Albums</h2>
              <p className="text-xs text-[#5F5F5A]">Live public view counts from portfolio</p>
            </div>
            <Link
              to="/admin/portfolio"
              className="text-xs font-medium text-[#A97A1D] hover:text-[#141414]"
            >
              Portfolio →
            </Link>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={analytics?.topAlbums || []}
                layout="vertical"
                margin={{ top: 5, right: 16, left: 10, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E3E3DD" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#5F5F5A' }} />
                <YAxis
                  dataKey="shortTitle"
                  type="category"
                  width={125}
                  tick={{ fontSize: 11, fill: '#141414' }}
                />
                <Tooltip
                  contentStyle={{
                    border: '1px solid #E3E3DD',
                    borderRadius: 0,
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="views" name="Album Views" fill="#A97A1D" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Bookings & Careers (Super Admin only) */}
      {isSuperAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E3E3DD] p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3E3DD]">
              <h2 className="font-serif-en text-xl text-[#141414]">Recent Bookings</h2>
              <Link
                to="/admin/bookings"
                className="text-xs font-medium text-[#A97A1D] hover:text-[#141414]"
              >
                Manage All →
              </Link>
            </div>
            {recentBookings.length === 0 ? (
              <p className="text-sm text-[#5F5F5A] py-6">
                No bookings submitted yet. Requests from /book will appear here immediately.
              </p>
            ) : (
              <div className="divide-y divide-[#E3E3DD]">
                {recentBookings.map((b) => (
                  <div key={b.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#141414] truncate">{b.clientName}</p>
                      <p className="text-xs text-[#5F5F5A] truncate">
                        {b.shootTypes.join(', ')} · {b.eventDate}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-[#A97A1D] uppercase shrink-0">
                      {b.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E3E3DD] p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3E3DD]">
              <h2 className="font-serif-en text-xl text-[#141414]">Recent Career Applications</h2>
              <Link
                to="/admin/careers"
                className="text-xs font-medium text-[#A97A1D] hover:text-[#141414]"
              >
                Review All →
              </Link>
            </div>
            {recentCareers.length === 0 ? (
              <p className="text-sm text-[#5F5F5A] py-6">
                No career applications yet. Submissions from /career will appear here immediately.
              </p>
            ) : (
              <div className="divide-y divide-[#E3E3DD]">
                {recentCareers.map((c) => (
                  <div key={c.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#141414] truncate">
                        {c.applicantName}
                      </p>
                      <p className="text-xs text-[#5F5F5A] truncate">
                        {c.roles.join(', ')} · {c.experienceYears}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-[#A97A1D] uppercase shrink-0">
                      {c.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* Admin Bookings & Calendar (/admin/bookings) */
export function AdminBookingsPage() {
  const { authFetch } = useAuth();
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const loadBookings = useCallback(() => {
    setLoading(true);
    authFetch('/api/admin/bookings')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.bookings)) setBookings(data.bookings);
      })
      .finally(() => setLoading(false));
  }, [authFetch]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const updateStatus = async (id: number, status: string) => {
    const res = await authFetch(`/api/admin/bookings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, status } : b)));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">CLIENT REQUESTS</p>
        <h1 className="font-serif-en text-3xl text-[#141414]">Bookings &amp; Calendar</h1>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-8 text-sm text-[#5F5F5A]">
          Loading booking requests...
        </div>
      ) : bookings.length === 0 ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-center space-y-2">
          <p className="font-serif-en text-xl text-[#141414]">No Bookings Yet</p>
          <p className="text-sm text-[#5F5F5A]">
            When couples submit the Book Us wizard, their event details will show up here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((booking) => (
            <article
              key={booking.id}
              className="bg-white border border-[#E3E3DD] p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#E3E3DD] pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A]">
                    <span className="tabular-nums font-medium text-[#141414]">#{booking.id}</span>
                    <span>·</span>
                    <span className="uppercase text-[#A97A1D] font-medium">
                      {booking.inquiryMode}
                    </span>
                    <span>·</span>
                    <span>Event Date: {booking.eventDate}</span>
                  </div>
                  <h2 className="font-serif-en text-2xl text-[#141414]">{booking.clientName}</h2>
                  <p className="text-sm text-[#5F5F5A] tabular-nums">
                    {booking.phone}
                    {booking.email ? ` · ${booking.email}` : ''}
                  </p>
                </div>

                <label className="flex items-center gap-2 text-xs shrink-0">
                  <span className="text-[#5F5F5A]">Status:</span>
                  <select
                    value={booking.status}
                    onChange={(e) => updateStatus(booking.id, e.target.value)}
                    className="px-3 py-1.5 border border-[#E3E3DD] text-xs font-medium text-[#141414] bg-[#F6F6F3] focus:outline-none focus:border-[#A97A1D]"
                  >
                    <option value="new">New</option>
                    <option value="contacted">Contacted</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="completed">Completed</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                <div>
                  <p className="text-xs text-[#5F5F5A]">Shoot Types</p>
                  <p className="text-[#141414] font-medium">{booking.shootTypes.join(', ')}</p>
                </div>
                <div>
                  <p className="text-xs text-[#5F5F5A]">Package &amp; Budget</p>
                  <p className="text-[#141414] font-bn">{booking.packageInterest}</p>
                  <p className="text-xs text-[#5F5F5A]">{booking.budgetRange}</p>
                </div>
                <div>
                  <p className="text-xs text-[#5F5F5A]">Venue</p>
                  <p className="text-[#141414]">{booking.venue}</p>
                </div>
              </div>

              {booking.notes && (
                <div className="bg-[#F6F6F3] p-4 text-sm text-[#5F5F5A]">
                  <span className="text-xs font-medium text-[#141414] block mb-1">Client Notes</span>
                  {booking.notes}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* Admin Careers (/admin/careers) */
export function AdminCareersPage() {
  const { authFetch } = useAuth();
  const [careers, setCareers] = useState<CareerRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authFetch('/api/admin/careers')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.careers)) setCareers(data.careers);
      })
      .finally(() => setLoading(false));
  }, [authFetch]);

  const updateStatus = async (id: number, status: string) => {
    const res = await authFetch(`/api/admin/careers/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      setCareers((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">TALENT PIPELINE</p>
        <h1 className="font-serif-en text-3xl text-[#141414]">Career Applications</h1>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-8 text-sm text-[#5F5F5A]">
          Loading applications...
        </div>
      ) : careers.length === 0 ? (
        <div className="bg-white border border-[#E3E3DD] p-10 text-center space-y-2">
          <p className="font-serif-en text-xl text-[#141414]">No Applications Yet</p>
          <p className="text-sm text-[#5F5F5A]">
            Applications submitted through /career will appear here for review.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {careers.map((item) => (
            <article key={item.id} className="bg-white border border-[#E3E3DD] p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#E3E3DD] pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A]">
                    <span className="tabular-nums font-medium text-[#141414]">#{item.id}</span>
                    <span>·</span>
                    <span className="text-[#A97A1D] font-medium">{item.roles.join(', ')}</span>
                    <span>·</span>
                    <span>{item.experienceYears}</span>
                  </div>
                  <h2 className="font-serif-en text-2xl text-[#141414]">{item.applicantName}</h2>
                  <p className="text-sm text-[#5F5F5A] tabular-nums">
                    {item.phone} · {item.email} · {item.city}
                  </p>
                </div>

                <label className="flex items-center gap-2 text-xs shrink-0">
                  <span className="text-[#5F5F5A]">Status:</span>
                  <select
                    value={item.status}
                    onChange={(e) => updateStatus(item.id, e.target.value)}
                    className="px-3 py-1.5 border border-[#E3E3DD] text-xs font-medium text-[#141414] bg-[#F6F6F3] focus:outline-none focus:border-[#A97A1D]"
                  >
                    <option value="pending">Pending</option>
                    <option value="shortlisted">Shortlisted</option>
                    <option value="interviewed">Interviewed</option>
                    <option value="hired">Hired</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-xs text-[#5F5F5A]">Portfolio Link</p>
                  {isSafeExternalUrl(item.portfolioUrl) ? (
                    <a
                      href={item.portfolioUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[#A97A1D] hover:text-[#141414] break-all"
                    >
                      {item.portfolioUrl}
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  ) : (
                    <p className="text-[#5F5F5A]">Not provided</p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-[#5F5F5A]">Gear &amp; Tools</p>
                  <p className="text-[#141414]">{item.gearSummary || 'Not specified'}</p>
                </div>
              </div>

              {item.coverNote && (
                <div className="bg-[#F6F6F3] p-4 text-sm text-[#5F5F5A]">
                  <span className="text-xs font-medium text-[#141414] block mb-1">
                    Applicant Note
                  </span>
                  {item.coverNote}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

/* Admin Packages Overview (/admin/packages) */
export function AdminPackagesPage() {
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/packages')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.packages)) setPackages(data.packages);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">CATALOG</p>
          <h1 className="font-serif-en text-3xl text-[#141414]">Packages</h1>
        </div>
        <p className="text-xs text-[#5F5F5A]">
          Full package editor &amp; custom pricing builder scheduled for Phase 3.
        </p>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-8 text-sm text-[#5F5F5A]">
          Loading packages...
        </div>
      ) : (
        <div className="bg-white border border-[#E3E3DD] overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#E3E3DD] bg-[#F6F6F3] text-xs text-[#5F5F5A]">
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium">Package Title</th>
                <th className="py-3 px-4 font-medium">Price</th>
                <th className="py-3 px-4 font-medium">Team</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E3DD]">
              {packages.map((pkg) => (
                <tr key={pkg.id}>
                  <td className="py-3.5 px-4 text-xs font-bn text-[#5F5F5A]">
                    {pkg.category} · {pkg.subCategory}
                  </td>
                  <td className="py-3.5 px-4 font-bn font-medium text-[#141414]">{pkg.title}</td>
                  <td className="py-3.5 px-4 font-bn font-semibold text-[#A97A1D] tabular-nums whitespace-nowrap">
                    {pkg.priceDisplay}
                  </td>
                  <td className="py-3.5 px-4 font-bn text-xs text-[#5F5F5A]">{pkg.teamSummary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* Admin Users & Settings (/admin/settings) */
export function AdminSettingsPage() {
  const { user, authFetch } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPassword.length < 8) {
      setFeedback({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'error', text: data?.error || 'Password update failed.' });
      } else {
        setFeedback({ type: 'ok', text: 'Password updated successfully.' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch {
      setFeedback({ type: 'error', text: 'Network error while updating password.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-2xl">
      <div>
        <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">ACCOUNT SECURITY</p>
        <h1 className="font-serif-en text-3xl text-[#141414]">Users &amp; Settings</h1>
      </div>

      <div className="bg-white border border-[#E3E3DD] p-6 flex items-center gap-4">
        <div className="w-12 h-12 bg-[#101010] text-[#E9B949] inline-flex items-center justify-center shrink-0">
          <Users className="w-5 h-5" />
        </div>
        <div>
          <p className="font-medium text-[#141414]">{user?.name}</p>
          <p className="text-xs text-[#5F5F5A]">
            {user?.email} · Role: {user?.role}
          </p>
        </div>
      </div>

      <form
        onSubmit={handlePasswordChange}
        className="bg-white border border-[#E3E3DD] p-6 sm:p-8 space-y-5"
      >
        <h2 className="font-serif-en text-2xl text-[#141414]">Change Admin Password</h2>

        {feedback && (
          <div
            role="status"
            className={`p-3.5 text-sm border ${
              feedback.type === 'ok'
                ? 'bg-[#F6F6F3] border-[#141414] text-[#141414]'
                : 'bg-[#F6F6F3] border-[#A97A1D] text-[#141414]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[#141414]">Current Password</span>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm bg-white focus:outline-none focus:border-[#A97A1D]"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[#141414]">
            New Password (min 8 characters)
          </span>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm bg-white focus:outline-none focus:border-[#A97A1D]"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-[#141414]">Confirm New Password</span>
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm bg-white focus:outline-none focus:border-[#A97A1D]"
          />
        </label>

        <button
          type="submit"
          disabled={saving}
          className="px-6 py-2.5 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white disabled:opacity-60 transition-colors cursor-pointer"
        >
          {saving ? 'Updating...' : 'Update Password'}
        </button>
      </form>
    </div>
  );
}

/* Phase 2–6 Prepared Placeholder Module Panel */
export function AdminRoadmapModule({
  title,
  phaseLabel,
  description,
  plannedItems,
}: {
  title: string;
  phaseLabel: string;
  description: string;
  plannedItems: string[];
}) {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">{phaseLabel}</p>
        <h1 className="font-serif-en text-3xl text-[#141414]">{title}</h1>
      </div>

      <div className="bg-white border border-[#E3E3DD] p-8 space-y-5">
        <p className="text-sm sm:text-base text-[#5F5F5A] leading-relaxed">{description}</p>
        <div className="border-t border-[#E3E3DD] pt-5 space-y-2">
          <p className="text-xs font-semibold tracking-[0.14em] text-[#141414]">
            PREPARED ARCHITECTURE HOOKS
          </p>
          <ul className="space-y-2 text-sm text-[#5F5F5A] list-disc pl-5">
            {plannedItems.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
