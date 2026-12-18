import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { StoreProductType } from '../types/cms';

export const STORE_FLAT_SHIPPING_BDT = 250;
export const STORE_FREE_SHIPPING_THRESHOLD_BDT = 10000;
export const STORE_BDT_TO_USD_RATE = 120;

const CART_STORAGE_KEY = 'pk_store_cart_v1';

export interface CartItem {
  key: string; // `${productId}::${variantLabel}`
  productId: number;
  slug: string;
  title: string;
  titleBn: string;
  productType: StoreProductType;
  imageUrl: string;
  variantLabel: string;
  unitPriceBdt: number;
  quantity: number;
}

export interface AppliedCouponState {
  code: string;
  description: string;
  discountType: 'percent' | 'fixed_bdt';
  discountValue: number;
  discountBdt: number;
}

export type StoreCurrency = 'BDT' | 'USD';

interface CartContextValue {
  items: CartItem[];
  itemCount: number;
  subtotalBdt: number;
  discountBdt: number;
  shippingBdt: number;
  totalBdt: number;
  hasPhysicalItems: boolean;
  currency: StoreCurrency;
  setCurrency: (c: StoreCurrency) => void;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  appliedCoupon: AppliedCouponState | null;
  setAppliedCoupon: (coupon: AppliedCouponState | null) => void;
  addToCart: (item: Omit<CartItem, 'key' | 'quantity'>, quantity?: number) => void;
  updateQuantity: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  formatPrice: (bdt: number) => string;
  formatBdtOnly: (bdt: number) => string;
}

const CartContext = createContext<CartContextValue | null>(null);

function loadStoredCart(): CartItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          typeof item.productId === 'number' &&
          typeof item.title === 'string' &&
          typeof item.unitPriceBdt === 'number' &&
          typeof item.quantity === 'number' &&
          item.quantity > 0
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}

export function formatBdtAmount(bdt: number): string {
  return `৳${Math.max(0, Math.round(bdt)).toLocaleString('en-IN')}`;
}

export function formatUsdEstimate(bdt: number): string {
  const usd = Math.max(0, bdt) / STORE_BDT_TO_USD_RATE;
  return `$${usd.toFixed(2)} USD`;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => loadStoredCart());
  const [currency, setCurrency] = useState<StoreCurrency>('BDT');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCouponState | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }, [items]);

  const subtotalBdt = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPriceBdt * item.quantity, 0),
    [items]
  );

  // Recalculate discount whenever cart subtotal changes while a coupon is applied
  const discountBdt = useMemo(() => {
    if (!appliedCoupon || subtotalBdt <= 0) return 0;
    if (appliedCoupon.discountType === 'percent') {
      return Math.round((subtotalBdt * Math.min(100, appliedCoupon.discountValue)) / 100);
    }
    return Math.min(subtotalBdt, Math.round(appliedCoupon.discountValue));
  }, [appliedCoupon, subtotalBdt]);

  const hasPhysicalItems = useMemo(
    () => items.some((i) => i.productType !== 'digital_download'),
    [items]
  );

  const shippingBdt = useMemo(() => {
    if (items.length === 0 || !hasPhysicalItems) return 0;
    const afterDiscount = Math.max(0, subtotalBdt - discountBdt);
    return afterDiscount >= STORE_FREE_SHIPPING_THRESHOLD_BDT ? 0 : STORE_FLAT_SHIPPING_BDT;
  }, [items.length, hasPhysicalItems, subtotalBdt, discountBdt]);

  const totalBdt = useMemo(
    () => Math.max(0, subtotalBdt - discountBdt) + shippingBdt,
    [subtotalBdt, discountBdt, shippingBdt]
  );

  const itemCount = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items]
  );

  const addToCart = useCallback(
    (incoming: Omit<CartItem, 'key' | 'quantity'>, quantity = 1) => {
      const safeQty = Math.max(1, Math.min(25, Math.round(quantity)));
      const key = `${incoming.productId}::${incoming.variantLabel}`;
      setItems((prev) => {
        const existing = prev.find((i) => i.key === key);
        if (existing) {
          return prev.map((i) =>
            i.key === key
              ? {
                  ...i,
                  unitPriceBdt: incoming.unitPriceBdt,
                  quantity: Math.min(25, i.quantity + safeQty),
                }
              : i
          );
        }
        return [...prev, { ...incoming, key, quantity: safeQty }];
      });
    },
    []
  );

  const updateQuantity = useCallback((key: string, quantity: number) => {
    if (quantity <= 0) {
      setItems((prev) => prev.filter((i) => i.key !== key));
      return;
    }
    const safeQty = Math.min(25, Math.round(quantity));
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, quantity: safeQty } : i)));
  }, []);

  const removeItem = useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setAppliedCoupon(null);
  }, []);

  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const formatPrice = useCallback(
    (bdt: number) => {
      if (currency === 'USD') {
        return `~${formatUsdEstimate(bdt)}`;
      }
      return formatBdtAmount(bdt);
    },
    [currency]
  );

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      itemCount,
      subtotalBdt,
      discountBdt,
      shippingBdt,
      totalBdt,
      hasPhysicalItems,
      currency,
      setCurrency,
      drawerOpen,
      openDrawer,
      closeDrawer,
      appliedCoupon,
      setAppliedCoupon,
      addToCart,
      updateQuantity,
      removeItem,
      clearCart,
      formatPrice,
      formatBdtOnly: formatBdtAmount,
    }),
    [
      items,
      itemCount,
      subtotalBdt,
      discountBdt,
      shippingBdt,
      totalBdt,
      hasPhysicalItems,
      currency,
      drawerOpen,
      openDrawer,
      closeDrawer,
      appliedCoupon,
      addToCart,
      updateQuantity,
      removeItem,
      clearCart,
      formatPrice,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider.');
  }
  return ctx;
}
