import { Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  formatBdtAmount,
  STORE_FREE_SHIPPING_THRESHOLD_BDT,
  useCart,
} from '../context/CartContext';
import { formatCount } from '../utils/formatCount';
import { ResilientImage } from './ResilientImage';

export function CartDrawer() {
  const {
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
    closeDrawer,
    appliedCoupon,
    setAppliedCoupon,
    updateQuantity,
    removeItem,
    formatPrice,
  } = useCart();

  const navigate = useNavigate();
  const [couponInput, setCouponInput] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && drawerOpen) closeDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, closeDrawer]);

  async function handleApplyCoupon(e: FormEvent) {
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
        setCouponError(data.error || 'Coupon code could not be applied.');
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
      setCouponError('Unable to verify coupon right now.');
    } finally {
      setCouponLoading(false);
    }
  }

  function handleCheckout() {
    closeDrawer();
    navigate('/checkout');
  }

  return (
    <div
      className={`fixed inset-0 z-50 transition-opacity duration-200 ${
        drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
      aria-hidden={!drawerOpen}
    >
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-[2px]"
        onClick={closeDrawer}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        className={`absolute top-0 right-0 h-full w-full max-w-[420px] bg-white text-[#141414] border-l border-[#E3E3DD] flex flex-col transition-transform duration-200 ease-out ${
          drawerOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="px-6 py-5 bg-[#101010] text-white border-b border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <ShoppingBag className="w-5 h-5 text-[#E9B949]" strokeWidth={1.75} />
            <div>
              <h2 className="font-serif-en text-lg tracking-wide">Your Cart</h2>
              <p className="text-[11px] uppercase tracking-[0.16em] text-white/60 tabular-nums">
                {formatCount(itemCount, 'Item')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* BDT / USD Currency Display Toggle */}
            <div className="inline-flex border border-white/20 text-[11px] tracking-wider">
              <button
                type="button"
                onClick={() => setCurrency('BDT')}
                className={`px-2 py-1 transition-colors cursor-pointer ${
                  currency === 'BDT'
                    ? 'bg-[#E9B949] text-black font-semibold'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                BDT
              </button>
              <button
                type="button"
                onClick={() => setCurrency('USD')}
                className={`px-2 py-1 transition-colors cursor-pointer ${
                  currency === 'USD'
                    ? 'bg-[#E9B949] text-black font-semibold'
                    : 'text-white/75 hover:text-white'
                }`}
              >
                USD
              </button>
            </div>

            <button
              type="button"
              onClick={closeDrawer}
              aria-label="Close shopping cart"
              className="w-9 h-9 inline-flex items-center justify-center text-white/75 hover:text-[#E9B949] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Cart Body */}
        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
            <ShoppingBag className="w-10 h-10 text-[#A97A1D]/60 mb-4" strokeWidth={1.3} />
            <p className="font-serif-en text-xl text-[#141414]">Your cart is empty</p>
            <p className="text-sm text-[#5F5F5A] mt-2 leading-relaxed">
              Explore framed Sreemangal prints, museum canvases, fine-art digital downloads, and
              handcrafted heirloom album boxes.
            </p>
            <button
              type="button"
              onClick={() => {
                closeDrawer();
                navigate('/store');
              }}
              className="mt-6 px-6 py-3 bg-[#101010] text-white text-xs uppercase tracking-[0.18em] hover:bg-[#A97A1D] transition-colors cursor-pointer"
            >
              Browse Fine Art Store
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto divide-y divide-[#E3E3DD] px-6">
              {items.map((item) => (
                <div key={item.key} className="py-5 flex gap-4">
                  <div className="w-20 h-20 bg-[#F6F6F3] border border-[#E3E3DD] shrink-0 overflow-hidden">
                    <ResilientImage
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-serif-en text-sm text-[#141414] leading-snug line-clamp-2">
                        {item.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => removeItem(item.key)}
                        aria-label={`Remove ${item.title}`}
                        className="text-[#5F5F5A] hover:text-red-700 transition-colors p-1 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-[#5F5F5A] mt-1">{item.variantLabel}</p>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div className="inline-flex items-center border border-[#E3E3DD]">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.key, item.quantity - 1)}
                          aria-label="Decrease quantity"
                          className="w-7 h-7 inline-flex items-center justify-center text-[#141414] hover:bg-[#F6F6F3] cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-8 text-center text-xs font-medium tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.key, item.quantity + 1)}
                          aria-label="Increase quantity"
                          className="w-7 h-7 inline-flex items-center justify-center text-[#141414] hover:bg-[#F6F6F3] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-medium text-[#141414] tabular-nums">
                        {formatPrice(item.unitPriceBdt * item.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Footer Summary + Coupon */}
            <div className="border-t border-[#E3E3DD] bg-[#F6F6F3] px-6 py-5 space-y-4">
              {/* Coupon Form */}
              {appliedCoupon ? (
                <div className="flex items-center justify-between gap-2 bg-white border border-[#A97A1D]/40 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Tag className="w-3.5 h-3.5 text-[#A97A1D] shrink-0" />
                    <span className="font-semibold tracking-wider text-[#141414]">
                      {appliedCoupon.code}
                    </span>
                    <span className="text-[#5F5F5A] truncate">
                      ({appliedCoupon.discountType === 'percent'
                        ? `${appliedCoupon.discountValue}% off`
                        : `${formatBdtAmount(appliedCoupon.discountValue)} off`}
                      )
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAppliedCoupon(null);
                      setCouponError('');
                    }}
                    className="text-xs text-[#5F5F5A] hover:text-red-700 underline cursor-pointer shrink-0"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <form onSubmit={handleApplyCoupon} className="space-y-1.5">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="Promo code (e.g. PKWELCOME10)"
                      className="flex-1 bg-white border border-[#E3E3DD] px-3 py-2 text-xs text-[#141414] placeholder:text-[#5F5F5A]/70 focus:outline-none focus:border-[#A97A1D]"
                    />
                    <button
                      type="submit"
                      disabled={couponLoading || !couponInput.trim()}
                      className="px-4 py-2 bg-[#141414] text-white text-xs uppercase tracking-[0.14em] hover:bg-[#A97A1D] disabled:opacity-40 transition-colors cursor-pointer"
                    >
                      {couponLoading ? '...' : 'Apply'}
                    </button>
                  </div>
                  {couponError && <p className="text-xs text-red-700">{couponError}</p>}
                </form>
              )}

              {/* Totals */}
              <div className="space-y-1.5 text-sm border-t border-[#E3E3DD] pt-3">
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
                {hasPhysicalItems && shippingBdt > 0 && (
                  <p className="text-[11px] text-[#5F5F5A]">
                    Free nationwide delivery on physical orders above{' '}
                    {formatBdtAmount(STORE_FREE_SHIPPING_THRESHOLD_BDT)}.
                  </p>
                )}
                <div className="flex justify-between items-baseline pt-2 border-t border-[#E3E3DD] font-semibold text-base text-[#141414]">
                  <span>Estimated Total</span>
                  <div className="text-right tabular-nums">
                    <div>{formatPrice(totalBdt)}</div>
                    {currency === 'USD' && (
                      <div className="text-[11px] font-normal text-[#5F5F5A]">
                        Billed as {formatBdtAmount(totalBdt)} BDT
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCheckout}
                className="w-full py-3.5 bg-[#101010] text-white text-xs uppercase tracking-[0.2em] hover:bg-[#A97A1D] transition-colors cursor-pointer"
              >
                Proceed to Checkout
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
