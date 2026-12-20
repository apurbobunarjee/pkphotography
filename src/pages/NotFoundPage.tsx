import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useSiteSettings } from '../context/SiteSettingsContext';

export function NotFoundPage() {
  const { setPageSeoOverride } = useSiteSettings();

  useEffect(() => {
    setPageSeoOverride({
      title: 'Page Not Found (404) — PK Photography',
      description: 'The requested page could not be found on PK Photography.',
    });
    return () => setPageSeoOverride(null);
  }, [setPageSeoOverride]);

  return (
    <section className="page-pad" style={{ minHeight: '62vh', display: 'grid', placeItems: 'center' }}>
      <div className="container" style={{ maxWidth: 680, textAlign: 'center' }}>
        <p
          style={{
            fontSize: '0.72rem',
            letterSpacing: '0.26em',
            textTransform: 'uppercase',
            color: 'var(--accent)',
            fontWeight: 600,
            marginBottom: '0.75rem',
          }}
        >
          404 · Page Not Found
        </p>
        <h1 className="page-title" style={{ marginBottom: '1rem' }}>
          This Frame Could Not Be Found
        </h1>
        <p
          style={{
            fontSize: '0.96rem',
            color: 'var(--muted)',
            lineHeight: 1.75,
            maxWidth: 520,
            margin: '0 auto 2rem',
          }}
        >
          The page you are looking for may have been moved or no longer exists. Explore our home
          showcase, wedding packages, or reserve your celebration date below.
        </p>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.85rem',
          }}
        >
          <Link to="/" className="btn-solid">
            Back to Home
          </Link>
          <Link to="/packages" className="btn-outline">
            View Packages
          </Link>
          <Link to="/book" className="btn-outline">
            Book Us
          </Link>
        </div>
      </div>
    </section>
  );
}
