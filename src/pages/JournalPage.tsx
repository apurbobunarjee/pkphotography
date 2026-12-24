import { ArrowLeft, Calendar, Eye, Search, Tag, User } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ResilientImage } from '../components/ResilientImage';
import { useSiteSettings } from '../context/SiteSettingsContext';
import type { BlogPostRecord } from '../types/cms';
import { formatCount } from '../utils/formatCount';

function extractNormalizedCategories(post: BlogPostRecord): string[] {
  const rawList: string[] = [];
  const maybeCat = (post as BlogPostRecord & { category?: string | null }).category;
  if (typeof maybeCat === 'string' && maybeCat.trim()) {
    rawList.push(maybeCat.trim());
  }
  if (Array.isArray(post.tags)) {
    for (const t of post.tags) {
      if (typeof t === 'string' && t.trim()) {
        rawList.push(t.trim());
      }
    }
  }
  return rawList;
}

function formatPublishedDate(raw: string | null): string {
  if (!raw) return '';
  const d = new Date(raw.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return raw.slice(0, 10);
  return d.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

const HTML_BLOCK_TAG_RE =
  /<\s*\/?\s*(?:p|h[1-6]|div|ul|ol|li|blockquote|pre|table)(?:\s[^>]*)?>/i;
const BENGALI_CHAR_RE = /[\u0980-\u09FF]/;
const NUMBERED_HEADING_RE = /^(?:[0-9০-৯]+)[.)]\s+\S+/;
const BULLET_LINE_RE = /^[-*]\s+(.+)$/;
const SENTENCE_END_RE = /[.!?।]$/;

type PlainTextBlock =
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'p'; lines: string[] };

function hasHtmlBlockTags(content: string): boolean {
  return HTML_BLOCK_TAG_RE.test(content);
}

function isNumberedHeading(line: string): boolean {
  return (
    NUMBERED_HEADING_RE.test(line) &&
    line.length <= 100 &&
    !SENTENCE_END_RE.test(line)
  );
}

function isStandaloneShortHeading(line: string): boolean {
  return (
    line.length > 0 &&
    line.length <= 80 &&
    !SENTENCE_END_RE.test(line) &&
    !BULLET_LINE_RE.test(line)
  );
}

function parsePlainTextArticle(raw: string): PlainTextBlock[] {
  const normalized = raw.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  const rawBlocks = normalized.split(/\n[ \t]*\n+/);
  const parsed: PlainTextBlock[] = [];

  const pushBlock = (block: PlainTextBlock) => {
    const prev = parsed[parsed.length - 1];
    if (block.type === 'ul' && prev && prev.type === 'ul') {
      prev.items.push(...block.items);
      return;
    }
    parsed.push(block);
  };

  for (const rawBlock of rawBlocks) {
    const lines = rawBlock
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length === 0) continue;

    if (lines.length === 1) {
      const onlyLine = lines[0];
      const bulletMatch = onlyLine.match(BULLET_LINE_RE);
      if (bulletMatch) {
        pushBlock({ type: 'ul', items: [bulletMatch[1].trim()] });
      } else if (isNumberedHeading(onlyLine)) {
        pushBlock({ type: 'h3', text: onlyLine });
      } else if (isStandaloneShortHeading(onlyLine)) {
        pushBlock({ type: 'h2', text: onlyLine });
      } else {
        pushBlock({ type: 'p', lines: [onlyLine] });
      }
      continue;
    }

    // Multi-line block: separate leading numbered heading and/or bullet runs while keeping prose lines with <br />
    let startIdx = 0;
    if (isNumberedHeading(lines[0])) {
      pushBlock({ type: 'h3', text: lines[0] });
      startIdx = 1;
    }

    let proseBuffer: string[] = [];
    let bulletBuffer: string[] = [];

    const flushProse = () => {
      if (proseBuffer.length === 0) return;
      if (proseBuffer.length === 1 && isNumberedHeading(proseBuffer[0])) {
        pushBlock({ type: 'h3', text: proseBuffer[0] });
      } else {
        pushBlock({ type: 'p', lines: proseBuffer });
      }
      proseBuffer = [];
    };

    const flushBullets = () => {
      if (bulletBuffer.length === 0) return;
      pushBlock({ type: 'ul', items: bulletBuffer });
      bulletBuffer = [];
    };

    for (let i = startIdx; i < lines.length; i++) {
      const line = lines[i];
      const bulletMatch = line.match(BULLET_LINE_RE);
      if (bulletMatch) {
        // Flush any prose before bullets (a short standalone lead-in before bullets renders as a paragraph unless numbered)
        if (proseBuffer.length > 0) {
          if (proseBuffer.length === 1 && isNumberedHeading(proseBuffer[0])) {
            pushBlock({ type: 'h3', text: proseBuffer[0] });
          } else {
            pushBlock({ type: 'p', lines: proseBuffer });
          }
          proseBuffer = [];
        }
        bulletBuffer.push(bulletMatch[1].trim());
      } else {
        flushBullets();
        proseBuffer.push(line);
      }
    }

    flushBullets();
    flushProse();
  }

  return parsed;
}

function PlainTextArticleBody({ content }: { content: string }) {
  const blocks = useMemo(() => parsePlainTextArticle(content), [content]);

  if (blocks.length === 0) return null;

  return (
    <div className="font-bn text-base sm:text-[17px] leading-[1.9] text-[#222220] space-y-5 break-words">
      {blocks.map((block, index) => {
        if (block.type === 'h2') {
          const isBn = BENGALI_CHAR_RE.test(block.text);
          return (
            <h2
              key={`h2-${index}`}
              className={`${
                isBn ? 'font-bn font-bold' : 'font-serif-en'
              } text-2xl text-[#141414] ${
                index === 0 ? 'pt-0' : 'pt-6'
              } pb-1 border-b border-[#E3E3DD] leading-snug`}
            >
              {block.text}
            </h2>
          );
        }

        if (block.type === 'h3') {
          const isBn = BENGALI_CHAR_RE.test(block.text);
          return (
            <h3
              key={`h3-${index}`}
              className={`${
                isBn ? 'font-bn font-semibold' : 'font-serif-en'
              } text-xl text-[#141414] ${index === 0 ? 'pt-0' : 'pt-4'} leading-snug`}
            >
              {block.text}
            </h3>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={`ul-${index}`} className="list-disc pl-6 space-y-2">
              {block.items.map((item, itemIdx) => (
                <li key={`li-${index}-${itemIdx}`}>{item}</li>
              ))}
            </ul>
          );
        }

        return (
          <p key={`p-${index}`} className="m-0">
            {block.lines.map((line, lineIdx) => (
              <Fragment key={`l-${index}-${lineIdx}`}>
                {lineIdx > 0 && <br />}
                {line}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

/* =========================================================
   PUBLIC JOURNAL LISTING (/journal)
   ========================================================= */
export function JournalPage() {
  const [posts, setPosts] = useState<BlogPostRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTag, setActiveTag] = useState<string>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch('/api/journal')
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setPosts(Array.isArray(data?.posts) ? data.posts : []);
      })
      .catch(() => {
        if (!cancelled) setPosts([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const allCategories = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of posts) {
      for (const raw of extractNormalizedCategories(p)) {
        const key = raw.toLowerCase();
        if (!seen.has(key)) seen.set(key, raw);
      }
    }
    return Array.from(seen.entries()).map(([key, label]) => ({ key, label }));
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return posts.filter((p) => {
      if (activeTag !== 'all') {
        const postCats = extractNormalizedCategories(p).map((c) => c.toLowerCase());
        if (!postCats.includes(activeTag)) return false;
      }
      if (!q) return true;
      const title = (p.title || '').toLowerCase();
      const titleBn = (p.titleBn || '').toLowerCase();
      const excerpt = (p.excerpt || '').toLowerCase();
      return title.includes(q) || titleBn.includes(q) || excerpt.includes(q);
    });
  }, [posts, activeTag, query]);

  return (
    <div className="bg-white text-[#141414]">
      {/* Dark Editorial Header */}
      <section className="bg-[#101010] text-white border-b border-white/10">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-8 py-16 sm:py-20 space-y-4">
          <p className="text-xs uppercase tracking-[0.26em] text-[#E9B949]">
            PK Photography · Editorial Journal
          </p>
          <h1 className="font-serif-en text-4xl sm:text-5xl text-white">
            Wedding Stories, Sreemangal Guides &amp; Craft Notes
          </h1>
          <p className="font-bn text-base text-white/75 max-w-2xl leading-relaxed">
            শ্রীমঙ্গলের প্রি-ওয়েডিং লোকেশন, বিবাহের ফটোগ্রাফি ও সিনেমাটোগ্রাফি পরিকল্পনা এবং
            আমাদের স্টুডিওর অভিজ্ঞতা নিয়ে বাংলা ও ইংরেজি আর্টিকেল।
          </p>
        </div>
      </section>

      {/* Filter & Search Bar */}
      <section className="border-b border-[#E3E3DD] bg-[#F6F6F3]">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-8 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div
            className="flex flex-wrap items-center gap-2"
            role="tablist"
            aria-label="Filter journal by category"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTag === 'all'}
              onClick={() => setActiveTag('all')}
              className={`px-3.5 py-2 min-h-[40px] text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                activeTag === 'all'
                  ? 'bg-[#141414] text-white border-[#141414]'
                  : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#141414] hover:text-[#141414]'
              }`}
            >
              All
            </button>
            {allCategories.map((cat) => {
              const isSelected = activeTag === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTag(cat.key)}
                  className={`px-3.5 py-2 min-h-[40px] text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'bg-[#141414] text-white border-[#141414]'
                      : 'bg-white text-[#5F5F5A] border-[#E3E3DD] hover:border-[#141414] hover:text-[#141414]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#5F5F5A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search journal..."
              className="w-full bg-white border border-[#E3E3DD] pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[#A97A1D]"
            />
          </div>
        </div>
      </section>

      {/* Articles Grid */}
      <section className="max-w-[1160px] mx-auto px-4 sm:px-8 py-14 sm:py-18">
        {loading ? (
          <div className="min-h-[520px] grid grid-cols-1 md:grid-cols-2 gap-10" aria-busy="true">
            {[1, 2].map((n) => (
              <div
                key={n}
                className="border border-[#E3E3DD] bg-white min-h-[480px] flex flex-col justify-between animate-pulse"
              >
                <div>
                  <div className="aspect-[16/10] bg-[#F6F6F3]" />
                  <div className="p-6 sm:p-8 space-y-3.5">
                    <div className="h-3.5 bg-[#F6F6F3] w-1/2" />
                    <div className="h-6 bg-[#F6F6F3] w-5/6" />
                    <div className="h-4 bg-[#F6F6F3] w-full" />
                    <div className="h-4 bg-[#F6F6F3] w-2/3" />
                  </div>
                </div>
                <div className="px-6 sm:px-8 pb-6 pt-4 border-t border-[#E3E3DD]/70 flex items-center justify-between">
                  <div className="h-3.5 bg-[#F6F6F3] w-1/3" />
                  <div className="h-3.5 bg-[#F6F6F3] w-24" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredPosts.length === 0 ? (
          <div className="text-center py-20 px-6 border border-[#E3E3DD] bg-[#F6F6F3] space-y-3">
            <p className="font-serif-en text-2xl text-[#141414] m-0">
              No matching journal articles
            </p>
            <p className="text-sm text-[#5F5F5A] m-0">
              Try selecting another category or view all published articles.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveTag('all');
                setQuery('');
              }}
              className="mt-2 px-5 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] cursor-pointer"
            >
              Show All Articles
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
            {filteredPosts.map((post) => (
              <article
                key={post.id}
                className="border border-[#E3E3DD] bg-white flex flex-col justify-between group"
              >
                <div>
                  <Link
                    to={`/journal/${encodeURIComponent(post.slug)}`}
                    className="block aspect-[16/10] bg-[#101010] overflow-hidden"
                  >
                    <ResilientImage
                      src={post.coverImageUrl}
                      alt={post.title}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                    />
                  </Link>

                  <div className="p-6 sm:p-8 space-y-3.5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5F5F5A]">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#A97A1D]" />
                        {formatPublishedDate(post.publishedAt || post.createdAt)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-[#A97A1D]" />
                        {post.authorName}
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Eye className="w-3.5 h-3.5 text-[#A97A1D]" />
                        {post.viewCount}
                      </span>
                    </div>

                    <Link
                      to={`/journal/${encodeURIComponent(post.slug)}`}
                      className="block space-y-1.5"
                    >
                      <h2 className="font-serif-en text-2xl text-[#141414] group-hover:text-[#A97A1D] transition-colors leading-snug">
                        {post.title}
                      </h2>
                      {post.titleBn && (
                        <p className="font-bn text-sm text-[#5F5F5A]">{post.titleBn}</p>
                      )}
                    </Link>

                    <p className="text-sm text-[#5F5F5A] leading-relaxed line-clamp-3">
                      {post.excerpt}
                    </p>
                  </div>
                </div>

                <div className="px-6 sm:px-8 pb-6 sm:pb-7 pt-3 border-t border-[#E3E3DD]/70 flex items-center justify-between gap-4">
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#5F5F5A]">
                    {(Array.isArray(post.tags) ? post.tags : []).slice(0, 3).map((t) => (
                      <span key={t} className="inline-flex items-center gap-1">
                        <Tag className="w-3 h-3 text-[#A97A1D]" />
                        {t}
                      </span>
                    ))}
                  </div>
                  <Link
                    to={`/journal/${encodeURIComponent(post.slug)}`}
                    className="text-xs uppercase tracking-[0.18em] font-semibold text-[#141414] hover:text-[#A97A1D] transition-colors shrink-0"
                  >
                    Read Article →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* =========================================================
   PUBLIC JOURNAL ARTICLE READER (/journal/:slug)
   ========================================================= */
export function JournalPostPage() {
  const { slug } = useParams<{ slug: string }>();
  const { setPageSeoOverride } = useSiteSettings();
  const [post, setPost] = useState<BlogPostRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    fetch(`/api/journal/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Not found');
        const data = await res.json();
        return data.post as BlogPostRecord;
      })
      .then((loaded) => {
        if (cancelled) return;
        setPost(loaded);
        setPageSeoOverride({
          title: loaded.metaTitle || `${loaded.title} — PK Photography Journal`,
          description: loaded.metaDescription || loaded.excerpt,
          ogTitle: loaded.metaTitle || loaded.title,
          ogDescription: loaded.metaDescription || loaded.excerpt,
          ogImageUrl: loaded.ogImageUrl || loaded.coverImageUrl,
          ogType: 'article',
          jsonLd: {
            '@context': 'https://schema.org',
            '@type': 'Article',
            headline: loaded.title,
            alternativeHeadline: loaded.titleBn || undefined,
            description: loaded.metaDescription || loaded.excerpt,
            image: loaded.coverImageUrl
              ? `${window.location.origin}${loaded.coverImageUrl.startsWith('/') ? '' : '/'}${loaded.coverImageUrl}`
              : undefined,
            author: {
              '@type': 'Person',
              name: loaded.authorName,
            },
            publisher: {
              '@type': 'Organization',
              name: 'PK Photography',
            },
            datePublished: loaded.publishedAt || loaded.createdAt,
            dateModified: loaded.updatedAt || loaded.publishedAt || loaded.createdAt,
          },
        });
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug, setPageSeoOverride]);

  if (loading) {
    return (
      <div className="bg-white min-h-[640px]" aria-busy="true">
        <div className="bg-[#101010] py-16 px-4 sm:px-8">
          <div className="max-w-[880px] mx-auto space-y-4 animate-pulse">
            <div className="h-3.5 w-40 bg-white/15" />
            <div className="h-10 w-3/4 bg-white/15" />
            <div className="h-4 w-1/3 bg-white/10" />
          </div>
        </div>
        <div className="max-w-[780px] mx-auto px-4 sm:px-8 py-12 space-y-5 animate-pulse">
          <div className="aspect-[16/9] bg-[#F6F6F3]" />
          <div className="h-4 bg-[#F6F6F3] w-full" />
          <div className="h-4 bg-[#F6F6F3] w-5/6" />
          <div className="h-4 bg-[#F6F6F3] w-4/5" />
        </div>
      </div>
    );
  }

  if (notFound || !post) {
    return (
      <div className="max-w-[760px] mx-auto px-4 sm:px-8 py-24 text-center space-y-4">
        <h1 className="font-serif-en text-3xl text-[#141414]">Article Not Found</h1>
        <p className="text-sm text-[#5F5F5A]">
          This journal entry may have been unpublished or moved.
        </p>
        <Link
          to="/journal"
          className="inline-block mt-2 px-6 py-3 bg-[#101010] text-white text-xs uppercase tracking-[0.18em] hover:bg-[#A97A1D]"
        >
          Back to Journal
        </Link>
      </div>
    );
  }

  return (
    <article className="bg-white text-[#141414]">
      <header className="bg-[#101010] text-white border-b border-white/10">
        <div className="max-w-[880px] mx-auto px-4 sm:px-8 py-14 sm:py-18 space-y-5">
          <Link
            to="/journal"
            className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-[#E9B949] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            PK Photography Journal
          </Link>

          <h1 className="font-serif-en text-3xl sm:text-5xl text-white leading-tight">
            {post.title}
          </h1>

          {post.titleBn && (
            <p className="font-bn text-lg sm:text-xl text-[#E9B949]/95 leading-relaxed">
              {post.titleBn}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/70 pt-2">
            <span className="inline-flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#E9B949]" />
              {post.authorName}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#E9B949]" />
              {formatPublishedDate(post.publishedAt || post.createdAt)}
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Eye className="w-3.5 h-3.5 text-[#E9B949]" />
              {formatCount(post.viewCount, 'view')}
            </span>
          </div>
        </div>
      </header>

      {post.coverImageUrl && (
        <div className="max-w-[960px] mx-auto px-4 sm:px-8 -mt-8 sm:-mt-10 relative z-10">
          <div className="aspect-[16/9] bg-[#101010] border border-[#E3E3DD] overflow-hidden shadow-sm">
            <ResilientImage
              src={post.coverImageUrl}
              alt={post.title}
              className="w-full h-full object-cover"
              loading="eager"
            />
          </div>
        </div>
      )}

      {/* Sanitized Bilingual Editorial Body */}
      <div className="max-w-[780px] mx-auto px-4 sm:px-8 py-12 sm:py-16">
        {hasHtmlBlockTags(post.contentHtml || '') ? (
          <div
            className="font-bn text-base sm:text-[17px] leading-[1.9] text-[#222220] space-y-5
              [&_h2]:font-serif-en [&_h2]:text-2xl [&_h2]:text-[#141414] [&_h2]:pt-6 [&_h2]:pb-1 [&_h2]:border-b [&_h2]:border-[#E3E3DD]
              [&_h3]:font-serif-en [&_h3]:text-xl [&_h3]:text-[#141414] [&_h3]:pt-4
              [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:space-y-2
              [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:space-y-2
              [&_blockquote]:border-l-2 [&_blockquote]:border-[#A97A1D] [&_blockquote]:pl-5 [&_blockquote]:py-2 [&_blockquote]:italic [&_blockquote]:text-[#141414] [&_blockquote]:bg-[#F6F6F3]
              [&_a]:text-[#A97A1D] [&_a]:underline [&_a:hover]:text-[#141414]
              [&_img]:w-full [&_img]:border [&_img]:border-[#E3E3DD] [&_img]:my-6"
            dangerouslySetInnerHTML={{ __html: post.contentHtml }}
          />
        ) : (
          <PlainTextArticleBody content={post.contentHtml || ''} />
        )}

        {post.tags.length > 0 && (
          <div className="mt-12 pt-6 border-t border-[#E3E3DD] flex flex-wrap items-center gap-3 text-xs text-[#5F5F5A]">
            <span className="uppercase tracking-[0.16em] text-[#141414] font-semibold">Tags:</span>
            {post.tags.map((tag) => (
              <span
                key={tag}
                className="px-2.5 py-1 bg-[#F6F6F3] border border-[#E3E3DD] text-[#141414]"
              >
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Studio CTA */}
        <div className="mt-12 bg-[#101010] text-white p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <p className="text-[11px] uppercase tracking-[0.22em] text-[#E9B949]">
              Reserve Your Wedding Dates
            </p>
            <h2 className="font-serif-en text-2xl text-white">
              Planning a Wedding or Sreemangal Shoot?
            </h2>
          </div>
          <Link
            to="/book"
            className="px-6 py-3 bg-[#E9B949] text-black text-xs uppercase tracking-[0.18em] font-semibold hover:bg-white transition-colors shrink-0 text-center"
          >
            Check Date Availability
          </Link>
        </div>
      </div>
    </article>
  );
}
