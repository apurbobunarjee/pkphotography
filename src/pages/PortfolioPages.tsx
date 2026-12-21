import { Camera, Film, Image as ImageIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlbumLightboxModal } from '../components/AlbumLightboxModal';
import { FilmCard, FilmPlayerModal } from '../components/FilmShowcase';
import { ResilientImage } from '../components/ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import type { CmsAlbum, CmsCategory } from '../types/cms';
import { formatCount } from '../utils/formatCount';

function LivePortfolioBrowser({
  initialType = 'photo',
}: {
  initialType?: 'photo' | 'film';
}) {
  const [mediaType, setMediaType] = useState<'photo' | 'film'>(initialType);
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>('all');
  const [categories, setCategories] = useState<CmsCategory[]>([]);
  const [albums, setAlbums] = useState<CmsAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const [openLightbox, setOpenLightbox] = useState<{
    slug: string;
    mediaId?: number | null;
  } | null>(null);
  const [activeFilmAlbum, setActiveFilmAlbum] = useState<CmsAlbum | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/categories')
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.categories)) {
          setCategories(data.categories.filter((c: CmsCategory) => c.isActive));
        }
      })
      .catch(() => {
        if (active) setCategories([]);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    params.set('type', mediaType);
    if (selectedCategorySlug !== 'all') {
      params.set('category', selectedCategorySlug);
    }

    fetch(`/api/albums?${params.toString()}`, { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.albums)) {
          setAlbums(data.albums);
        }
      })
      .catch(() => {
        if (active) setAlbums([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mediaType, selectedCategorySlug]);

  const visibleCategories = useMemo(() => {
    const matching = categories.filter((c) => c.type === mediaType);
    const byId = new Map(matching.map((c) => [c.id, c]));
    return matching.map((c) => ({
      ...c,
      isSub: Boolean(c.parentId && byId.has(c.parentId)),
    }));
  }, [categories, mediaType]);

  return (
    <div className="space-y-8">
      {/* Media Type Switcher (Photographs / Films) + Live Category & Sub-Category Filters */}
      <div className="flex flex-col gap-5 pb-6 border-b border-[#E3E3DD]">
        <div
          className="inline-flex items-center p-1 bg-[#F6F6F3] border border-[#E3E3DD] self-start"
          role="tablist"
          aria-label="Portfolio media type"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mediaType === 'photo'}
            onClick={() => {
              setMediaType('photo');
              setSelectedCategorySlug('all');
            }}
            className={`inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              mediaType === 'photo'
                ? 'bg-[#101010] text-[#E9B949]'
                : 'text-[#5F5F5A] hover:text-[#141414]'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            Photographs
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mediaType === 'film'}
            onClick={() => {
              setMediaType('film');
              setSelectedCategorySlug('all');
            }}
            className={`inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
              mediaType === 'film'
                ? 'bg-[#101010] text-[#E9B949]'
                : 'text-[#5F5F5A] hover:text-[#141414]'
            }`}
          >
            <Film className="w-4 h-4" />
            Films
          </button>
        </div>

        {/* Live Categories & Sub-Categories from DB */}
        <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Categories">
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategorySlug === 'all'}
            onClick={() => setSelectedCategorySlug('all')}
            className={`px-4 py-2 min-h-[44px] text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap cursor-pointer ${
              selectedCategorySlug === 'all'
                ? 'border-[#A97A1D] text-[#A97A1D] bg-[#F6F6F3]'
                : 'border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414]'
            }`}
          >
            All {mediaType === 'film' ? 'Films' : 'Photographs'}
          </button>

          {visibleCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={selectedCategorySlug === cat.slug}
              onClick={() => setSelectedCategorySlug(cat.slug)}
              className={`px-4 py-2 min-h-[44px] text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategorySlug === cat.slug
                  ? 'border-[#A97A1D] text-[#A97A1D] bg-[#F6F6F3]'
                  : 'border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414]'
              }`}
            >
              {cat.isSub ? `↳ ${cat.name}` : cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Live Album / Film Grid */}
      {loading ? (
        <div
          className="min-h-[420px] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7"
          aria-busy="true"
        >
          {[1, 2, 3].map((i) => (
            <div key={i} className="border border-[#E3E3DD] bg-white overflow-hidden">
              <div
                className={`${
                  mediaType === 'film' ? 'aspect-video' : 'aspect-[4/3]'
                } bg-[#F6F6F3] animate-pulse`}
              />
              <div className="p-5 space-y-2.5">
                <div className="h-3 w-1/3 bg-[#F6F6F3] animate-pulse" />
                <div className="h-5 w-3/4 bg-[#F6F6F3] animate-pulse" />
                <div className="h-3.5 w-1/2 bg-[#F6F6F3] animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : albums.length === 0 ? (
        <div className="py-16 px-6 text-center bg-[#F6F6F3] border border-[#E3E3DD] space-y-3">
          {mediaType === 'film' ? (
            <>
              <div className="w-12 h-12 mx-auto bg-white border border-[#E3E3DD] flex items-center justify-center text-[#A97A1D]">
                <Film className="w-6 h-6" strokeWidth={1.6} aria-hidden="true" />
              </div>
              <h3 className="font-serif-en text-xl font-bold text-[#141414] m-0">
                Wedding Films Coming Soon
              </h3>
              <p className="text-sm text-[#5F5F5A] max-w-md mx-auto m-0 leading-relaxed">
                Our curated 4K wedding highlight films for this category are being prepared. Check back soon or reach out to preview recent studio reels.
              </p>
              <div className="pt-2">
                <Link to="/book" className="btn-outline !min-h-[44px] !text-sm">
                  Inquire for Cinema Reels
                </Link>
              </div>
            </>
          ) : (
            <p className="text-sm text-[#5F5F5A] m-0">
              No published galleries in this category yet.
            </p>
          )}
        </div>
      ) : mediaType === 'film' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 items-stretch">
          {albums.map((album) => (
            <FilmCard key={album.id} album={album} onPlay={setActiveFilmAlbum} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7 items-stretch">
          {albums.map((album) => {
            const firstExif = album.previewMedia?.[0]?.exif;
            return (
              <article
                key={album.id}
                className="group bg-white border border-[#E3E3DD] overflow-hidden flex flex-col h-full"
              >
                <button
                  type="button"
                  onClick={() => setOpenLightbox({ slug: album.slug })}
                  className="text-left flex flex-col flex-1 cursor-pointer"
                >
                  <div className="relative aspect-[4/3] bg-[#141414] overflow-hidden">
                    <ResilientImage
                      src={album.coverMediumUrl || album.coverThumbUrl}
                      alt={album.title}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  </div>

                  <div className="p-5 space-y-2 flex-1 flex flex-col justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A]">
                        <span className="text-[#A97A1D] font-medium">{album.categoryName}</span>
                        {album.location && (
                          <>
                            <span>·</span>
                            <span>{album.location}</span>
                          </>
                        )}
                      </div>
                      <h3 className="font-serif-en text-xl text-[#141414] group-hover:text-[#A97A1D] transition-colors">
                        {album.title}
                      </h3>
                      {album.titleBn && (
                        <p className="font-bn text-xs text-[#5F5F5A]">{album.titleBn}</p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-[#E3E3DD]/70 flex items-center justify-between gap-2 text-xs text-[#5F5F5A]">
                      <span className="tabular-nums">{formatCount(album.mediaCount, 'photo')}</span>
                      {firstExif?.camera && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <Camera className="w-3 h-3 text-[#A97A1D] shrink-0" />
                          <span className="truncate">{firstExif.camera}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      )}

      <AlbumLightboxModal
        albumSlug={openLightbox?.slug ?? null}
        initialMediaId={openLightbox?.mediaId ?? null}
        onClose={() => setOpenLightbox(null)}
      />

      <FilmPlayerModal album={activeFilmAlbum} onClose={() => setActiveFilmAlbum(null)} />
    </div>
  );
}

/* /stories page */
export function StoriesPage() {
  const [albums, setAlbums] = useState<CmsAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const { setPageSeoOverride, getBlock } = useSiteSettings();

  useEffect(() => {
    let active = true;
    fetch('/api/albums?type=photo', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (active && Array.isArray(data.albums)) {
          setAlbums(data.albums);
        }
      })
      .catch(() => {
        if (active) setAlbums([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (albums.length === 0) return;
    const origin = window.location.origin;
    const galleryImages = albums
      .slice(0, 12)
      .map((a) => a.coverMediumUrl || a.coverThumbUrl)
      .filter(Boolean)
      .map((u) => (u.startsWith('http') ? u : `${origin}${u.startsWith('/') ? u : `/${u}`}`));

    setPageSeoOverride({
      ogImageUrl: galleryImages[0],
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'ImageGallery',
        name: 'PK Photography Wedding Stories & Archive',
        description:
          'Wedding photography and cinematography gallery across Sreemangal, Sylhet, and Bangladesh.',
        url: `${origin}/stories`,
        image: galleryImages,
        creator: {
          '@type': 'Organization',
          name: 'PK Photography',
        },
      },
    });
    return () => setPageSeoOverride(null);
  }, [albums, setPageSeoOverride]);

  const portfolioEyebrow = getBlock('portfolio.page.eyebrow', 'REAL WEDDINGS · BANGLADESH');
  const portfolioTitle = getBlock('portfolio.page.title', 'Wedding Stories & Archive');
  const portfolioIntro = getBlock(
    'portfolio.page.intro',
    'Full couple monographs and visual narratives documented across Sreemangal, Moulvibazar, Sylhet, and beyond.'
  );
  const portfolioCta = getBlock('portfolio.page.cta_label', 'Book Your Story');
  const curatedHeading = getBlock('portfolio.section.heading', 'CURATED GALLERIES');

  return (
    <div className="bg-white">
      <section className="py-16 sm:py-20 px-6 bg-[#F6F6F3] border-b border-[#E3E3DD]">
        <div className="max-w-[1160px] mx-auto flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs tracking-[0.22em] text-[#A97A1D] font-semibold">
              {portfolioEyebrow}
            </p>
            <h1 className="font-serif-en text-3xl sm:text-5xl text-[#141414]">
              {portfolioTitle}
            </h1>
            <p className="text-sm sm:text-base text-[#5F5F5A] max-w-2xl">
              {portfolioIntro}
            </p>
          </div>
          <Link
            to="/book"
            className="btn-solid self-start md:self-auto"
          >
            {portfolioCta}
          </Link>
        </div>
      </section>

      <section className="py-16 sm:py-20 px-6">
        <div className="max-w-[1160px] mx-auto space-y-20">
          {loading ? (
            <div
              className="min-h-[680px] grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-12"
              aria-busy="true"
            >
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="space-y-3">
                  <div className="aspect-[3/2] bg-[#F6F6F3] animate-pulse" />
                  <div className="h-6 w-3/4 mx-auto bg-[#F6F6F3] animate-pulse" />
                  <div className="h-4 w-1/2 mx-auto bg-[#F6F6F3] animate-pulse" />
                </div>
              ))}
            </div>
          ) : albums.length === 0 ? (
            <div className="py-16 text-center bg-[#F6F6F3] border border-[#E3E3DD] text-sm text-[#5F5F5A]">
              No stories published yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-12">
              {albums.map((album) => {
                const primaryTitle = album.titleBn?.trim() || album.title;
                const secondaryTitle =
                  album.titleBn?.trim() && album.titleBn.trim() !== album.title.trim()
                    ? album.title
                    : '';
                const isBnPrimary = /[\u0980-\u09FF]/.test(primaryTitle);

                return (
                  <figure key={album.id} className="m-0 group">
                    <Link
                      to={`/story/${album.slug}`}
                      className="block overflow-hidden bg-[#F6F6F3] aspect-[3/2] border border-[#E3E3DD]/80"
                    >
                      {album.coverLargeUrl || album.coverMediumUrl || album.coverThumbUrl ? (
                        <ResilientImage
                          src={album.coverLargeUrl || album.coverMediumUrl || album.coverThumbUrl}
                          alt={`${primaryTitle} — photographed by PK Photography`}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                        />
                      ) : (
                        <span className="w-full h-full flex flex-col items-center justify-center bg-[#0b0b0b] text-[#e8c877] text-center p-5">
                          <span className="font-serif-en text-xl font-bold text-white">
                            {album.title}
                          </span>
                          <span className="text-xs tracking-[0.2em] uppercase mt-2">
                            Coming Soon
                          </span>
                        </span>
                      )}
                    </Link>

                    <figcaption className="pt-4 text-center space-y-1.5">
                      <Link
                        to={`/story/${album.slug}`}
                        className={`${
                          isBnPrimary ? 'font-bn font-semibold' : 'font-serif-en font-bold'
                        } text-[1.22rem] sm:text-[1.32rem] text-[#1d5fa7] group-hover:text-[#13447c] no-underline inline-flex items-center justify-center leading-snug transition-colors min-h-[44px] px-1`}
                      >
                        {primaryTitle}
                      </Link>
                      {secondaryTitle && (
                        <p className="font-serif-en text-sm font-medium text-[#141414]/85 m-0">
                          {secondaryTitle}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-[#5F5F5A]">
                        <span>{album.categoryName}</span>
                        {album.location && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{album.location}</span>
                          </>
                        )}
                        {album.subAlbums && album.subAlbums.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {formatCount(album.subAlbums.length, 'chapter')}
                            </span>
                          </>
                        )}
                        {album.eventDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{album.eventDate}</span>
                          </>
                        )}
                      </div>
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          )}

          {/* Filterable Films & Photographs Showcase */}
          <div className="pt-12 border-t border-[#E3E3DD] space-y-6">
            <div className="space-y-1">
              <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">
                {curatedHeading}
              </p>
              <h2 className="font-serif-en text-3xl text-[#141414]">
                Browse by Category &amp; Films
              </h2>
            </div>
            <LivePortfolioBrowser initialType="photo" />
          </div>
        </div>
      </section>
    </div>
  );
}
