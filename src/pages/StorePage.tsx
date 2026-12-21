import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  Lock,
  MessageCircle,
  Package,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ResilientImage } from '../components/ResilientImage';
import { normalizeWhatsAppSocialUrl } from '../components/SocialLinks';
import {
  formatBdtAmount,
  formatUsdEstimate,
  STORE_FREE_SHIPPING_THRESHOLD_BDT,
  useCart,
} from '../context/CartContext';
import { useSiteSettings } from '../context/SiteSettingsContext';
import { BRAND } from '../data/brand';
import type {
  PaymentGatewayKey,
  PublicPaymentMethod,
  StoreOrder,
  StoreProduct,
  StoreProductType,
} from '../types/cms';
import { formatCount } from '../utils/formatCount';
import { validateAndNormalizeBdPhone } from '../utils/phoneValidation';

const PRODUCT_TYPE_FILTERS: Array<{ key: 'all' | StoreProductType; label: string }> = [
  { key: 'all', label: 'All Editions' },
  { key: 'framed_print', label: 'Framed Prints' },
  { key: 'canvas', label: 'Canvas' },
  { key: 'digital_download', label: 'Digital Downloads' },
  { key: 'album_box', label: 'Album Boxes' },
];

const PRODUCT_TYPE_LABELS: Record<string, string> = {
  framed_print: 'Framed Print',
  canvas: 'Fine Art Canvas',
  digital_download: 'Digital Download',
  album_box: 'Heirloom Album Box',
};

function buildStoreWhatsAppUrl(
  rawWhatsappOrPhone: string,
  brandName: string,
  productTitle: string,
  variantLabel: string,
  priceBdtText: string
): string {
  const base = normalizeWhatsAppSocialUrl(rawWhatsappOrPhone);
  if (!base) return '';
  const variantPart =
    variantLabel && variantLabel !== 'Standard Edition' ? ` (${variantLabel})` : '';
  const message = `Hello ${brandName}, I would like to enquire about "${productTitle}"${variantPart} — ${priceBdtText}.`;
  try {
    const parsed = new URL(base);
    parsed.searchParams.set('text', message);
    return parsed.toString();
  } catch {
    return `${base}?text=${encodeURIComponent(message)}`;
  }
}

function StoreProductDetailModal({
  product,
  selectedVariantLabel,
  onSelectVariant,
  currency,
  formatPrice,
  isAdded,
  onAddToCart,
  onClose,
}: {
  product: StoreProduct | null;
  selectedVariantLabel: string;
  onSelectVariant: (productId: number, label: string) => void;
  currency: 'BDT' | 'USD';
  formatPrice: (amountBdt: number) => string;
  isAdded: boolean;
  onAddToCart: (product: StoreProduct) => void;
  onClose: () => void;
}) {
  const { settings } = useSiteSettings();

  useEffect(() => {
    if (!product) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [product, onClose]);

  if (!product || typeof document === 'undefined') return null;

  const brandName = settings.brand_name?.trim() || BRAND.nameEn;
  const activeLabel =
    selectedVariantLabel || product.variants[0]?.label || 'Standard Edition';
  const variantObj =
    product.variants.find((v) => v.label === activeLabel) ||
    product.variants[0] || { label: activeLabel, priceDeltaBdt: 0 };
  const computedPriceBdt = product.priceBdt + (variantObj.priceDeltaBdt || 0);
  const isOutOfStock = product.stockQty !== null && product.stockQty <= 0;
  const categoryLabel = PRODUCT_TYPE_LABELS[product.productType] || product.productType;
  const stockLabel =
    product.productType === 'digital_download'
      ? 'Instant Digital Delivery'
      : product.stockQty === null
      ? 'Made to Order'
      : product.stockQty > 0
      ? `${product.stockQty} in stock`
      : 'Sold Out';

  const whatsappUrl = buildStoreWhatsAppUrl(
    settings.whatsapp_url || settings.whatsapp_number || settings.phone || BRAND.phoneHref,
    brandName,
    product.title,
    variantObj.label,
    `${formatBdtAmount(computedPriceBdt)} BDT`
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[1000] bg-black/75 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-product-modal-title"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-[740px] max-h-[90vh] flex flex-col overflow-hidden border border-[#E3E3DD] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Modal Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-7 py-4 sm:py-5 border-b border-[#E3E3DD] bg-white shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.16em]">
              <span className="font-semibold text-[#A97A1D]">{categoryLabel}</span>
              <span className="text-[#5F5F5A]" aria-hidden="true">
                ·
              </span>
              <span className="text-[#5F5F5A] tabular-nums">{stockLabel}</span>
            </div>
            <h2
              id="store-product-modal-title"
              className="font-serif-en text-xl sm:text-2xl font-bold text-[#141414] leading-snug m-0"
            >
              {product.title}
            </h2>
            {product.titleBn && (
              <p className="font-bn text-sm text-[#5F5F5A] m-0">{product.titleBn}</p>
            )}
            <div className="flex flex-wrap items-baseline gap-2.5 pt-1 tabular-nums">
              <p className="text-lg font-bold text-[#A97A1D] m-0">
                {formatPrice(computedPriceBdt)}
              </p>
              <span className="text-xs text-[#5F5F5A]">
                {currency === 'USD'
                  ? `${formatBdtAmount(computedPriceBdt)} BDT`
                  : `Approx. ${formatUsdEstimate(computedPriceBdt)}`}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center border border-[#E3E3DD] bg-[#F6F6F3] hover:bg-[#141414] hover:text-white text-[#141414] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="overflow-y-auto flex-1 px-5 sm:px-7 py-5 sm:py-6 space-y-6">
          <div className="overflow-hidden border border-[#E3E3DD] aspect-[4/3] bg-[#101010]">
            <ResilientImage
              src={product.imageUrl}
              alt={`${product.title} — ${brandName}`}
              fallbackTitle={product.title}
              className="w-full h-full object-cover"
              loading="eager"
            />
          </div>

          {product.description && (
            <div className="space-y-2">
              <h3 className="font-serif-en text-base sm:text-lg font-bold text-[#141414] m-0">
                About This Edition
              </h3>
              <p className="text-sm text-[#33322e] leading-relaxed whitespace-pre-line m-0">
                {product.description}
              </p>
            </div>
          )}

          {product.variants.length > 0 && (
            <div className="space-y-2 pt-4 border-t border-[#E3E3DD]">
              <label
                htmlFor={`modal-variant-${product.id}`}
                className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A] font-semibold"
              >
                Select Edition / Size
              </label>
              <select
                id={`modal-variant-${product.id}`}
                value={activeLabel}
                onChange={(e) => onSelectVariant(product.id, e.target.value)}
                className="w-full bg-[#F6F6F3] border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] focus:outline-none focus:border-[#A97A1D]"
              >
                {product.variants.map((v) => {
                  const vPrice = product.priceBdt + v.priceDeltaBdt;
                  return (
                    <option key={v.label} value={v.label}>
                      {v.label} — {formatPrice(vPrice)}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-4 flex items-start gap-3 text-xs sm:text-sm text-[#5F5F5A]">
            {product.productType === 'digital_download' ? (
              <>
                <Download className="w-4 h-4 text-[#A97A1D] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  High-resolution digital edition — signed download unlocks immediately after
                  payment confirmation.
                </span>
              </>
            ) : (
              <>
                <Truck className="w-4 h-4 text-[#A97A1D] shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Archival print &amp; studio craftsmanship — nationwide delivery across Bangladesh
                  (free on orders over {formatBdtAmount(STORE_FREE_SHIPPING_THRESHOLD_BDT)}).
                </span>
              </>
            )}
          </div>
        </div>

        {/* Sticky Modal Footer CTAs */}
        <div className="px-5 sm:px-7 py-4 border-t border-[#E3E3DD] bg-[#F6F6F3] shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="hidden sm:block tabular-nums">
            <span className="block text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A]">
              Edition Price
            </span>
            <span className="text-base font-bold text-[#141414]">
              {formatPrice(computedPriceBdt)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:flex sm:items-center sm:gap-3 w-full sm:w-auto">
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-outline !min-h-[46px] !px-4 !text-sm inline-flex items-center justify-center gap-2 no-underline"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                Enquire on WhatsApp
              </a>
            )}
            <button
              type="button"
              disabled={isOutOfStock}
              onClick={() => onAddToCart(product)}
              className={`min-h-[46px] px-6 py-2.5 text-xs uppercase tracking-[0.18em] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                isAdded
                  ? 'bg-[#A97A1D] text-white'
                  : 'bg-[#101010] text-white hover:bg-[#A97A1D]'
              }`}
            >
              {isAdded ? (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  Added
                </>
              ) : isOutOfStock ? (
                'Out of Stock'
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                  Add to Cart
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* =========================================================
   PUBLIC STORE GALLERY (/store)
   ========================================================= */
export function StorePage() {
  const {
    addToCart,
    currency,
    setCurrency,
    formatPrice,
    itemCount,
    openDrawer,
  } = useCart();

  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [activeFilter, setActiveFilter] = useState<'all' | StoreProductType>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedVariants, setSelectedVariants] = useState<Record<number, string>>({});
  const [justAddedId, setJustAddedId] = useState<number | null>(null);

  const productParam = (searchParams.get('product') || '').trim();
  const activeProduct = useMemo(() => {
    if (!productParam || products.length === 0) return null;
    const lowered = productParam.toLowerCase();
    return (
      products.find(
        (p) => (p.slug && p.slug.toLowerCase() === lowered) || String(p.id) === productParam
      ) || null
    );
  }, [products, productParam]);

  const openProductModal = useCallback(
    (product: StoreProduct) => {
      const next = new URLSearchParams(searchParams);
      next.set('product', product.slug || String(product.id));
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const closeProductModal = useCallback(() => {
    if (!searchParams.has('product')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('product');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const url =
      activeFilter === 'all'
        ? '/api/store/products'
        : `/api/store/products?type=${encodeURIComponent(activeFilter)}`;
    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const list: StoreProduct[] = Array.isArray(data.products) ? data.products : [];
        setProducts(list);
        setSelectedVariants((prev) => {
          const next = { ...prev };
          for (const p of list) {
            if (!next[p.id] && p.variants.length > 0) {
              next[p.id] = p.variants[0].label;
            }
          }
          return next;
        });
        setError('');
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load store editions right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeFilter]);

  function handleAdd(product: StoreProduct) {
    const chosenLabel =
      selectedVariants[product.id] || product.variants[0]?.label || 'Standard Edition';
    const variantObj =
      product.variants.find((v) => v.label === chosenLabel) ||
      product.variants[0] || { label: chosenLabel, priceDeltaBdt: 0 };
    const unitPriceBdt = product.priceBdt + (variantObj.priceDeltaBdt || 0);

    addToCart({
      productId: product.id,
      slug: product.slug,
      title: product.title,
      titleBn: product.titleBn,
      productType: product.productType,
      imageUrl: product.imageUrl,
      variantLabel: variantObj.label,
      unitPriceBdt,
    });

    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === product.id ? null : curr));
    }, 1600);
    openDrawer();
  }

  return (
    <div className="bg-white text-[#141414]">
      {/* Editorial Black Hero Header */}
      <section className="bg-[#101010] text-white border-b border-white/10">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-16 sm:py-20">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-8">
            <div className="max-w-2xl space-y-4">
              <p className="text-xs uppercase tracking-[0.26em] text-[#E9B949]">
                PK Photography · Fine Art Print &amp; Digital Store
              </p>
              <h1 className="font-serif-en text-4xl sm:text-5xl tracking-tight text-white">
                Gallery Prints, Canvases &amp; Heirloom Editions
              </h1>
              <p className="font-bn text-base text-white/75 leading-relaxed">
                শ্রীমঙ্গলের নিসর্গ, বিয়ের স্মৃতি ও ফাইন-আর্ট ফটোগ্রাফি — ফ্রেমড প্রিন্ট, ক্যানভাস,
                হ্যান্ডক্রাফটেড অ্যালবাম বক্স এবং হাই-রেজোলিউশন ডিজিটাল ডাউনলোড।
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {/* Currency Toggle */}
              <div className="inline-flex border border-white/20 text-xs tracking-wider">
                <button
                  type="button"
                  onClick={() => setCurrency('BDT')}
                  className={`px-3.5 py-2.5 transition-colors cursor-pointer ${
                    currency === 'BDT'
                      ? 'bg-[#E9B949] text-black font-semibold'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  BDT (৳)
                </button>
                <button
                  type="button"
                  onClick={() => setCurrency('USD')}
                  className={`px-3.5 py-2.5 transition-colors cursor-pointer ${
                    currency === 'USD'
                      ? 'bg-[#E9B949] text-black font-semibold'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  USD (~$)
                </button>
              </div>

              <button
                type="button"
                onClick={openDrawer}
                className="inline-flex items-center gap-2.5 px-5 py-2.5 bg-white text-[#101010] text-xs uppercase tracking-[0.18em] font-medium hover:bg-[#E9B949] transition-colors cursor-pointer tabular-nums"
              >
                <ShoppingBag className="w-4 h-4" />
                Cart ({itemCount})
              </button>
            </div>
          </div>

          <div className="mt-10 pt-6 border-t border-white/10 flex flex-wrap items-center gap-x-8 gap-y-2 text-xs text-white/65">
            <span className="inline-flex items-center gap-2">
              <Tag className="w-3.5 h-3.5 text-[#E9B949]" />
              Use code <strong className="text-white tracking-wider">PKWELCOME10</strong> for 10%
              off
            </span>
            <span className="inline-flex items-center gap-2">
              <Truck className="w-3.5 h-3.5 text-[#E9B949]" />
              Free nationwide courier on prints above{' '}
              {formatBdtAmount(STORE_FREE_SHIPPING_THRESHOLD_BDT)}
            </span>
            <span className="inline-flex items-center gap-2">
              <Download className="w-3.5 h-3.5 text-[#E9B949]" />
              Instant signed download for digital fine-art editions
            </span>
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      <section className="border-b border-[#E3E3DD] bg-[#F6F6F3]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {PRODUCT_TYPE_FILTERS.map((f) => {
              const active = activeFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setActiveFilter(f.key)}
                  className={`py-1.5 text-xs uppercase tracking-[0.16em] border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-[#A97A1D] text-[#141414] font-semibold'
                      : 'border-transparent text-[#5F5F5A] hover:text-[#141414]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[#5F5F5A] tabular-nums">
            {loading ? 'Loading...' : formatCount(products.length, 'edition')}
          </p>
        </div>
      </section>

      {/* Product Grid */}
      <section className="max-w-[1200px] mx-auto px-4 sm:px-8 py-14 sm:py-18">
        {error && (
          <div className="p-4 border border-red-200 bg-red-50 text-sm text-red-800 mb-8">
            {error}
          </div>
        )}

        {loading ? (
          <div
            className="min-h-[760px] grid grid-cols-1 md:grid-cols-2 gap-10"
            aria-busy="true"
          >
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="border border-[#E3E3DD] bg-white flex flex-col justify-between min-h-[540px] animate-pulse"
              >
                <div>
                  <div className="aspect-[4/3] bg-[#F6F6F3]" />
                  <div className="p-6 sm:p-7 space-y-3">
                    <div className="h-3.5 bg-[#F6F6F3] w-1/3" />
                    <div className="h-6 bg-[#F6F6F3] w-3/4" />
                    <div className="h-4 bg-[#F6F6F3] w-full" />
                  </div>
                </div>
                <div className="px-6 sm:px-7 pb-6 pt-4 border-t border-[#E3E3DD]/70 flex items-center justify-between gap-4">
                  <div className="h-6 bg-[#F6F6F3] w-1/4" />
                  <div className="h-11 bg-[#F6F6F3] w-32" />
                </div>
              </div>
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-20 border border-[#E3E3DD] bg-[#F6F6F3]">
            <p className="font-serif-en text-2xl text-[#141414]">No editions in this category yet</p>
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className="mt-5 px-5 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] transition-colors cursor-pointer"
            >
              View All Editions
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
            {products.map((product) => {
              const selectedLabel =
                selectedVariants[product.id] ||
                product.variants[0]?.label ||
                'Standard Edition';
              const activeVariant =
                product.variants.find((v) => v.label === selectedLabel) ||
                product.variants[0] || { label: selectedLabel, priceDeltaBdt: 0 };
              const computedPriceBdt = product.priceBdt + (activeVariant.priceDeltaBdt || 0);
              const isOutOfStock = product.stockQty !== null && product.stockQty <= 0;
              const isAdded = justAddedId === product.id;

              return (
                <article
                  key={product.id}
                  className="border border-[#E3E3DD] bg-white flex flex-col justify-between group"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => openProductModal(product)}
                      aria-label={`View details for ${product.title}`}
                      className="block w-full p-0 border-0 aspect-[4/3] bg-[#101010] overflow-hidden relative cursor-pointer text-left"
                    >
                      <ResilientImage
                        src={product.imageUrl}
                        alt={product.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </button>

                    <div className="p-6 sm:p-7 space-y-4">
                      <div className="flex items-center justify-between gap-3 text-[11px] uppercase tracking-[0.18em]">
                        <span className="text-[#A97A1D] font-semibold">
                          {PRODUCT_TYPE_LABELS[product.productType] || product.productType}
                        </span>
                        <span className="text-[#5F5F5A] tabular-nums">
                          {product.productType === 'digital_download'
                            ? 'Instant Digital Delivery'
                            : product.stockQty === null
                            ? 'Made to Order'
                            : product.stockQty > 0
                            ? `${product.stockQty} in stock`
                            : 'Sold Out'}
                        </span>
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={() => openProductModal(product)}
                          className="block w-full p-0 border-0 bg-transparent text-left cursor-pointer"
                        >
                          <h2 className="font-serif-en text-2xl text-[#141414] group-hover:text-[#A97A1D] transition-colors leading-snug">
                            {product.title}
                          </h2>
                          {product.titleBn && (
                            <p className="font-bn text-sm text-[#5F5F5A] mt-1">{product.titleBn}</p>
                          )}
                        </button>
                      </div>

                      {product.description && (
                        <p className="text-sm text-[#5F5F5A] leading-relaxed">
                          {product.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="px-6 sm:px-7 pb-6 sm:pb-7 pt-2 space-y-4 border-t border-[#E3E3DD]/70">
                    {/* Size / Edition Variant Picker */}
                    {product.variants.length > 0 && (
                      <div className="space-y-1.5 pt-3">
                        <label
                          htmlFor={`variant-${product.id}`}
                          className="block text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]"
                        >
                          Select Edition / Size
                        </label>
                        <select
                          id={`variant-${product.id}`}
                          value={selectedLabel}
                          onChange={(e) =>
                            setSelectedVariants((prev) => ({
                              ...prev,
                              [product.id]: e.target.value,
                            }))
                          }
                          className="w-full bg-[#F6F6F3] border border-[#E3E3DD] px-3.5 py-2.5 text-sm text-[#141414] focus:outline-none focus:border-[#A97A1D]"
                        >
                          {product.variants.map((v) => {
                            const vPrice = product.priceBdt + v.priceDeltaBdt;
                            return (
                              <option key={v.label} value={v.label}>
                                {v.label} — {formatPrice(vPrice)}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-4 pt-1">
                      <div className="tabular-nums">
                        <p className="text-xl font-semibold text-[#141414]">
                          {formatPrice(computedPriceBdt)}
                        </p>
                        {currency === 'USD' ? (
                          <p className="text-xs text-[#5F5F5A]">
                            {formatBdtAmount(computedPriceBdt)} BDT
                          </p>
                        ) : (
                          <p className="text-xs text-[#5F5F5A]">
                            Approx. {formatUsdEstimate(computedPriceBdt)}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isOutOfStock}
                        onClick={() => handleAdd(product)}
                        className={`inline-flex items-center gap-2 px-6 py-3 text-xs uppercase tracking-[0.18em] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          isAdded
                            ? 'bg-[#A97A1D] text-white'
                            : 'bg-[#101010] text-white hover:bg-[#A97A1D]'
                        }`}
                      >
                        {isAdded ? (
                          <>
                            <Check className="w-4 h-4" />
                            Added
                          </>
                        ) : isOutOfStock ? (
                          'Out of Stock'
                        ) : (
                          <>
                            <ShoppingBag className="w-4 h-4" />
                            Add to Cart
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <StoreProductDetailModal
        product={activeProduct}
        selectedVariantLabel={
          activeProduct
            ? selectedVariants[activeProduct.id] ||
              activeProduct.variants[0]?.label ||
              'Standard Edition'
            : ''
        }
        onSelectVariant={(productId, label) =>
          setSelectedVariants((prev) => ({ ...prev, [productId]: label }))
        }
        currency={currency}
        formatPrice={formatPrice}
        isAdded={Boolean(activeProduct && justAddedId === activeProduct.id)}
        onAddToCart={(prod) => {
          closeProductModal();
          handleAdd(prod);
        }}
        onClose={closeProductModal}
      />
    </div>
  );
}

/* =========================================================
   PUBLIC CHECKOUT PAGE (/checkout)
   ========================================================= */
export function CheckoutPage() {
  const {
    items,
    subtotalBdt,
    discountBdt,
    shippingBdt,
    totalBdt,
    hasPhysicalItems,
    currency,
    setCurrency,
    appliedCoupon,
    setAppliedCoupon,
    clearCart,
    formatPrice,
  } = useCart();

  const navigate = useNavigate();

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [paymentMethods, setPaymentMethods] = useState<PublicPaymentMethod[]>([]);
  const [selectedGateway, setSelectedGateway] = useState<PaymentGatewayKey | ''>('');
  const [methodsLoading, setMethodsLoading] = useState(true);

  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [phoneError, setPhoneError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch('/api/store/payment-methods')
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const list: PublicPaymentMethod[] = Array.isArray(data.methods) ? data.methods : [];
        setPaymentMethods(list);
        if (list.length > 0) {
          setSelectedGateway((prev) => prev || list[0].gatewayKey);
        }
      })
      .catch(() => {
        if (!cancelled) setPaymentMethods([]);
      })
      .finally(() => {
        if (!cancelled) setMethodsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const bangladeshMethods = useMemo(
    () => paymentMethods.filter((m) => m.region === 'bangladesh'),
    [paymentMethods]
  );
  const internationalMethods = useMemo(
    () => paymentMethods.filter((m) => m.region === 'international'),
    [paymentMethods]
  );

  async function handleValidateCoupon(e: FormEvent) {
    e.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setCouponError('');
    setCouponLoading(true);
    try {
      const res = await fetch('/api/store/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, subtotalBdt }),
      });
      const data = await res.json();
      if (!res.ok || !data.valid) {
        setCouponError(data.error || 'Invalid coupon code.');
        setAppliedCoupon(null);
      } else {
        setAppliedCoupon({
          code: data.code,
          description: data.description || '',
          discountType: data.discountType,
          discountValue: Number(data.discountValue || 0),
          discountBdt: Number(data.discountBdt || 0),
        });
        setCouponInput('');
      }
    } catch {
      setCouponError('Could not verify coupon code.');
    } finally {
      setCouponLoading(false);
    }
  }

  async function handlePlaceOrder(e: FormEvent) {
    e.preventDefault();
    setSubmitError('');
    setPhoneError('');

    if (items.length === 0) {
      setSubmitError('Your cart is empty.');
      return;
    }
    const phoneCheck = validateAndNormalizeBdPhone(customerPhone);
    if (!phoneCheck.valid) {
      const msg = phoneCheck.error || 'Please enter a valid Bangladeshi mobile number.';
      setPhoneError(msg);
      setSubmitError(msg);
      return;
    }
    if (!selectedGateway) {
      setSubmitError('Please choose a payment gateway.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          customerPhone: phoneCheck.normalized,
          customerEmail,
          shippingAddress: hasPhysicalItems ? shippingAddress : '',
          currency,
          couponCode: appliedCoupon?.code || '',
          paymentMethod: selectedGateway,
          items: items.map((i) => ({
            productId: i.productId,
            variantLabel: i.variantLabel,
            quantity: i.quantity,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Could not place your order. Please check your details.';
        if (data.field === 'customerPhone') {
          setPhoneError(msg);
        }
        setSubmitError(msg);
        return;
      }

      const orderCode: string = data.order?.orderCode;
      const accessToken: string = data.order?.accessToken || '';
      const redirectUrl: string | undefined = data.paymentSession?.redirectUrl;
      const mode: string | undefined = data.paymentSession?.mode;

      clearCart();

      if (mode === 'live' && redirectUrl && /^https:\/\//i.test(redirectUrl)) {
        window.location.assign(redirectUrl);
        return;
      }
      navigate(
        `/order/${encodeURIComponent(orderCode)}${
          accessToken ? `?token=${encodeURIComponent(accessToken)}` : ''
        }`
      );
    } catch {
      setSubmitError('Network error while creating your order. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="max-w-[780px] mx-auto px-4 sm:px-8 py-24 text-center space-y-5">
        <ShoppingBag className="w-10 h-10 text-[#A97A1D] mx-auto" strokeWidth={1.3} />
        <h1 className="font-serif-en text-3xl text-[#141414]">Your cart is currently empty</h1>
        <p className="text-sm text-[#5F5F5A]">
          Add framed prints, canvases, heirloom album boxes, or digital artworks before proceeding
          to checkout.
        </p>
        <div className="pt-2">
          <Link
            to="/store"
            className="inline-block px-7 py-3.5 bg-[#101010] text-white text-xs uppercase tracking-[0.18em] hover:bg-[#A97A1D] transition-colors"
          >
            Return to Store
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white text-[#141414]">
      <section className="bg-[#101010] text-white border-b border-white/10">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-8 py-12 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <Link
              to="/store"
              className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#E9B949] hover:text-white transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Store
            </Link>
            <h1 className="font-serif-en text-3xl sm:text-4xl text-white">Checkout</h1>
          </div>

          <div className="inline-flex border border-white/20 text-xs tracking-wider self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setCurrency('BDT')}
              className={`px-3 py-2 cursor-pointer ${
                currency === 'BDT'
                  ? 'bg-[#E9B949] text-black font-semibold'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              BDT (৳)
            </button>
            <button
              type="button"
              onClick={() => setCurrency('USD')}
              className={`px-3 py-2 cursor-pointer ${
                currency === 'USD'
                  ? 'bg-[#E9B949] text-black font-semibold'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              USD (~$)
            </button>
          </div>
        </div>
      </section>

      <div className="max-w-[1160px] mx-auto px-4 sm:px-8 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Left: Customer Details + Shipping + Payment Gateway */}
        <form onSubmit={handlePlaceOrder} className="lg:col-span-7 space-y-10">
          {submitError && (
            <div className="p-4 border border-red-300 bg-red-50 text-sm text-red-800">
              {submitError}
            </div>
          )}

          {/* Contact Information */}
          <div className="space-y-5">
            <div className="border-b border-[#E3E3DD] pb-3">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#A97A1D]">Step 01</p>
              <h2 className="font-serif-en text-2xl text-[#141414]">Customer Details</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Tanvir Ahmed"
                  className="w-full border border-[#E3E3DD] px-4 py-3 text-sm focus:outline-none focus:border-[#A97A1D]"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1.5">
                  Phone / WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCustomerPhone(next);
                    if (phoneError) {
                      const check = validateAndNormalizeBdPhone(next);
                      if (check.valid || !next.trim()) setPhoneError('');
                    }
                  }}
                  onBlur={() => {
                    if (customerPhone.trim()) {
                      const check = validateAndNormalizeBdPhone(customerPhone);
                      setPhoneError(check.valid ? '' : check.error || '');
                    }
                  }}
                  placeholder="017XX-XXXXXX or +880 17XX-XXXXXX"
                  aria-invalid={Boolean(phoneError)}
                  className={`w-full border px-4 py-3 text-sm focus:outline-none ${
                    phoneError
                      ? 'border-red-500 focus:border-red-600'
                      : 'border-[#E3E3DD] focus:border-[#A97A1D]'
                  }`}
                />
                {phoneError ? (
                  <p role="alert" className="text-xs text-red-700 mt-1">
                    {phoneError}
                  </p>
                ) : (
                  <p className="text-[11px] text-[#5F5F5A] mt-1">
                    Bangladeshi mobile: 01XXXXXXXXX or +8801XXXXXXXXX
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1.5">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full border border-[#E3E3DD] px-4 py-3 text-sm focus:outline-none focus:border-[#A97A1D]"
                />
              </div>
            </div>
          </div>

          {/* Conditional Shipping Address */}
          <div className="space-y-4">
            <div className="border-b border-[#E3E3DD] pb-3">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#A97A1D]">Step 02</p>
              <h2 className="font-serif-en text-2xl text-[#141414]">Delivery Method</h2>
            </div>

            {hasPhysicalItems ? (
              <div>
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1.5">
                  Full Shipping Address (Sreemangal / Sylhet / Dhaka / Nationwide) *
                </label>
                <textarea
                  required
                  rows={3}
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="House, Road, Area, Thana/District, Postal Code"
                  className="w-full border border-[#E3E3DD] px-4 py-3 text-sm focus:outline-none focus:border-[#A97A1D]"
                />
                <p className="text-xs text-[#5F5F5A] mt-2">
                  Physical prints &amp; album boxes are safely packed in archival protective cases
                  and dispatched nationwide.
                </p>
              </div>
            ) : (
              <div className="p-4 bg-[#F6F6F3] border border-[#E3E3DD] flex items-start gap-3">
                <Download className="w-5 h-5 text-[#A97A1D] shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-medium text-[#141414]">
                    Digital-only order — no physical shipping required
                  </p>
                  <p className="text-xs text-[#5F5F5A] mt-1">
                    Your secure full-resolution download link will unlock immediately on the order
                    confirmation page once payment is completed.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Payment Gateways */}
          <div className="space-y-5">
            <div className="border-b border-[#E3E3DD] pb-3">
              <p className="text-[11px] uppercase tracking-[0.2em] text-[#A97A1D]">Step 03</p>
              <h2 className="font-serif-en text-2xl text-[#141414]">Payment Method</h2>
            </div>

            {methodsLoading ? (
              <p className="text-sm text-[#5F5F5A]">Loading available payment gateways...</p>
            ) : paymentMethods.length === 0 ? (
              <p className="text-sm text-red-700">
                No payment gateways are currently enabled. Please contact the studio.
              </p>
            ) : (
              <div className="space-y-6">
                {bangladeshMethods.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] uppercase tracking-[0.18em] text-[#5F5F5A]">
                      Bangladesh Gateways (BDT)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {bangladeshMethods.map((m) => {
                        const active = selectedGateway === m.gatewayKey;
                        return (
                          <button
                            key={m.gatewayKey}
                            type="button"
                            onClick={() => setSelectedGateway(m.gatewayKey)}
                            className={`text-left p-4 border transition-colors cursor-pointer ${
                              active
                                ? 'border-[#101010] bg-[#101010] text-white'
                                : 'border-[#E3E3DD] bg-white hover:border-[#A97A1D]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-sm">{m.displayName}</span>
                              <CreditCard
                                className={`w-4 h-4 ${
                                  active ? 'text-[#E9B949]' : 'text-[#5F5F5A]'
                                }`}
                              />
                            </div>
                            <p
                              className={`text-[11px] mt-1.5 ${
                                active ? 'text-[#E9B949]' : 'text-[#5F5F5A]'
                              }`}
                            >
                              {m.mode === 'live'
                                ? 'Live Payment Gateway'
                                : 'Test / Sandbox Mode'}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {internationalMethods.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] uppercase tracking-[0.18em] text-[#5F5F5A]">
                      International Gateways (USD / Global Cards)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {internationalMethods.map((m) => {
                        const active = selectedGateway === m.gatewayKey;
                        return (
                          <button
                            key={m.gatewayKey}
                            type="button"
                            onClick={() => setSelectedGateway(m.gatewayKey)}
                            className={`text-left p-4 border transition-colors cursor-pointer ${
                              active
                                ? 'border-[#101010] bg-[#101010] text-white'
                                : 'border-[#E3E3DD] bg-white hover:border-[#A97A1D]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-sm">{m.displayName}</span>
                              <CreditCard
                                className={`w-4 h-4 ${
                                  active ? 'text-[#E9B949]' : 'text-[#5F5F5A]'
                                }`}
                              />
                            </div>
                            <p
                              className={`text-[11px] mt-1.5 ${
                                active ? 'text-[#E9B949]' : 'text-[#5F5F5A]'
                              }`}
                            >
                              {m.mode === 'live'
                                ? 'Live Payment Gateway'
                                : 'Test / Sandbox Mode'}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedGateway}
            className="w-full py-4 bg-[#101010] text-white text-xs uppercase tracking-[0.22em] font-medium hover:bg-[#A97A1D] disabled:opacity-40 transition-colors cursor-pointer"
          >
            {submitting
              ? 'Creating Secure Order...'
              : `Place Order & Pay · ${formatPrice(totalBdt)}`}
          </button>
        </form>

        {/* Right: Order Summary */}
        <aside className="lg:col-span-5">
          <div className="bg-[#F6F6F3] border border-[#E3E3DD] p-6 sm:p-7 space-y-6 sticky top-24">
            <h2 className="font-serif-en text-xl text-[#141414] border-b border-[#E3E3DD] pb-3">
              Order Summary
            </h2>

            <div className="divide-y divide-[#E3E3DD]">
              {items.map((item) => (
                <div key={item.key} className="py-3.5 flex gap-3.5">
                  <div className="w-16 h-16 bg-white border border-[#E3E3DD] shrink-0 overflow-hidden">
                    <ResilientImage
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-serif-en text-sm text-[#141414] leading-snug">
                      {item.title}
                    </p>
                    <p className="text-xs text-[#5F5F5A] mt-0.5">
                      {item.variantLabel} × {item.quantity}
                    </p>
                    <p className="text-xs font-semibold text-[#141414] mt-1 tabular-nums">
                      {formatPrice(item.unitPriceBdt * item.quantity)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Coupon Box */}
            {appliedCoupon ? (
              <div className="flex items-center justify-between gap-2 bg-white border border-[#A97A1D]/40 px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <Tag className="w-3.5 h-3.5 text-[#A97A1D]" />
                  <span className="font-semibold tracking-wider">{appliedCoupon.code}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCoupon(null);
                    setCouponError('');
                  }}
                  className="text-[#5F5F5A] hover:text-red-700 underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ) : (
              <form onSubmit={handleValidateCoupon} className="space-y-1.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Coupon code (e.g. PKWELCOME10)"
                    className="flex-1 bg-white border border-[#E3E3DD] px-3 py-2.5 text-xs focus:outline-none focus:border-[#A97A1D]"
                  />
                  <button
                    type="submit"
                    disabled={couponLoading || !couponInput.trim()}
                    className="px-4 py-2.5 bg-[#141414] text-white text-xs uppercase tracking-[0.14em] hover:bg-[#A97A1D] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    {couponLoading ? '...' : 'Apply'}
                  </button>
                </div>
                {couponError && <p className="text-xs text-red-700">{couponError}</p>}
              </form>
            )}

            {/* Totals Breakdown */}
            <div className="space-y-2 text-sm border-t border-[#E3E3DD] pt-4">
              <div className="flex justify-between text-[#5F5F5A]">
                <span>Subtotal</span>
                <span className="tabular-nums text-[#141414]">{formatPrice(subtotalBdt)}</span>
              </div>
              {discountBdt > 0 && (
                <div className="flex justify-between text-[#A97A1D]">
                  <span>Discount ({appliedCoupon?.code})</span>
                  <span className="tabular-nums">-{formatPrice(discountBdt)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#5F5F5A]">
                <span>Shipping</span>
                <span className="tabular-nums text-[#141414]">
                  {shippingBdt === 0 ? 'Free' : formatPrice(shippingBdt)}
                </span>
              </div>
              <div className="flex justify-between items-baseline pt-3 border-t border-[#E3E3DD] text-base font-semibold text-[#141414]">
                <span>Total</span>
                <div className="text-right tabular-nums">
                  <div>{formatPrice(totalBdt)}</div>
                  {currency === 'USD' && (
                    <div className="text-[11px] font-normal text-[#5F5F5A]">
                      Server-verified: {formatBdtAmount(totalBdt)} BDT
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 text-xs text-[#5F5F5A] pt-2 border-t border-[#E3E3DD]">
              <ShieldCheck className="w-4 h-4 text-[#A97A1D] shrink-0 mt-0.5" />
              <span>
                All prices, discounts, and digital download entitlements are verified directly on
                PK Photography&apos;s server.
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/* =========================================================
   ORDER CONFIRMATION & SANDBOX PAY / DIGITAL DOWNLOADS
   (/order/:orderCode)
   ========================================================= */
export function OrderConfirmationPage() {
  const { orderCode } = useParams<{ orderCode: string }>();
  const [searchParams] = useSearchParams();
  const orderToken = searchParams.get('token') || '';
  const [order, setOrder] = useState<StoreOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);
  const [payMessage, setPayMessage] = useState('');

  useEffect(() => {
    if (!orderCode || !orderToken) {
      setOrder(null);
      setError('Order not found.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(
      `/api/orders/${encodeURIComponent(orderCode)}?token=${encodeURIComponent(orderToken)}`
    )
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Order not found.');
        return data.order as StoreOrder;
      })
      .then((ord) => {
        if (!cancelled) {
          setOrder(ord);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setOrder(null);
          setError(err instanceof Error ? err.message : 'Unable to load order.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orderCode, orderToken]);

  async function handleSandboxPay() {
    if (!order || !orderToken) return;
    setPaying(true);
    setPayMessage('');
    setError('');
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.orderCode)}/sandbox-pay?token=${encodeURIComponent(
          orderToken
        )}`,
        {
          method: 'POST',
          headers: { 'x-order-token': orderToken },
        }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Sandbox payment could not be completed.');
        return;
      }
      if (data.order) {
        setOrder(data.order);
        setPayMessage('Sandbox payment confirmed! Your order is now marked as Paid.');
      }
    } catch {
      setError('Network error while confirming sandbox payment.');
    } finally {
      setPaying(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-[840px] mx-auto px-4 sm:px-8 py-24 text-center text-sm text-[#5F5F5A]">
        Loading order summary...
      </div>
    );
  }

  if (!order) {
    return (
      <div className="max-w-[780px] mx-auto px-4 sm:px-8 py-24 text-center space-y-4">
        <h1 className="font-serif-en text-3xl text-[#141414]">Order Not Found</h1>
        <p className="text-sm text-[#5F5F5A]">{error || 'Please check your order code.'}</p>
        <Link
          to="/store"
          className="inline-block mt-3 px-6 py-3 bg-[#101010] text-white text-xs uppercase tracking-[0.18em] hover:bg-[#A97A1D] transition-colors"
        >
          Back to Store
        </Link>
      </div>
    );
  }

  const isPaid = order.paymentStatus === 'paid';

  return (
    <div className="bg-white text-[#141414]">
      <section className="bg-[#101010] text-white border-b border-white/10">
        <div className="max-w-[920px] mx-auto px-4 sm:px-8 py-14 space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-xs uppercase tracking-[0.2em]">
            <span className="text-[#E9B949]">Order Confirmation</span>
            <span className="text-white/30">·</span>
            <span className="tabular-nums text-white/80">{order.orderCode}</span>
          </div>
          <h1 className="font-serif-en text-3xl sm:text-4xl text-white">
            {isPaid
              ? `Thank you, ${order.customerName}`
              : `Order Reserved — Complete Payment`}
          </h1>
          <p className="text-sm text-white/70">
            Status:{' '}
            <strong className="text-white">{order.orderStatus}</strong> · Payment:{' '}
            <strong className={isPaid ? 'text-[#E9B949]' : 'text-white'}>
              {order.paymentStatus.toUpperCase()}
            </strong>{' '}
            via <span className="uppercase">{order.paymentMethod}</span>
          </p>
        </div>
      </section>

      <div className="max-w-[920px] mx-auto px-4 sm:px-8 py-12 space-y-8">
        {error && (
          <div className="p-4 border border-red-300 bg-red-50 text-sm text-red-800">{error}</div>
        )}
        {payMessage && (
          <div className="p-4 border border-[#A97A1D]/50 bg-[#F6F6F3] text-sm text-[#141414] flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#A97A1D] shrink-0" />
            <span>{payMessage}</span>
          </div>
        )}

        {/* Sandbox Payment Preview Panel (shown ONLY when order is unpaid in Sandbox mode) */}
        {order.canSandboxPay && (
          <div className="bg-[#101010] text-white p-6 sm:p-8 border border-[#E9B949]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-2">
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#E9B949]">
                Sandbox Payment Preview ({order.paymentMethod.toUpperCase()})
              </p>
              <h2 className="font-serif-en text-2xl text-white">
                Test Payment Authorization
              </h2>
              <p className="text-xs text-white/70 max-w-xl leading-relaxed">
                This payment gateway is currently running in Sandbox Preview mode (no live merchant
                keys configured in .env). Confirm the test payment below to mark this order as Paid
                and unlock any digital downloads immediately.
              </p>
            </div>
            <button
              type="button"
              disabled={paying}
              onClick={handleSandboxPay}
              className="px-6 py-3.5 bg-[#E9B949] text-black text-xs uppercase tracking-[0.18em] font-semibold hover:bg-white transition-colors cursor-pointer shrink-0 disabled:opacity-50"
            >
              {paying ? 'Processing...' : 'Complete Test Payment (Sandbox)'}
            </button>
          </div>
        )}

        {/* Order Metadata Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border border-[#E3E3DD] p-6 bg-[#F6F6F3] text-sm">
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">Customer</p>
            <p className="font-medium text-[#141414] mt-1">{order.customerName}</p>
            <p className="text-xs text-[#5F5F5A] mt-0.5 tabular-nums">{order.customerPhone}</p>
            {order.customerEmail && (
              <p className="text-xs text-[#5F5F5A]">{order.customerEmail}</p>
            )}
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">Delivery</p>
            <p className="text-xs text-[#141414] mt-1 leading-relaxed">
              {order.shippingAddress || 'Digital Delivery'}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
              Transaction Reference
            </p>
            <p className="text-xs font-medium text-[#141414] mt-1 tabular-nums break-all">
              {order.gatewayTxId || 'Pending'}
            </p>
            <p className="text-xs text-[#5F5F5A] mt-0.5">
              Gateway: <span className="uppercase">{order.paymentMethod}</span>
            </p>
          </div>
        </div>

        {/* Line Items + Digital Download Unlock */}
        <div className="border border-[#E3E3DD]">
          <div className="px-6 py-4 bg-[#F6F6F3] border-b border-[#E3E3DD] flex items-center justify-between">
            <h2 className="font-serif-en text-lg text-[#141414]">Ordered Editions</h2>
            <span className="text-xs text-[#5F5F5A] tabular-nums">
              {order.items.length} {order.items.length === 1 ? 'line item' : 'line items'}
            </span>
          </div>

          <div className="divide-y divide-[#E3E3DD]">
            {order.items.map((item) => {
              const isDigital = item.productType === 'digital_download';
              return (
                <div
                  key={item.id}
                  className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-4">
                    <div className="w-16 h-16 bg-[#F6F6F3] border border-[#E3E3DD] shrink-0 overflow-hidden">
                      <ResilientImage
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-[0.16em] text-[#A97A1D]">
                        {PRODUCT_TYPE_LABELS[item.productType] || item.productType}
                      </p>
                      <h3 className="font-serif-en text-base text-[#141414]">{item.title}</h3>
                      <p className="text-xs text-[#5F5F5A] mt-0.5 tabular-nums">
                        {item.variantLabel} · {formatBdtAmount(item.unitPriceBdt)} × {item.quantity}
                      </p>

                      {isDigital && (
                        <div className="mt-3">
                          {isPaid && item.downloadUrl ? (
                            <a
                              href={item.downloadUrl}
                              download
                              className="inline-flex items-center gap-2 px-4 py-2 bg-[#101010] text-[#E9B949] text-xs uppercase tracking-[0.16em] font-medium hover:bg-[#A97A1D] hover:text-white transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download Full-Resolution File
                            </a>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs text-[#5F5F5A]">
                              <Lock className="w-3.5 h-3.5 text-[#A97A1D]" />
                              Signed download unlocks immediately after payment
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right tabular-nums font-medium text-sm text-[#141414]">
                    {formatBdtAmount(item.lineTotalBdt)}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Totals Footer */}
          <div className="px-6 py-5 bg-[#F6F6F3] border-t border-[#E3E3DD] space-y-2 text-sm max-w-md ml-auto">
            <div className="flex justify-between text-[#5F5F5A]">
              <span>Subtotal</span>
              <span className="tabular-nums text-[#141414]">
                {formatBdtAmount(order.subtotalBdt)}
              </span>
            </div>
            {order.discountBdt > 0 && (
              <div className="flex justify-between text-[#A97A1D]">
                <span>Coupon {order.couponCode ? `(${order.couponCode})` : ''}</span>
                <span className="tabular-nums">-{formatBdtAmount(order.discountBdt)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#5F5F5A]">
              <span>Shipping</span>
              <span className="tabular-nums text-[#141414]">
                {order.shippingBdt === 0 ? 'Free' : formatBdtAmount(order.shippingBdt)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#E3E3DD] text-base font-semibold text-[#141414]">
              <span>Total Paid / Due</span>
              <span className="tabular-nums">{formatBdtAmount(order.totalBdt)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <Link
            to="/store"
            className="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-[#141414] hover:text-[#A97A1D] transition-colors"
          >
            <Package className="w-4 h-4" />
            Continue Browsing Store
          </Link>
          <Link
            to="/"
            className="text-xs uppercase tracking-[0.18em] text-[#5F5F5A] hover:text-[#141414]"
          >
            Back to Homepage
          </Link>
        </div>
      </div>
    </div>
  );
}
