import { ArrowLeft, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { BrandBoxLogo } from '../components/PublicLayout';
import { useAuth } from '../context/AuthContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND } from '../data/brand';

export function AdminLoginPage() {
  const { isAuthenticated, authLoading, login } = useAuth();
  const { settings } = useSiteSettings();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const customLogoUrl = settings.logo_url?.trim() || '';
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => {
    setLogoFailed(false);
  }, [customLogoUrl]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#101010] text-white/80 flex items-center justify-center text-xs uppercase tracking-[0.2em]">
        Checking Studio Session...
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/admin" replace />;
  }

  const hasWorkingLogo = Boolean(customLogoUrl) && !logoFailed;
  const brandName = settings.brand_name?.trim() || BRAND.nameEn;
  const showBrandText = settings.admin_show_brand_text !== 'false';
  const brandHasBengali = /[\u0980-\u09FF]/.test(brandName);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    const result = await login(email.trim(), password);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error || 'Login failed.');
      return;
    }
    navigate('/admin', { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#101010] text-white flex flex-col justify-between p-6 antialiased">
      <div className="max-w-5xl w-full mx-auto pt-2">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-xs text-white/65 hover:text-[#E9B949] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {brandName} Website
        </Link>
      </div>

      <div className="w-full max-w-md mx-auto my-12 bg-white text-[#141414] border border-white/15 overflow-hidden shadow-2xl">
        {/* Clean Dark Brand Header Band (displays uploaded logo at natural ratio on dark surface) */}
        <div className="bg-[#0A0A0A] text-white px-8 py-7 border-b border-[#E9B949]/25 flex flex-col items-center text-center gap-2.5">
          {hasWorkingLogo ? (
            <img
              src={customLogoUrl}
              alt={brandName}
              onError={() => setLogoFailed(true)}
              className="max-h-12 w-auto max-w-[220px] object-contain"
            />
          ) : (
            <BrandBoxLogo variant="dark" size="sm" />
          )}

          {(!hasWorkingLogo || showBrandText) && (
            <p
              className={`${
                brandHasBengali ? 'font-bn' : 'font-serif-en'
              } text-xl font-semibold tracking-wide text-white antialiased`}
            >
              {brandName}
            </p>
          )}

          <p className="text-[11px] tracking-[0.22em] text-[#E9B949] font-semibold uppercase">
            STUDIO ADMIN PORTAL
          </p>
        </div>

        <div className="p-8 sm:p-10 space-y-6">
          <div className="text-center">
            <h1 className="font-serif-en text-2xl sm:text-3xl text-[#141414]">
              Sign In to Dashboard
            </h1>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 bg-[#F6F6F3] border border-[#A97A1D] text-sm text-[#141414]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#141414]">Admin Email</span>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter admin email"
                className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#141414]">Password</span>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className="w-full px-3.5 py-2.5 border border-[#E3E3DD] text-sm text-[#141414] bg-white focus:outline-none focus:border-[#A97A1D]"
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 bg-[#101010] text-[#E9B949] text-sm font-semibold hover:bg-[#A97A1D] hover:text-white disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              {submitting ? 'Signing In...' : 'Sign In'}
            </button>
          </form>

          <div className="pt-4 border-t border-[#E3E3DD] text-xs text-[#5F5F5A] space-y-1">
            <p className="font-medium text-[#141414]">First-Time Studio Access</p>
            <p>
              Use the seeded Super Admin account configured during installation, and update your
              password inside <span className="text-[#141414]">Users &amp; Settings</span> after
              signing in.
            </p>
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-white/40 pb-2">Copyright © 2026 {brandName}</p>
    </div>
  );
}
