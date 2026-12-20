import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  KeyRound,
  Package,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ResilientImage } from '../components/ResilientImage';
import { useAuth } from '../context/AuthContext';
import { formatBdtAmount } from '../context/CartContext';
import type {
  AdminPaymentGateway,
  StoreCoupon,
  StoreOrder,
  StoreOrderStatus,
  StorePaymentStatus,
  StoreProduct,
  StoreProductType,
  StoreProductVariant,
} from '../types/cms';

type AdminStoreTab = 'products' | 'orders' | 'coupons' | 'gateways';

const PRODUCT_TYPES: Array<{ value: StoreProductType; label: string }> = [
  { value: 'framed_print', label: 'Framed Print' },
  { value: 'canvas', label: 'Fine Art Canvas' },
  { value: 'digital_download', label: 'Digital Download' },
  { value: 'album_box', label: 'Heirloom Album Box' },
];

const ORDER_STATUSES: StoreOrderStatus[] = [
  'New',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

const PAYMENT_STATUSES: StorePaymentStatus[] = ['pending', 'paid', 'failed', 'refunded'];

const STUDIO_IMAGE_PRESETS = [
  { label: 'Sreemangal Tea Garden', url: '/images/hero-tea-garden.jpg' },
  { label: 'Royal Bridal Portrait', url: '/images/hero-bridal.jpg' },
  { label: 'Lawachhara Outdoor', url: '/images/outdoor-lawachhara.jpg' },
  { label: 'Wedding Couple Detail', url: '/images/wedding-couple.jpg' },
];

function toDatetimeLocalValue(raw: string | null): string {
  if (!raw) return '';
  const cleaned = raw.replace(' ', 'T');
  return cleaned.slice(0, 16);
}

export function AdminStorePage() {
  const { authFetch } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminStoreTab>('products');

  // Shared state
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [orders, setOrders] = useState<StoreOrder[]>([]);
  const [coupons, setCoupons] = useState<StoreCoupon[]>([]);
  const [gateways, setGateways] = useState<AdminPaymentGateway[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StoreProduct | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pTitleBn, setPTitleBn] = useState('');
  const [pType, setPType] = useState<StoreProductType>('framed_print');
  const [pPriceBdt, setPPriceBdt] = useState('3500');
  const [pPriceUsd, setPPriceUsd] = useState('');
  const [pStockQty, setPStockQty] = useState('15');
  const [pDescription, setPDescription] = useState('');
  const [pImageUrl, setPImageUrl] = useState('/images/hero-tea-garden.jpg');
  const [pSortOrder, setPSortOrder] = useState('0');
  const [pIsActive, setPIsActive] = useState(true);
  const [pVariants, setPVariants] = useState<StoreProductVariant[]>([
    { label: '12x18" Classic Frame', priceDeltaBdt: 0 },
  ]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<number | null>(null);

  // Orders filter state
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('all');
  const [expandedOrderId, setExpandedOrderId] = useState<number | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);

  // Coupon modal state
  const [couponModalOpen, setCouponModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<StoreCoupon | null>(null);
  const [cCode, setCCode] = useState('');
  const [cDescription, setCDescription] = useState('');
  const [cDiscountType, setCDiscountType] = useState<'percent' | 'fixed_bdt'>('percent');
  const [cDiscountValue, setCDiscountValue] = useState('10');
  const [cMinOrderBdt, setCMinOrderBdt] = useState('1000');
  const [cMaxUses, setCMaxUses] = useState('');
  const [cStartsAt, setCStartsAt] = useState('');
  const [cExpiresAt, setCExpiresAt] = useState('');
  const [cIsActive, setCIsActive] = useState(true);
  const [savingCoupon, setSavingCoupon] = useState(false);
  const [confirmDeleteCouponId, setConfirmDeleteCouponId] = useState<number | null>(null);

  // Gateway saving state
  const [savingGatewayKey, setSavingGatewayKey] = useState<string | null>(null);

  const flashBanner = useCallback((type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, oRes, cRes, gRes] = await Promise.all([
        authFetch('/api/admin/store/products'),
        authFetch('/api/admin/store/orders'),
        authFetch('/api/admin/store/coupons'),
        authFetch('/api/admin/store/payment-settings'),
      ]);
      const [pData, oData, cData, gData] = await Promise.all([
        pRes.json(),
        oRes.json(),
        cRes.json(),
        gRes.json(),
      ]);
      if (pRes.ok) setProducts(Array.isArray(pData.products) ? pData.products : []);
      if (oRes.ok) setOrders(Array.isArray(oData.orders) ? oData.orders : []);
      if (cRes.ok) setCoupons(Array.isArray(cData.coupons) ? cData.coupons : []);
      if (gRes.ok) setGateways(Array.isArray(gData.gateways) ? gData.gateways : []);
    } catch {
      flashBanner('error', 'Failed to load store workspace data.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, flashBanner]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  /* ---------------- PRODUCTS HANDLERS ---------------- */
  function openCreateProduct() {
    setEditingProduct(null);
    setPTitle('');
    setPTitleBn('');
    setPType('framed_print');
    setPPriceBdt('3500');
    setPPriceUsd('');
    setPStockQty('15');
    setPDescription('');
    setPImageUrl('/images/hero-tea-garden.jpg');
    setPSortOrder(String(products.length + 1));
    setPIsActive(true);
    setPVariants([
      { label: '12x18" Classic Frame', priceDeltaBdt: 0 },
      { label: '16x24" Gallery Frame', priceDeltaBdt: 2000 },
    ]);
    setProductModalOpen(true);
  }

  function openEditProduct(p: StoreProduct) {
    setEditingProduct(p);
    setPTitle(p.title);
    setPTitleBn(p.titleBn);
    setPType(p.productType);
    setPPriceBdt(String(p.priceBdt));
    setPPriceUsd(p.priceUsd !== null ? String(p.priceUsd) : '');
    setPStockQty(p.stockQty !== null ? String(p.stockQty) : '');
    setPDescription(p.description);
    setPImageUrl(p.imageUrl);
    setPSortOrder(String(p.sortOrder));
    setPIsActive(p.isActive);
    setPVariants(
      p.variants.length > 0 ? p.variants : [{ label: 'Standard Edition', priceDeltaBdt: 0 }]
    );
    setProductModalOpen(true);
  }

  async function handleUploadProductImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await authFetch('/api/admin/store/upload-image', {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        flashBanner('error', data.error || 'Image upload failed.');
      } else {
        setPImageUrl(data.imageUrl);
        flashBanner('success', 'Product image uploaded and optimized.');
      }
    } catch {
      flashBanner('error', 'Failed to upload product image.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  }

  async function handleSaveProduct(e: FormEvent) {
    e.preventDefault();
    setSavingProduct(true);
    try {
      const cleanedVariants = pVariants
        .map((v) => ({
          label: v.label.trim(),
          priceDeltaBdt: Math.max(0, Math.round(Number(v.priceDeltaBdt) || 0)),
        }))
        .filter((v) => v.label.length > 0);

      const payload = {
        title: pTitle.trim(),
        titleBn: pTitleBn.trim(),
        productType: pType,
        priceBdt: Math.max(0, Math.round(Number(pPriceBdt) || 0)),
        priceUsd: pPriceUsd.trim() === '' ? null : Number(pPriceUsd),
        stockQty:
          pType === 'digital_download' || pStockQty.trim() === ''
            ? null
            : Math.max(0, Math.round(Number(pStockQty) || 0)),
        description: pDescription.trim(),
        imageUrl: pImageUrl.trim(),
        sortOrder: Number(pSortOrder) || 0,
        isActive: pIsActive,
        variants:
          cleanedVariants.length > 0
            ? cleanedVariants
            : [{ label: 'Standard Edition', priceDeltaBdt: 0 }],
      };

      const res = editingProduct
        ? await authFetch(`/api/admin/store/products/${editingProduct.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await authFetch('/api/admin/store/products', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });

      const data = await res.json();
      if (!res.ok) {
        flashBanner('error', data.error || 'Failed to save product.');
        return;
      }

      setProductModalOpen(false);
      flashBanner(
        'success',
        editingProduct ? 'Store product updated.' : 'New store product created.'
      );
      await loadAll();
    } catch {
      flashBanner('error', 'Network error while saving product.');
    } finally {
      setSavingProduct(false);
    }
  }

  async function handleToggleProductActive(p: StoreProduct) {
    try {
      const res = await authFetch(`/api/admin/store/products/${p.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !p.isActive }),
      });
      if (!res.ok) {
        flashBanner('error', 'Unable to update product status.');
        return;
      }
      setProducts((prev) =>
        prev.map((item) => (item.id === p.id ? { ...item, isActive: !item.isActive } : item))
      );
    } catch {
      flashBanner('error', 'Network error updating product.');
    }
  }

  async function handleDeleteProduct(id: number) {
    try {
      const res = await authFetch(`/api/admin/store/products/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        flashBanner('error', 'Unable to delete product.');
        return;
      }
      setConfirmDeleteProductId(null);
      setProducts((prev) => prev.filter((p) => p.id !== id));
      flashBanner('success', 'Product deleted from store.');
    } catch {
      flashBanner('error', 'Network error deleting product.');
    }
  }

  /* ---------------- ORDERS HANDLERS ---------------- */
  async function handleUpdateOrder(
    orderId: number,
    updates: { orderStatus?: StoreOrderStatus; paymentStatus?: StorePaymentStatus }
  ) {
    setUpdatingOrderId(orderId);
    try {
      const res = await authFetch(`/api/admin/store/orders/${orderId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (!res.ok) {
        flashBanner('error', data.error || 'Failed to update order.');
        return;
      }
      if (data.order) {
        setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
        flashBanner('success', `Order ${data.order.orderCode} updated.`);
      }
    } catch {
      flashBanner('error', 'Network error updating order.');
    } finally {
      setUpdatingOrderId(null);
    }
  }

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.orderStatus !== orderStatusFilter) return false;
      if (paymentStatusFilter !== 'all' && o.paymentStatus !== paymentStatusFilter) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, orderStatusFilter, paymentStatusFilter]);

  const paidRevenueBdt = useMemo(
    () =>
      orders
        .filter((o) => o.paymentStatus === 'paid')
        .reduce((sum, o) => sum + o.totalBdt, 0),
    [orders]
  );

  /* ---------------- COUPONS HANDLERS ---------------- */
  function openCreateCoupon() {
    setEditingCoupon(null);
    setCCode('');
    setCDescription('');
    setCDiscountType('percent');
    setCDiscountValue('15');
    setCMinOrderBdt('1500');
    setCMaxUses('100');
    setCStartsAt('');
    setCExpiresAt('');
    setCIsActive(true);
    setCouponModalOpen(true);
  }

  function openEditCoupon(c: StoreCoupon) {
    setEditingCoupon(c);
    setCCode(c.code);
    setCDescription(c.description);
    setCDiscountType(c.discountType);
    setCDiscountValue(String(c.discountValue));
    setCMinOrderBdt(String(c.minOrderBdt));
    setCMaxUses(c.maxUses !== null ? String(c.maxUses) : '');
    setCStartsAt(toDatetimeLocalValue(c.startsAt));
    setCExpiresAt(toDatetimeLocalValue(c.expiresAt));
    setCIsActive(c.isActive);
    setCouponModalOpen(true);
  }

  async function handleSaveCoupon(e: FormEvent) {
    e.preventDefault();
    setSavingCoupon(true);
    try {
      const payload = {
        code: cCode.trim().toUpperCase(),
        description: cDescription.trim(),
        discountType: cDiscountType,
        discountValue: Number(cDiscountValue) || 0,
        minOrderBdt: Math.max(0, Math.round(Number(cMinOrderBdt) || 0)),
        maxUses: cMaxUses.trim() === '' ? null : Math.max(1, Math.round(Number(cMaxUses))),
        startsAt: cStartsAt.trim() === '' ? null : cStartsAt.trim(),
        expiresAt: cExpiresAt.trim() === '' ? null : cExpiresAt.trim(),
        isActive: cIsActive,
      };

      const res = editingCoupon
        ? await authFetch(`/api/admin/store/coupons/${editingCoupon.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await authFetch('/api/admin/store/coupons', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) {
        flashBanner('error', data.error || 'Failed to save coupon.');
        return;
      }

      setCouponModalOpen(false);
      flashBanner('success', editingCoupon ? 'Coupon updated.' : 'Coupon created.');
      await loadAll();
    } catch {
      flashBanner('error', 'Network error while saving coupon.');
    } finally {
      setSavingCoupon(false);
    }
  }

  async function handleDeleteCoupon(id: number) {
    try {
      const res = await authFetch(`/api/admin/store/coupons/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        flashBanner('error', 'Failed to delete coupon.');
        return;
      }
      setConfirmDeleteCouponId(null);
      setCoupons((prev) => prev.filter((c) => c.id !== id));
      flashBanner('success', 'Coupon removed.');
    } catch {
      flashBanner('error', 'Network error deleting coupon.');
    }
  }

  /* ---------------- PAYMENT GATEWAY HANDLERS ---------------- */
  async function handleToggleGateway(
    gw: AdminPaymentGateway,
    updates: { isEnabled?: boolean; isSandbox?: boolean }
  ) {
    setSavingGatewayKey(gw.gatewayKey);
    try {
      const res = await authFetch('/api/admin/store/payment-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gatewayKey: gw.gatewayKey,
          isEnabled: updates.isEnabled ?? gw.isEnabled,
          isSandbox: updates.isSandbox ?? gw.isSandbox,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        flashBanner('error', data.error || 'Failed to update gateway.');
        return;
      }
      if (data.gateway) {
        setGateways((prev) =>
          prev.map((item) =>
            item.gatewayKey === gw.gatewayKey ? { ...item, ...data.gateway } : item
          )
        );
        flashBanner('success', `${gw.displayName} settings saved.`);
      }
    } catch {
      flashBanner('error', 'Network error updating payment gateway.');
    } finally {
      setSavingGatewayKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-[#A97A1D] font-semibold">
            E-Commerce &amp; Payments
          </p>
          <h1 className="font-serif-en text-3xl text-[#141414] mt-1">Store &amp; Orders</h1>
          <p className="text-sm text-[#5F5F5A] mt-1">
            Manage framed prints, canvases, digital editions, orders, promo codes, and payment
            gateways.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/store"
            className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#E3E3DD] bg-white text-xs uppercase tracking-[0.14em] text-[#141414] hover:border-[#A97A1D] transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Public Store
          </Link>
          {activeTab === 'products' && (
            <button
              type="button"
              onClick={openCreateProduct}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Product
            </button>
          )}
          {activeTab === 'coupons' && (
            <button
              type="button"
              onClick={openCreateCoupon}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Coupon
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`px-4 py-3 border text-sm flex items-center justify-between ${
            banner.type === 'success'
              ? 'bg-white border-[#A97A1D]/50 text-[#141414]'
              : 'bg-red-50 border-red-300 text-red-800'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline ml-4 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4 Tabs */}
      <div className="border-b border-[#E3E3DD] flex flex-wrap gap-6">
        {(
          [
            { key: 'products', label: 'Products', icon: Package, count: products.length },
            { key: 'orders', label: 'Orders', icon: ShoppingBag, count: orders.length },
            {
              key: 'coupons',
              label: 'Coupons & Promo Codes',
              icon: Tag,
              count: coupons.length,
            },
            {
              key: 'gateways',
              label: 'Payment Gateways',
              icon: CreditCard,
              count: gateways.filter((g) => g.isEnabled).length,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`pb-3.5 inline-flex items-center gap-2 text-xs uppercase tracking-[0.16em] border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#A97A1D] text-[#141414] font-semibold'
                  : 'border-transparent text-[#5F5F5A] hover:text-[#141414]'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
              <span className="text-[11px] text-[#5F5F5A] tabular-nums">({tab.count})</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="bg-white border border-[#E3E3DD] p-12 text-center text-sm text-[#5F5F5A]">
          Loading store workspace...
        </div>
      ) : (
        <>
          {/* ================= TAB 1: PRODUCTS ================= */}
          {activeTab === 'products' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E3E3DD] p-4">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                    Catalog Editions
                  </p>
                  <p className="font-serif-en text-2xl text-[#141414] mt-1 tabular-nums">
                    {products.length}
                  </p>
                </div>
                <div className="bg-white border border-[#E3E3DD] p-4">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                    Active in Store
                  </p>
                  <p className="font-serif-en text-2xl text-[#141414] mt-1 tabular-nums">
                    {products.filter((p) => p.isActive).length}
                  </p>
                </div>
                <div className="bg-white border border-[#E3E3DD] p-4">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                    Digital Downloads
                  </p>
                  <p className="font-serif-en text-2xl text-[#141414] mt-1 tabular-nums">
                    {products.filter((p) => p.productType === 'digital_download').length}
                  </p>
                </div>
                <div className="bg-white border border-[#E3E3DD] p-4">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                    Low Stock (&le; 5)
                  </p>
                  <p className="font-serif-en text-2xl text-[#A97A1D] mt-1 tabular-nums">
                    {products.filter((p) => p.stockQty !== null && p.stockQty <= 5).length}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
                {products.length === 0 ? (
                  <div className="p-10 text-center text-sm text-[#5F5F5A]">
                    No products found. Click &ldquo;Add Product&rdquo; to publish your first
                    edition.
                  </div>
                ) : (
                  products.map((product) => (
                    <div
                      key={product.id}
                      className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="w-20 h-16 bg-[#101010] border border-[#E3E3DD] shrink-0 overflow-hidden">
                          <ResilientImage
                            src={product.imageUrl}
                            alt={product.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.14em]">
                            <span className="text-[#A97A1D] font-semibold">
                              {PRODUCT_TYPES.find((t) => t.value === product.productType)?.label ||
                                product.productType}
                            </span>
                            <span className="text-[#E3E3DD]">·</span>
                            <span className="text-[#5F5F5A] tabular-nums">
                              {product.variants.length}{' '}
                              {product.variants.length === 1 ? 'variant' : 'variants'}
                            </span>
                            <span className="text-[#E3E3DD]">·</span>
                            <span className="text-[#5F5F5A] tabular-nums">
                              {product.stockQty === null
                                ? 'Unlimited'
                                : `Stock: ${product.stockQty}`}
                            </span>
                          </div>
                          <h3 className="font-serif-en text-lg text-[#141414] mt-0.5">
                            {product.title}
                          </h3>
                          {product.titleBn && (
                            <p className="font-bn text-xs text-[#5F5F5A]">{product.titleBn}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 shrink-0">
                        <div className="text-right tabular-nums">
                          <p className="font-semibold text-sm text-[#141414]">
                            {formatBdtAmount(product.priceBdt)}
                          </p>
                          {product.priceUsd !== null && (
                            <p className="text-xs text-[#5F5F5A]">${product.priceUsd} USD</p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleProductActive(product)}
                          className={`px-3 py-1.5 text-[11px] uppercase tracking-[0.14em] border cursor-pointer transition-colors ${
                            product.isActive
                              ? 'border-[#A97A1D] text-[#A97A1D] bg-[#F6F6F3]'
                              : 'border-[#E3E3DD] text-[#5F5F5A]'
                          }`}
                        >
                          {product.isActive ? 'Active' : 'Hidden'}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditProduct(product)}
                          className="p-2 border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                          aria-label={`Edit ${product.title}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>

                        {confirmDeleteProductId === product.id ? (
                          <div className="flex items-center gap-1.5 text-xs">
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(product.id)}
                              className="px-2.5 py-1.5 bg-red-700 text-white cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteProductId(null)}
                              className="px-2 py-1.5 border border-[#E3E3DD] text-[#5F5F5A] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProductId(product.id)}
                            className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:border-red-400 hover:text-red-700 cursor-pointer"
                            aria-label={`Delete ${product.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 2: ORDERS ================= */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#E3E3DD] p-4">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                    Total Orders
                  </p>
                  <p className="font-serif-en text-2xl text-[#141414] mt-1 tabular-nums">
                    {orders.length}
                  </p>
                </div>
                <div className="bg-white border border-[#E3E3DD] p-4">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                    Paid Revenue
                  </p>
                  <p className="font-serif-en text-2xl text-[#A97A1D] mt-1 tabular-nums">
                    {formatBdtAmount(paidRevenueBdt)}
                  </p>
                </div>
                <div className="bg-white border border-[#E3E3DD] p-4">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                    Awaiting Payment
                  </p>
                  <p className="font-serif-en text-2xl text-[#141414] mt-1 tabular-nums">
                    {orders.filter((o) => o.paymentStatus === 'pending').length}
                  </p>
                </div>
                <div className="bg-white border border-[#E3E3DD] p-4">
                  <p className="text-[11px] uppercase tracking-[0.16em] text-[#5F5F5A]">
                    Delivered
                  </p>
                  <p className="font-serif-en text-2xl text-[#141414] mt-1 tabular-nums">
                    {orders.filter((o) => o.orderStatus === 'Delivered').length}
                  </p>
                </div>
              </div>

              {/* Filter Controls */}
              <div className="bg-white border border-[#E3E3DD] p-4 flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#5F5F5A] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search by order code, customer name, phone, or email..."
                    className="w-full border border-[#E3E3DD] pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <select
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                  className="border border-[#E3E3DD] px-3 py-2 text-xs uppercase tracking-wider bg-white"
                >
                  <option value="all">All Order Statuses</option>
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <select
                  value={paymentStatusFilter}
                  onChange={(e) => setPaymentStatusFilter(e.target.value)}
                  className="border border-[#E3E3DD] px-3 py-2 text-xs uppercase tracking-wider bg-white"
                >
                  <option value="all">All Payment Statuses</option>
                  {PAYMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              {/* Orders Table / Expandable Cards */}
              <div className="bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
                {filteredOrders.length === 0 ? (
                  <div className="p-10 text-center text-sm text-[#5F5F5A]">
                    No store orders match the current filters.
                  </div>
                ) : (
                  filteredOrders.map((order) => {
                    const expanded = expandedOrderId === order.id;
                    const busy = updatingOrderId === order.id;
                    return (
                      <div key={order.id} className="p-5 space-y-4">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2.5 text-xs">
                              <span className="font-semibold tracking-wider text-[#141414] tabular-nums">
                                {order.orderCode}
                              </span>
                              <span className="text-[#E3E3DD]">·</span>
                              <span className="uppercase text-[#A97A1D] font-medium">
                                {order.paymentMethod}
                              </span>
                              {order.couponCode && (
                                <>
                                  <span className="text-[#E3E3DD]">·</span>
                                  <span className="text-[#5F5F5A]">
                                    Coupon: <strong>{order.couponCode}</strong>
                                  </span>
                                </>
                              )}
                            </div>
                            <p className="text-sm font-medium text-[#141414]">
                              {order.customerName}{' '}
                              <span className="text-xs font-normal text-[#5F5F5A] tabular-nums">
                                · {order.customerPhone}
                              </span>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <div className="text-right tabular-nums mr-2">
                              <p className="font-semibold text-sm text-[#141414]">
                                {formatBdtAmount(order.totalBdt)}
                              </p>
                              <p className="text-[11px] text-[#5F5F5A]">
                                {order.items.length}{' '}
                                {order.items.length === 1 ? 'item' : 'items'}
                              </p>
                            </div>

                            <select
                              aria-label={`Order status for ${order.orderCode}`}
                              disabled={busy}
                              value={order.orderStatus}
                              onChange={(e) =>
                                handleUpdateOrder(order.id, {
                                  orderStatus: e.target.value as StoreOrderStatus,
                                })
                              }
                              className="border border-[#E3E3DD] px-2.5 py-1.5 text-xs bg-[#F6F6F3] focus:outline-none focus:border-[#A97A1D]"
                            >
                              {ORDER_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  Order: {st}
                                </option>
                              ))}
                            </select>

                            <select
                              aria-label={`Payment status for ${order.orderCode}`}
                              disabled={busy}
                              value={order.paymentStatus}
                              onChange={(e) =>
                                handleUpdateOrder(order.id, {
                                  paymentStatus: e.target.value as StorePaymentStatus,
                                })
                              }
                              className={`border px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#A97A1D] ${
                                order.paymentStatus === 'paid'
                                  ? 'border-[#A97A1D] bg-[#101010] text-[#E9B949]'
                                  : 'border-[#E3E3DD] bg-white text-[#141414]'
                              }`}
                            >
                              {PAYMENT_STATUSES.map((st) => (
                                <option
                                  key={st}
                                  value={st}
                                  className="bg-white text-[#141414]"
                                >
                                  Pay: {st.toUpperCase()}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOrderId(expanded ? null : order.id)
                              }
                              className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:text-[#141414] cursor-pointer"
                              aria-label="Toggle order details"
                            >
                              {expanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        {expanded && (
                          <div className="pt-4 border-t border-[#E3E3DD] bg-[#F6F6F3] p-4 space-y-4 text-xs">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                              <div>
                                <p className="uppercase tracking-[0.14em] text-[#5F5F5A]">
                                  Customer Contact
                                </p>
                                <p className="text-[#141414] font-medium mt-1">
                                  {order.customerName}
                                </p>
                                <p className="text-[#5F5F5A]">{order.customerEmail || '—'}</p>
                                <p className="text-[#5F5F5A] tabular-nums">
                                  {order.customerPhone}
                                </p>
                              </div>
                              <div>
                                <p className="uppercase tracking-[0.14em] text-[#5F5F5A]">
                                  Shipping / Delivery
                                </p>
                                <p className="text-[#141414] mt-1 leading-relaxed">
                                  {order.shippingAddress || 'Digital Delivery'}
                                </p>
                              </div>
                              <div>
                                <p className="uppercase tracking-[0.14em] text-[#5F5F5A]">
                                  Gateway Reference
                                </p>
                                <p className="text-[#141414] mt-1 break-all tabular-nums">
                                  {order.gatewayTxId || '—'}
                                </p>
                                <Link
                                  to={`/order/${encodeURIComponent(order.orderCode)}${
                                    order.accessToken
                                      ? `?token=${encodeURIComponent(order.accessToken)}`
                                      : ''
                                  }`}
                                  className="inline-flex items-center gap-1 text-[#A97A1D] hover:underline mt-1.5"
                                >
                                  Open Customer Receipt Page
                                  <ExternalLink className="w-3 h-3" />
                                </Link>
                              </div>
                            </div>

                            <div className="bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
                              {order.items.map((it) => (
                                <div
                                  key={it.id}
                                  className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                                >
                                  <div>
                                    <span className="font-medium text-[#141414]">{it.title}</span>
                                    <span className="text-[#5F5F5A] ml-2">
                                      ({it.variantLabel}) × {it.quantity}
                                    </span>
                                  </div>
                                  <span className="tabular-nums font-medium text-[#141414]">
                                    {formatBdtAmount(it.lineTotalBdt)}
                                  </span>
                                </div>
                              ))}
                            </div>

                            <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 text-[#5F5F5A] tabular-nums">
                              <span>Subtotal: {formatBdtAmount(order.subtotalBdt)}</span>
                              {order.discountBdt > 0 && (
                                <span className="text-[#A97A1D]">
                                  Discount: -{formatBdtAmount(order.discountBdt)}
                                </span>
                              )}
                              <span>Shipping: {formatBdtAmount(order.shippingBdt)}</span>
                              <span className="font-semibold text-[#141414]">
                                Total: {formatBdtAmount(order.totalBdt)}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 3: COUPONS ================= */}
          {activeTab === 'coupons' && (
            <div className="bg-white border border-[#E3E3DD] divide-y divide-[#E3E3DD]">
              {coupons.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#5F5F5A]">
                  No promo codes yet. Create your first seasonal wedding or store discount code.
                </div>
              ) : (
                coupons.map((coupon) => (
                  <div
                    key={coupon.id}
                    className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-mono text-sm font-semibold tracking-wider text-[#141414] bg-[#F6F6F3] border border-[#E3E3DD] px-2.5 py-0.5">
                          {coupon.code}
                        </span>
                        <span className="text-xs font-semibold text-[#A97A1D] tabular-nums">
                          {coupon.discountType === 'percent'
                            ? `${coupon.discountValue}% OFF`
                            : `${formatBdtAmount(coupon.discountValue)} OFF`}
                        </span>
                        <span className="text-xs text-[#5F5F5A]">
                          {coupon.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      {coupon.description && (
                        <p className="text-sm text-[#5F5F5A]">{coupon.description}</p>
                      )}
                      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#5F5F5A] tabular-nums">
                        <span>Min Order: {formatBdtAmount(coupon.minOrderBdt)}</span>
                        <span>
                          Used: {coupon.usedCount} /{' '}
                          {coupon.maxUses !== null ? coupon.maxUses : 'Unlimited'}
                        </span>
                        {coupon.expiresAt && <span>Expires: {coupon.expiresAt}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditCoupon(coupon)}
                        className="p-2 border border-[#E3E3DD] text-[#141414] hover:border-[#A97A1D] hover:text-[#A97A1D] cursor-pointer"
                        aria-label={`Edit ${coupon.code}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      {confirmDeleteCouponId === coupon.id ? (
                        <div className="flex items-center gap-1.5 text-xs">
                          <button
                            type="button"
                            onClick={() => handleDeleteCoupon(coupon.id)}
                            className="px-2.5 py-1.5 bg-red-700 text-white cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCouponId(null)}
                            className="px-2 py-1.5 border border-[#E3E3DD] text-[#5F5F5A] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCouponId(coupon.id)}
                          className="p-2 border border-[#E3E3DD] text-[#5F5F5A] hover:border-red-400 hover:text-red-700 cursor-pointer"
                          aria-label={`Delete ${coupon.code}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* ================= TAB 4: PAYMENT GATEWAYS ================= */}
          {activeTab === 'gateways' && (
            <div className="space-y-5">
              <div className="bg-[#101010] text-white p-5 border border-white/10 flex items-start gap-3.5">
                <KeyRound className="w-5 h-5 text-[#E9B949] shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed text-white/80 space-y-1">
                  <p className="text-sm font-medium text-white">
                    Environment-Secured Merchant Credentials (Hostinger Ready)
                  </p>
                  <p>
                    API keys and merchant secrets are read exclusively from server environment
                    variables (<code className="text-[#E9B949]">.env</code> on Hostinger) and are
                    never stored in the database or sent to the browser. Gateways without keys
                    automatically operate in safe <strong>Sandbox Preview</strong> mode.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {gateways.map((gw) => {
                  const busy = savingGatewayKey === gw.gatewayKey;
                  return (
                    <div
                      key={gw.gatewayKey}
                      className="bg-white border border-[#E3E3DD] p-6 flex flex-col justify-between gap-5"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-[11px] uppercase tracking-[0.18em] text-[#A97A1D] font-semibold">
                              {gw.region === 'bangladesh'
                                ? 'Bangladesh (BDT)'
                                : 'International (USD)'}
                            </p>
                            <h3 className="font-serif-en text-xl text-[#141414] mt-0.5">
                              {gw.displayName}
                            </h3>
                          </div>
                          <span
                            className={`text-[11px] uppercase tracking-[0.14em] px-2.5 py-1 border ${
                              gw.effectiveMode === 'live'
                                ? 'border-[#A97A1D] bg-[#101010] text-[#E9B949]'
                                : 'border-[#E3E3DD] bg-[#F6F6F3] text-[#5F5F5A]'
                            }`}
                          >
                            {gw.effectiveMode === 'live' ? 'Live Mode' : 'Sandbox Preview'}
                          </span>
                        </div>

                        <div className="text-xs flex items-center gap-2">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              gw.hasEnvCredentials ? 'text-emerald-700' : 'text-[#A97A1D]'
                            }`}
                          />
                          <span className="text-[#141414]">
                            {gw.hasEnvCredentials
                              ? 'Configured via .env'
                              : 'Sandbox Preview — Add keys on Hostinger'}
                          </span>
                        </div>

                        <div className="pt-1">
                          <p className="text-[11px] uppercase tracking-[0.14em] text-[#5F5F5A] mb-1.5">
                            Required .env Variables
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {gw.requiredEnvVars.map((envName) => (
                              <code
                                key={envName}
                                className="text-[11px] bg-[#F6F6F3] border border-[#E3E3DD] px-2 py-0.5 text-[#141414]"
                              >
                                {envName}
                              </code>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="pt-4 border-t border-[#E3E3DD] flex items-center justify-between gap-4 text-xs">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={gw.isEnabled}
                            onChange={(e) =>
                              handleToggleGateway(gw, { isEnabled: e.target.checked })
                            }
                            className="accent-[#101010] w-4 h-4"
                          />
                          <span className="font-medium text-[#141414]">Enabled at Checkout</span>
                        </label>

                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={gw.isSandbox}
                            onChange={(e) =>
                              handleToggleGateway(gw, { isSandbox: e.target.checked })
                            }
                            className="accent-[#A97A1D] w-4 h-4"
                          />
                          <span className="text-[#5F5F5A]">Force Sandbox</span>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* ================= PRODUCT CREATE / EDIT MODAL ================= */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E3E3DD] w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 bg-[#101010] text-white flex items-center justify-between">
              <h2 className="font-serif-en text-xl">
                {editingProduct ? 'Edit Store Edition' : 'Create Store Edition'}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="text-white/75 hover:text-[#E9B949] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-6 space-y-5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Title (English) *
                  </label>
                  <input
                    type="text"
                    required
                    value={pTitle}
                    onChange={(e) => setPTitle(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Title (Bengali)
                  </label>
                  <input
                    type="text"
                    value={pTitleBn}
                    onChange={(e) => setPTitleBn(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 font-bn focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Product Type
                  </label>
                  <select
                    value={pType}
                    onChange={(e) => setPType(e.target.value as StoreProductType)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 bg-white focus:outline-none focus:border-[#A97A1D]"
                  >
                    {PRODUCT_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Base Price (BDT) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={pPriceBdt}
                    onChange={(e) => setPPriceBdt(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 tabular-nums focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Stock Qty {pType === 'digital_download' ? '(Unlimited)' : ''}
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={pType === 'digital_download'}
                    placeholder="Blank = unlimited"
                    value={pType === 'digital_download' ? '' : pStockQty}
                    onChange={(e) => setPStockQty(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 tabular-nums disabled:bg-[#F6F6F3] focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Optional USD Price
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Auto-estimated if blank"
                    value={pPriceUsd}
                    onChange={(e) => setPPriceUsd(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 tabular-nums focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Sort Order
                  </label>
                  <input
                    type="number"
                    value={pSortOrder}
                    onChange={(e) => setPSortOrder(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 tabular-nums focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={pDescription}
                  onChange={(e) => setPDescription(e.target.value)}
                  className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                />
              </div>

              {/* Product Image Upload + URL */}
              <div className="space-y-2 border border-[#E3E3DD] p-4 bg-[#F6F6F3]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs uppercase tracking-[0.14em] text-[#5F5F5A] inline-flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-[#A97A1D]" />
                    Product Artwork Image
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#101010] text-white text-xs uppercase tracking-wider cursor-pointer hover:bg-[#A97A1D] transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingImage ? 'Uploading...' : 'Upload Image'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleUploadProductImage}
                      className="hidden"
                    />
                  </label>
                </div>

                <input
                  type="text"
                  value={pImageUrl}
                  onChange={(e) => setPImageUrl(e.target.value)}
                  placeholder="/uploads/... or /images/..."
                  className="w-full bg-white border border-[#E3E3DD] px-3 py-2 text-xs focus:outline-none focus:border-[#A97A1D]"
                />

                <div className="flex flex-wrap gap-2 pt-1">
                  {STUDIO_IMAGE_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setPImageUrl(preset.url)}
                      className="text-[11px] px-2 py-1 bg-white border border-[#E3E3DD] hover:border-[#A97A1D] cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Variants Builder */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs uppercase tracking-[0.14em] text-[#5F5F5A]">
                    Size / Edition Variants
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setPVariants((prev) => [...prev, { label: '', priceDeltaBdt: 0 }])
                    }
                    className="text-xs text-[#A97A1D] hover:underline cursor-pointer"
                  >
                    + Add Variant
                  </button>
                </div>

                <div className="space-y-2">
                  {pVariants.map((v, idx) => (
                    <div key={idx} className="flex gap-2">
                      <input
                        type="text"
                        placeholder='e.g. 16x24" Matte Black Frame'
                        value={v.label}
                        onChange={(e) =>
                          setPVariants((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, label: e.target.value } : item
                            )
                          )
                        }
                        className="flex-1 border border-[#E3E3DD] px-3 py-2 text-xs focus:outline-none focus:border-[#A97A1D]"
                      />
                      <input
                        type="number"
                        min="0"
                        placeholder="+ BDT delta"
                        value={v.priceDeltaBdt}
                        onChange={(e) =>
                          setPVariants((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, priceDeltaBdt: Number(e.target.value) || 0 }
                                : item
                            )
                          )
                        }
                        className="w-32 border border-[#E3E3DD] px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-[#A97A1D]"
                      />
                      {pVariants.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPVariants((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="px-2.5 border border-[#E3E3DD] text-[#5F5F5A] hover:text-red-700 cursor-pointer"
                          aria-label="Remove variant"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={pIsActive}
                  onChange={(e) => setPIsActive(e.target.checked)}
                  className="accent-[#101010] w-4 h-4"
                />
                <span>Visible &amp; purchasable on public Store</span>
              </label>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="px-5 py-2.5 border border-[#E3E3DD] text-xs uppercase tracking-[0.16em] text-[#5F5F5A] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="px-6 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] disabled:opacity-50 cursor-pointer"
                >
                  {savingProduct ? 'Saving...' : editingProduct ? 'Save Changes' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= COUPON CREATE / EDIT MODAL ================= */}
      {couponModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E3E3DD] w-full max-w-lg">
            <div className="px-6 py-4 bg-[#101010] text-white flex items-center justify-between">
              <h2 className="font-serif-en text-xl">
                {editingCoupon ? `Edit Coupon: ${editingCoupon.code}` : 'Create Promo Coupon'}
              </h2>
              <button
                type="button"
                onClick={() => setCouponModalOpen(false)}
                className="text-white/75 hover:text-[#E9B949] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCoupon} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Coupon Code *
                </label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingCoupon)}
                  value={cCode}
                  onChange={(e) => setCCode(e.target.value.toUpperCase())}
                  placeholder="e.g. WINTER20"
                  className="w-full border border-[#E3E3DD] px-3 py-2 font-mono uppercase disabled:bg-[#F6F6F3] focus:outline-none focus:border-[#A97A1D]"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={cDescription}
                  onChange={(e) => setCDescription(e.target.value)}
                  placeholder="e.g. Winter wedding prints special discount"
                  className="w-full border border-[#E3E3DD] px-3 py-2 focus:outline-none focus:border-[#A97A1D]"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Discount Type
                  </label>
                  <select
                    value={cDiscountType}
                    onChange={(e) =>
                      setCDiscountType(e.target.value as 'percent' | 'fixed_bdt')
                    }
                    className="w-full border border-[#E3E3DD] px-3 py-2 bg-white focus:outline-none focus:border-[#A97A1D]"
                  >
                    <option value="percent">Percentage (%)</option>
                    <option value="fixed_bdt">Fixed Amount (BDT)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Value *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={cDiscountType === 'percent' ? 100 : undefined}
                    required
                    value={cDiscountValue}
                    onChange={(e) => setCDiscountValue(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 tabular-nums focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Min Order (BDT)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={cMinOrderBdt}
                    onChange={(e) => setCMinOrderBdt(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 tabular-nums focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Max Uses
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Blank = unlimited"
                    value={cMaxUses}
                    onChange={(e) => setCMaxUses(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 tabular-nums focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Starts At (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={cStartsAt}
                    onChange={(e) => setCStartsAt(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-xs focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-[0.14em] text-[#5F5F5A] mb-1">
                    Expires At (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={cExpiresAt}
                    onChange={(e) => setCExpiresAt(e.target.value)}
                    className="w-full border border-[#E3E3DD] px-3 py-2 text-xs focus:outline-none focus:border-[#A97A1D]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={cIsActive}
                  onChange={(e) => setCIsActive(e.target.checked)}
                  className="accent-[#101010] w-4 h-4"
                />
                <span>Coupon Active</span>
              </label>

              <div className="flex justify-end gap-3 pt-4 border-t border-[#E3E3DD]">
                <button
                  type="button"
                  onClick={() => setCouponModalOpen(false)}
                  className="px-5 py-2.5 border border-[#E3E3DD] text-xs uppercase tracking-[0.16em] text-[#5F5F5A] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCoupon}
                  className="px-6 py-2.5 bg-[#101010] text-white text-xs uppercase tracking-[0.16em] hover:bg-[#A97A1D] disabled:opacity-50 cursor-pointer"
                >
                  {savingCoupon ? 'Saving...' : editingCoupon ? 'Save Coupon' : 'Create Coupon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
