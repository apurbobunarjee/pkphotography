import { Camera, Film, Image as ImageIcon, Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlbumLightboxModal } from '../components/AlbumLightboxModal';
import { ResilientImage } from '../components/ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import type { CmsAlbum, CmsCategory } from '../types/cms';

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

    fetch(`/api/albums?${params.toString()}`)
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
            className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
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
            className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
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
            className={`px-4 py-2 text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap cursor-pointer ${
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
              className={`px-4 py-2 text-xs sm:text-sm font-medium border transition-colors whitespace-nowrap cursor-pointer ${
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

      {/* Live Album / Media Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {[1, 2, 3].map((i) => (
            <div key={i} className="aspect-[4/3] bg-[#F6F6F3] animate-pulse" />
          ))}
        </div>
      ) : albums.length === 0 ? (
        <div className="py-16 text-center bg-[#F6F6F3] border border-[#E3E3DD] text-sm text-[#5F5F5A]">
          No published {mediaType === 'film' ? 'films' : 'galleries'} in this category yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {albums.map((album) => {
            const firstExif = album.previewMedia?.[0]?.exif;
            return (
              <article
                key={album.id}
                className="group bg-white border border-[#E3E3DD] overflow-hidden flex flex-col"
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
                    {album.categoryType === 'film' && (
                      <div className="absolute inset-0 bg-black/25 group-hover:bg-black/40 transition-colors flex items-center justify-center">
                        <span className="w-12 h-12 rounded-full bg-black/75 border border-[#E9B949] text-[#E9B949] inline-flex items-center justify-center">
                          <Play className="w-5 h-5 fill-[#E9B949] ml-0.5" />
                        </span>
                      </div>
                    )}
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
                      <span className="tabular-nums">
                        {album.mediaCount} {album.categoryType === 'film' ? 'films' : 'photos'}
                      </span>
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
    </div>
  );
}

/* /services page */
export function ServicesPage() {
  return (
    <div className="bg-white">
      <section className="py-16 sm:py-20 px-6 bg-[#F6F6F3] border-b border-[#E3E3DD]">
        <div className="max-w-[1160px] mx-auto space-y-4">
          <p className="text-xs tracking-[0.22em] text-[#A97A1D] font-semibold">
            SAMPLE WORKS &amp; SERVICES
          </p>
          <h1 className="font-serif-en text-3xl sm:text-5xl text-[#141414]">
            Wedding Photography &amp; Cinematography
          </h1>
          <p className="text-sm sm:text-base text-[#5F5F5A] max-w-2xl">
            Browse our live portfolio of Films and Photographs across indoor receptions, Gaye Holud,
            and Sreemangal pre &amp; post wedding outdoor stories. Click any gallery to inspect
            high-resolution WebP frames and camera EXIF in full-screen Lightbox.
          </p>
        </div>
      </section>

      <section className="py-16 sm:py-20 px-6">
        <div className="max-w-[1160px] mx-auto">
          <LivePortfolioBrowser initialType="photo" />
        </div>
      </section>
    </div>
  );
}

/* /stories page */
export function StoriesPage() {
  const [albums, setAlbums] = useState<CmsAlbum[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const { setPageSeoOverride } = useSiteSettings();

  useEffect(() => {
    let active = true;
    fetch('/api/albums?type=photo')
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
    const activeAlbum = selectedSlug ? albums.find((a) => a.slug === selectedSlug) : null;
    const galleryImages = (activeAlbum ? [activeAlbum] : albums.slice(0, 12))
      .map((a) => a.coverMediumUrl || a.coverThumbUrl)
      .filter(Boolean)
      .map((u) => (u.startsWith('http') ? u : `${origin}${u.startsWith('/') ? u : `/${u}`}`));

    setPageSeoOverride({
      title: activeAlbum ? `${activeAlbum.title} | Stories — PK Photography` : undefined,
      description: activeAlbum?.description || undefined,
      ogImageUrl: galleryImages[0],
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'ImageGallery',
        name: activeAlbum ? activeAlbum.title : 'PK Photography Wedding Stories & Archive',
        description:
          activeAlbum?.description ||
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
  }, [albums, selectedSlug, setPageSeoOverride]);

  return (
    <div className="bg-white">
      <section className="py-16 sm:py-20 px-6 bg-[#F6F6F3] border-b border-[#E3E3DD]">
        <div className="max-w-[1160px] mx-auto flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-3">
            <p className="text-xs tracking-[0.22em] text-[#A97A1D] font-semibold">
              REAL WEDDINGS · BANGLADESH
            </p>
            <h1 className="font-serif-en text-3xl sm:text-5xl text-[#141414]">
              Wedding Stories &amp; Archive
            </h1>
            <p className="text-sm sm:text-base text-[#5F5F5A] max-w-2xl">
              Full couple monographs and visual narratives documented across Sreemangal, Moulvibazar,
              Sylhet, and beyond.
            </p>
          </div>
          <Link
            to="/book"
            className="px-6 py-3 bg-[#141414] text-white text-sm font-medium hover:bg-[#A97A1D] transition-colors whitespace-nowrap self-start md:self-auto"
          >
            Book Your Story
          </Link>
        </div>
      </section>

      <section className="py-16 sm:py-20 px-6">
        <div className="max-w-[1160px] mx-auto space-y-20">
          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="aspect-[4/3] bg-[#F6F6F3] animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-10">
              {albums.map((album) => (
                <article
                  key={album.id}
                  className="group bg-white border border-[#E3E3DD] overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSlug(album.slug)}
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
                    <div className="p-6 space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5F5A]">
                        <span className="text-[#A97A1D] font-medium">{album.categoryName}</span>
                        {album.location && (
                          <>
                            <span>·</span>
                            <span>{album.location}</span>
                          </>
                        )}
                        {album.eventDate && (
                          <>
                            <span>·</span>
                            <span>{album.eventDate}</span>
                          </>
                        )}
                      </div>
                      <h2 className="font-serif-en text-2xl text-[#141414] group-hover:text-[#A97A1D] transition-colors">
                        {album.title}
                      </h2>
                      {album.titleBn && (
                        <p className="font-bn text-sm text-[#5F5F5A]">{album.titleBn}</p>
                      )}
                      <p className="text-sm text-[#5F5F5A] leading-relaxed line-clamp-2">
                        {album.description}
                      </p>
                    </div>
                  </button>
                </article>
              ))}
            </div>
          )}

          {/* Filterable Films & Photographs Showcase */}
          <div className="pt-12 border-t border-[#E3E3DD] space-y-6">
            <div className="space-y-1">
              <p className="text-xs tracking-[0.2em] text-[#A97A1D] font-semibold">
                CURATED GALLERIES
              </p>
              <h2 className="font-serif-en text-3xl text-[#141414]">
                Browse by Category &amp; Films
              </h2>
            </div>
            <LivePortfolioBrowser initialType="film" />
          </div>
        </div>
      </section>

      <AlbumLightboxModal albumSlug={selectedSlug} onClose={() => setSelectedSlug(null)} />
    </div>
  );
}
