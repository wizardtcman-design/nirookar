"use client";

import { Loader2, Minus, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { ESCROW_TRANSPARENCY_FA } from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { PrimaryButton } from "@/components/nirookar/primary-button";
import { HonestNotice } from "@/components/nirookar/honest-notice";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { navigateToView, sandboxRedirectToHash } from "@/lib/navigation";
import {
  applyCoupon,
  clearCart,
  createProductOrder,
  fetchCart,
  removeCartItem,
  updateCartItem,
  type CartData,
  type CartShopGroup,
  type CouponPreviewData,
} from "@/services/market-api";
import { cn } from "@/lib/utils";

/**
 * سبد خرید و چک‌اوت — بیلد 022 (بازار باسلامی، دستور مالک بخش ۴.۲ و ۴.۳).
 *
 * نمای مستقل «#/cart»: گروه‌بندی به تفکیک فروشگاه، استپر تعداد، حذف با تأیید،
 * باکس کوپن، خلاصه مبلغ، سوییچ اقساط و چک‌اوت چهارمرحله‌ای داخلی
 * (cart → address → review → pay). هر سفارش فقط از یک فروشگاه ثبت می‌شود.
 * پس از ثبت سفارش، ناوبری به درگاه پرداخت امانی سندباکس با redirectUrl سرور.
 */

type CheckoutStep = "cart" | "address" | "review" | "pay";

interface CartViewProps {
  /** سبد برای کاربر واردشده — وایرینگ نمای «cart» */
  className?: string;
}

/** نرمال‌سازی ارقام فارسی/عربی به لاتین — برای شماره تماس */
function normalizeDigits(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/** رویداد داخلی — هدر Badge سبد را بلافاصله تازه می‌کند */
function notifyCartChanged(): void {
  window.dispatchEvent(new CustomEvent("nirookar:cart-changed"));
}

export function CartView({ className }: CartViewProps) {
  const { user, loading: authLoading } = useAuth();

  const [cart, setCart] = useState<CartData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  /* کوپن */
  const [couponInput, setCouponInput] = useState("");
  const [couponChecking, setCouponChecking] = useState(false);
  const [couponResult, setCouponResult] = useState<CouponPreviewData | null>(null);
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null);

  /* اقساط */
  const [useBnpl, setUseBnpl] = useState(false);

  /* چک‌اوت */
  const [step, setStep] = useState<CheckoutStep>("cart");
  const [checkoutGroup, setCheckoutGroup] = useState<CartShopGroup | null>(null);
  const [shippingAddress, setShippingAddress] = useState("");
  const [shippingPhone, setShippingPhone] = useState("");
  const [shippingNotes, setShippingNotes] = useState("");
  const [formErrors, setFormErrors] = useState<{ address?: string; phone?: string }>({});
  const [paying, setPaying] = useState(false);
  const [orderResult, setOrderResult] = useState<{ orderNumber: string; redirectHash: string | null } | null>(null);

  const loadCart = useCallback(async (couponCode?: string | null) => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchCart(couponCode ?? undefined);
      setCart(data);
    } catch (loadFailure) {
      setLoadError(loadFailure instanceof Error ? loadFailure.message : "خطا در دریافت سبد خرید");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.role === "customer") {
      void loadCart(null);
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [user, authLoading, loadCart]);

  /* ── کوپن ── */
  async function handleApplyCoupon() {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      toast.error("کد تخفیف را وارد کنید.");
      return;
    }
    setCouponChecking(true);
    try {
      const result = await applyCoupon(code);
      if (result.valid) {
        setCouponResult(result);
        setAppliedCouponCode(code);
        await loadCart(code);
        toast.success(`کوپن «${result.discountTitle}» اعمال شد`);
      } else {
        setCouponResult(null);
        setAppliedCouponCode(null);
        await loadCart(null);
        toast.error(result.error ?? "کد تخفیف معتبر نیست.");
      }
    } catch (couponError) {
      toast.error(couponError instanceof Error ? couponError.message : "خطا در اعتبارسنجی کوپن");
    } finally {
      setCouponChecking(false);
    }
  }

  /* ── تعداد و حذف ── */
  async function handleChangeQuantity(itemId: string, nextQuantity: number) {
    if (nextQuantity < 1) return;
    try {
      await updateCartItem(itemId, nextQuantity);
      await loadCart(appliedCouponCode);
      notifyCartChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در تغییر تعداد");
      await loadCart(appliedCouponCode);
    }
  }

  async function handleRemoveItem(itemId: string) {
    try {
      await removeCartItem(itemId);
      toast.success("قلم از سبد حذف شد");
      await loadCart(appliedCouponCode);
      notifyCartChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در حذف قلم");
    }
  }

  async function handleClearCart() {
    try {
      await clearCart();
      setAppliedCouponCode(null);
      setCouponResult(null);
      toast.success("سبد خرید پاک شد");
      await loadCart(null);
      notifyCartChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در پاک‌سازی سبد");
    }
  }

  /* ── چک‌اوت ── */
  function startCheckout(group: CartShopGroup) {
    setCheckoutGroup(group);
    setFormErrors({});
    setOrderResult(null);
    setStep("address");
  }

  function validateAddressForm(): boolean {
    const errors: { address?: string; phone?: string } = {};
    if (shippingAddress.trim().length < 10) {
      errors.address = "آدرس باید حداقل ۱۰ کاراکتر باشد.";
    }
    const phone = normalizeDigits(shippingPhone.trim());
    if (!/^09\d{9}$/.test(phone)) {
      errors.phone = "شماره تماس باید با ۰۹ شروع شود و ۱۱ رقم باشد.";
    }
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handlePay() {
    if (!checkoutGroup || !cart) return;
    setStep("pay");
    setPaying(true);
    try {
      const result = await createProductOrder({
        type: "PRODUCT",
        shopId: checkoutGroup.shopId,
        items: checkoutGroup.items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
        shippingAddress: shippingAddress.trim(),
        shippingPhone: normalizeDigits(shippingPhone.trim()),
        shippingNotes: shippingNotes.trim() ? shippingNotes.trim() : undefined,
        couponCode: appliedCouponCode ?? undefined,
        useBnpl: useBnpl || undefined,
      });
      const target = sandboxRedirectToHash(result.paymentIntent.redirectUrl);
      const redirectHash = target.startsWith("#/payments/sandbox/") ? target : null;
      if (!redirectHash) {
        toast.error("آدرس درگاه پرداخت دریافت نشد — پرداخت را از سفارش‌های من ادامه دهید.");
      }
      setOrderResult({ orderNumber: result.order.orderNumber, redirectHash });
      notifyCartChanged();
      if (redirectHash) {
        window.setTimeout(() => {
          window.location.hash = redirectHash;
        }, 1500);
      }
      await loadCart(appliedCouponCode);
    } catch (payError) {
      toast.error(payError instanceof Error ? payError.message : "خطا در ثبت سفارش");
      setStep("review"); /* بازگشت به بازبینی برای تلاش دوباره */
    } finally {
      setPaying(false);
    }
  }

  function backToCartStep() {
    setCheckoutGroup(null);
    setOrderResult(null);
    setStep("cart");
  }

  /* ── گیت احراز هویت ── */
  if (authLoading) {
    return (
      <div className={cn("mx-auto w-full max-w-2xl", className)}>
        <div aria-busy="true" aria-label="در حال بررسی نشست" className="flex h-40 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      </div>
    );
  }

  if (!user || user.role !== "customer") {
    return (
      <div className={cn("mx-auto w-full max-w-2xl space-y-3", className)}>
        <HonestNotice title="سبد خرید" body="سبد خرید فقط با حساب مشتری فعال است — برای خرید محصولات وارد حساب مشتری شوید." />
        <PrimaryButton type="button" onClick={() => navigateToView("login-customer")}>
          ورود مشتری
        </PrimaryButton>
      </div>
    );
  }

  /* ── حالت بارگذاری ── */
  if (loading) {
    return (
      <div className={cn("mx-auto w-full max-w-2xl", className)}>
        <div aria-busy="true" aria-label="در حال دریافت سبد خرید" className="flex h-40 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      </div>
    );
  }

  /* ── خطای بارگذاری ── */
  if (loadError) {
    return (
      <div className={cn("mx-auto w-full max-w-2xl", className)}>
        <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <p className="text-sm font-bold text-rose-800">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadCart(appliedCouponCode)}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 text-[12.5px] font-extrabold text-rose-700 hover:bg-rose-100"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            تلاش دوباره
          </button>
        </div>
      </div>
    );
  }

  if (!cart) return null;

  /* ── مرحله آدرس ── */
  if (step === "address" && checkoutGroup) {
    return (
      <div className={cn("mx-auto w-full max-w-2xl space-y-4", className)}>
        <StepIndicator step={step} />
        <section aria-label="آدرس و اطلاعات ارسال" className="space-y-4 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="text-[15px] font-black text-brand-navy">📦 اطلاعات ارسال — 🏪 {checkoutGroup.shopName}</h2>
          <div>
            <label htmlFor="checkout-address" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
              آدرس کامل محل تحویل *
            </label>
            <Textarea
              id="checkout-address"
              value={shippingAddress}
              onChange={(event) => setShippingAddress(event.target.value)}
              rows={3}
              placeholder="شهر، محله، خیابان، پلاک و واحد — آدرس دقیق پستی خود را بنویسید"
              aria-invalid={Boolean(formErrors.address)}
              className={cn(
                "min-h-[88px] rounded-xl border bg-white px-3.5 py-2.5 text-[13.5px] leading-6 outline-none focus:border-brand-teal",
                formErrors.address ? "border-rose-400" : "border-slate-200",
              )}
            />
            {formErrors.address ? (
              <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">{formErrors.address}</p>
            ) : null}
          </div>
          <div>
            <label htmlFor="checkout-phone" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
              شماره تماس گیرنده *
            </label>
            <input
              id="checkout-phone"
              value={shippingPhone}
              onChange={(event) => setShippingPhone(event.target.value)}
              inputMode="tel"
              dir="ltr"
              placeholder="09xxxxxxxxx"
              aria-invalid={Boolean(formErrors.phone)}
              className={cn(
                "h-12 w-full rounded-xl border bg-white px-4 text-[15px] outline-none transition-shadow focus:border-brand-teal focus:ring-2 focus:ring-brand-teal/15",
                formErrors.phone ? "border-rose-400" : "border-slate-200",
              )}
            />
            {formErrors.phone ? (
              <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">{formErrors.phone}</p>
            ) : null}
            <p className="mt-1.5 text-[11px] text-slate-400">
              شماره شما فقط پس از پرداخت امانی به فروشگاه باز می‌شود (قانون ضد زد و بند).
            </p>
          </div>
          <div>
            <label htmlFor="checkout-notes" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
              یادداشت برای فروشگاه (اختیاری)
            </label>
            <Textarea
              id="checkout-notes"
              value={shippingNotes}
              onChange={(event) => setShippingNotes(event.target.value)}
              rows={2}
              placeholder="مثلاً رنگ یا مشخصات دلخواه، زمان تحویل…"
              className="min-h-[66px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[13.5px] leading-6 outline-none focus:border-brand-teal"
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={backToCartStep}
              className="flex min-h-[44px] items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600 transition-colors hover:bg-slate-50"
            >
              بازگشت به سبد
            </button>
            <PrimaryButton
              type="button"
              onClick={() => {
                if (validateAddressForm()) setStep("review");
              }}
            >
              ادامه به بازبینی سفارش
            </PrimaryButton>
          </div>
        </section>
      </div>
    );
  }

  /* ── مرحله بازبینی ── */
  if (step === "review" && checkoutGroup) {
    return (
      <div className={cn("mx-auto w-full max-w-2xl space-y-4", className)}>
        <StepIndicator step={step} />
        <section aria-label="بازبینی سفارش" className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="text-[15px] font-black text-brand-navy">🧾 بازبینی سفارش — 🏪 {checkoutGroup.shopName}</h2>
          <ul className="space-y-2">
            {checkoutGroup.items.map((item) => (
              <li key={item.id} className="flex items-center gap-2.5 rounded-2xl border border-slate-100 bg-brand-slate-light/30 p-2.5">
                <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-slate-light">
                  {item.photoCover ? (
                    <img src={item.photoCover} alt="" className="size-12 rounded-xl object-cover" />
                  ) : (
                    <span className="text-lg" aria-hidden="true">🛍️</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-black text-brand-navy">{item.title}</span>
                  <span className="text-[11px] font-bold text-slate-500">
                    {toPersianDigits(item.quantity)} عدد × {item.price.toLocaleString("fa-IR")} تومان
                  </span>
                </span>
                <span className="shrink-0 text-[12.5px] font-black text-brand-navy">
                  {item.lineTotalAfterDiscount.toLocaleString("fa-IR")} تومان
                </span>
              </li>
            ))}
          </ul>

          <div className="space-y-1.5 rounded-2xl border border-slate-200 p-3.5 text-[12.5px]">
            <SummaryRow label="جمع اقلام" value={`${checkoutGroup.subtotal.toLocaleString("fa-IR")} تومان`} />
            {checkoutGroup.discountTotal > 0 ? (
              <SummaryRow
                label="تخفیف"
                value={`− ${checkoutGroup.discountTotal.toLocaleString("fa-IR")} تومان`}
                valueClass="text-emerald-700"
              />
            ) : null}
            <SummaryRow
              label="ارسال"
              value={
                checkoutGroup.shippingFree
                  ? "ارسال رایگان"
                  : `${checkoutGroup.shippingCost.toLocaleString("fa-IR")} تومان`
              }
              valueClass={checkoutGroup.shippingFree ? "text-emerald-700" : undefined}
            />
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[14px] font-black text-brand-navy">
              <span>مبلغ نهایی</span>
              <span>{checkoutGroup.total.toLocaleString("fa-IR")} تومان</span>
            </div>
          </div>

          {appliedCouponCode && couponResult?.valid ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-extrabold text-emerald-700">
              🎁 کوپن «{couponResult.discountTitle}»: − {(couponResult.discountAmount ?? 0).toLocaleString("fa-IR")} تومان
            </p>
          ) : null}
          {useBnpl ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-extrabold text-emerald-700">
              💳 پرداخت در {toPersianDigits(cart.bnpl.installmentsCount)} قسط انتخاب شده است
            </p>
          ) : null}

          {/* شفاف‌سازی قانون امانی — عیناً از هسته مشترک */}
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-[12px] font-bold leading-6 text-amber-800">
            {ESCROW_TRANSPARENCY_FA}
          </p>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setStep("address")}
              className="flex min-h-[44px] items-center justify-center rounded-2xl border border-slate-200 bg-white text-[13px] font-extrabold text-slate-600 transition-colors hover:bg-slate-50"
            >
              ویرایش اطلاعات ارسال
            </button>
            <PrimaryButton type="button" onClick={() => void handlePay()} disabled={paying}>
              {paying ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <span aria-hidden="true">🔒</span>
              )}
              پرداخت امانی {checkoutGroup.total.toLocaleString("fa-IR")} تومان
            </PrimaryButton>
          </div>
        </section>
      </div>
    );
  }

  /* ── مرحله پرداخت (پس از ثبت سفارش) ── */
  if (step === "pay" || orderResult) {
    return (
      <div className={cn("mx-auto w-full max-w-2xl", className)}>
        <div role="status" className="space-y-3 rounded-3xl border border-emerald-200 bg-emerald-50/70 p-6 text-center">
          {orderResult ? (
            <>
              <p className="text-3xl" aria-hidden="true">✅</p>
              <p className="text-[15px] font-black text-emerald-800">
                سفارش شما با شماره{" "}
                <span dir="ltr" className="font-black text-brand-navy">{orderResult.orderNumber}</span>{" "}
                ثبت شد
              </p>
              <p className="text-[12.5px] leading-6 text-emerald-700">
                مبلغ در حساب امانی نیروکار نگهداری می‌شود و فقط پس از تأیید شما به فروشگاه پرداخت می‌شود.
                {orderResult.redirectHash ? " در حال انتقال به درگاه پرداخت…" : ""}
              </p>
              {!orderResult.redirectHash ? (
                <button
                  type="button"
                  onClick={() => navigateToView("panel-customer")}
                  className="mx-auto flex min-h-[44px] items-center justify-center rounded-2xl border border-emerald-300 bg-white px-4 text-[13px] font-extrabold text-emerald-700 hover:bg-emerald-100"
                >
                  رفتن به سفارش‌های من
                </button>
              ) : null}
            </>
          ) : (
            <>
              <Loader2 className="mx-auto size-7 animate-spin text-brand-teal" aria-hidden="true" />
              <p className="text-[13px] font-bold text-slate-600">در حال ثبت سفارش…</p>
            </>
          )}
        </div>
      </div>
    );
  }

  /* ── مرحله سبد ── */
  const isEmpty = cart.shopGroups.length === 0;

  return (
    <div className={cn("mx-auto w-full max-w-2xl space-y-4", className)}>
      <StepIndicator step="cart" />

      {/* ── باکس کوپن ── */}
      <section aria-label="کد تخفیف" className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2">
          <input
            value={couponInput}
            onChange={(event) => setCouponInput(event.target.value)}
            placeholder="کد تخفیف (کوپن فروشگاه)…"
            aria-label="کد تخفیف"
            dir="ltr"
            className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-[13.5px] font-bold uppercase outline-none focus:border-brand-teal"
          />
          <button
            type="button"
            onClick={() => void handleApplyCoupon()}
            disabled={couponChecking}
            className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-brand-teal px-4 text-[13px] font-black text-white transition-colors hover:bg-brand-teal-dark disabled:opacity-60"
          >
            {couponChecking ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            اعمال
          </button>
        </div>
        {couponResult?.valid ? (
          <p className="mt-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-extrabold text-emerald-700">
            🎁 تخفیف فعال: «{couponResult.discountTitle}» — − {(couponResult.discountAmount ?? 0).toLocaleString("fa-IR")} تومان
          </p>
        ) : null}
        {couponResult && !couponResult.valid ? (
          <p role="alert" className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-extrabold text-rose-700">
            {couponResult.error ?? "کد تخفیف معتبر نیست."}
          </p>
        ) : null}
      </section>

      {/* ── سوییچ اقساط ── */}
      {cart.bnpl.eligible ? (
        <section
          aria-label="پرداخت اقساطی"
          className="flex items-center justify-between gap-3 rounded-3xl border border-emerald-200 bg-emerald-50/60 p-4"
        >
          <div className="min-w-0">
            <p className="text-[13px] font-black text-emerald-800">
              💳 پرداخت در {toPersianDigits(cart.bnpl.installmentsCount)} قسط
            </p>
            <p className="mt-0.5 text-[11px] leading-5 text-emerald-600">{cart.bnpl.label}</p>
          </div>
          <Switch
            checked={useBnpl}
            onCheckedChange={setUseBnpl}
            aria-label="انتخاب پرداخت اقساطی"
            className="data-[state=checked]:bg-emerald-600"
          />
        </section>
      ) : null}

      {isEmpty ? (
        /* ── سبد خالی ── */
        <div className="rounded-3xl border border-dashed border-slate-300 bg-brand-slate-light/40 p-6 text-center">
          <p className="text-3xl" aria-hidden="true">🛒</p>
          <p className="mt-2 text-[14px] font-black text-brand-navy">سبد خرید شما خالی است — از ویترین فروشگاه‌ها شروع کنید</p>
          <p className="mt-1 text-[11.5px] leading-6 text-slate-500">
            محصولات فروشگاه‌ها را از «کشف و جستجو» یا پروفایل فروشگاه‌ها پیدا و به سبد اضافه کنید.
          </p>
        </div>
      ) : (
        <>
          {cart.removedDeadItems > 0 ? (
            <HonestNotice
              title="به‌روزرسانی سبد"
              body={`${toPersianDigits(cart.removedDeadItems)} قلم مرده (محصول حذف‌شده یا فروشگاه غیرفعال) از سبد پاک شد.`}
            />
          ) : null}

          {cart.shopGroups.length > 1 ? (
            <p className="rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3 text-[12px] font-bold leading-6 text-violet-700">
              🛍️ سبد شما شامل چند فروشگاه است — هر سفارش فقط از یک فروشگاه ثبت می‌شود؛ لطفاً به تفکیک فروشگاه ادامه دهید.
            </p>
          ) : null}

          {/* ── گروه‌های فروشگاه ── */}
          {cart.shopGroups.map((group) => (
            <section
              key={group.shopId}
              aria-label={`سبد فروشگاه ${group.shopName}`}
              className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="truncate text-[14.5px] font-black text-brand-navy">🏪 {group.shopName}</h2>
                <span className="shrink-0 rounded-full bg-brand-slate-light/70 px-2.5 py-1 text-[11px] font-extrabold text-slate-600">
                  {toPersianDigits(group.items.length)} قلم
                </span>
              </div>

              <ul className="space-y-2.5">
                {group.items.map((item) => (
                  <li key={item.id} className="rounded-2xl border border-slate-100 bg-brand-slate-light/20 p-3">
                    <div className="flex items-start gap-2.5">
                      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-slate-light">
                        {item.photoCover ? (
                          <img src={item.photoCover} alt="" className="size-14 rounded-xl object-cover" />
                        ) : (
                          <span className="text-xl" aria-hidden="true">🛍️</span>
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-black text-brand-navy">{item.title}</p>
                        <p className="mt-0.5 text-[11.5px] font-bold text-slate-500">
                          {item.price.toLocaleString("fa-IR")} تومان
                          {item.comparePrice != null && item.comparePrice > item.price ? (
                            <span className="mr-1.5 text-[10.5px] font-bold text-slate-400 line-through">
                              {item.comparePrice.toLocaleString("fa-IR")}
                            </span>
                          ) : null}
                        </p>
                        {item.discountAmount > 0 ? (
                          <p className="mt-0.5 text-[11px] font-extrabold text-emerald-700">
                            🎁 تخفیف: − {item.discountAmount.toLocaleString("fa-IR")} تومان
                          </p>
                        ) : null}
                      </div>
                      {/* حذف با تأیید */}
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <button
                            type="button"
                            aria-label={`حذف ${item.title} از سبد`}
                            className="flex size-10 shrink-0 items-center justify-center rounded-xl text-rose-500 transition-colors hover:bg-rose-50"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        </AlertDialogTrigger>
                        <AlertDialogContent dir="rtl">
                          <AlertDialogHeader>
                            <AlertDialogTitle className="text-right">حذف از سبد خرید</AlertDialogTitle>
                            <AlertDialogDescription className="text-right">
                              «{item.title}» از سبد خرید شما حذف شود؟
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter className="flex-row-reverse gap-2">
                            <AlertDialogCancel className="min-h-[44px]">انصراف</AlertDialogCancel>
                            <AlertDialogAction
                              className="min-h-[44px] bg-rose-600 hover:bg-rose-700"
                              onClick={() => void handleRemoveItem(item.id)}
                            >
                              حذف کن
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      {/* استپر تعداد */}
                      <div className="flex items-center gap-1.5" role="group" aria-label={`تعداد ${item.title}`}>
                        <button
                          type="button"
                          onClick={() => void handleChangeQuantity(item.id, item.quantity + 1)}
                          disabled={item.maxQuantity != null ? item.quantity >= Math.min(item.maxQuantity, cart.limits.maxQuantityPerItem) : item.quantity >= cart.limits.maxQuantityPerItem}
                          aria-label="افزایش تعداد"
                          className="flex size-10 items-center justify-center rounded-xl border border-brand-teal/40 bg-brand-teal-light text-brand-teal transition-colors hover:bg-brand-teal/20 disabled:opacity-40"
                        >
                          <Plus className="size-4" aria-hidden="true" />
                        </button>
                        <span aria-live="polite" className="min-w-9 text-center text-[14px] font-black text-brand-navy">
                          {toPersianDigits(item.quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleChangeQuantity(item.id, item.quantity - 1)}
                          disabled={item.quantity <= 1}
                          aria-label="کاهش تعداد"
                          className="flex size-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40"
                        >
                          <Minus className="size-4" aria-hidden="true" />
                        </button>
                        {item.availabilityStatus === "LOW_STOCK" ? (
                          <span className="text-[10px] font-bold text-amber-600">{item.availabilityLabel}</span>
                        ) : null}
                      </div>
                      <span className="text-[13px] font-black text-brand-navy">
                        {item.lineTotalAfterDiscount.toLocaleString("fa-IR")} تومان
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              {/* جمع گروه */}
              <div className="space-y-1.5 rounded-2xl border border-slate-200 p-3.5 text-[12.5px]">
                <SummaryRow label="جمع اقلام" value={`${group.subtotal.toLocaleString("fa-IR")} تومان`} />
                {group.appliedDiscounts.map((discount) => (
                  <p key={`${discount.discountId}-${discount.productId}`} className="flex items-center justify-between gap-2 text-[12px] font-extrabold text-emerald-700">
                    <span>🎁 {discount.discountTitle}</span>
                    <span>− {discount.amountOff.toLocaleString("fa-IR")} تومان</span>
                  </p>
                ))}
                {group.appliedCoupon ? (
                  <p className="flex items-center justify-between gap-2 text-[12px] font-extrabold text-emerald-700">
                    <span>🎟️ کوپن: {group.appliedCoupon.title}</span>
                    <span>− {group.appliedCoupon.savings.toLocaleString("fa-IR")} تومان</span>
                  </p>
                ) : null}
                <p className="flex items-center justify-between gap-2 text-[12px] font-bold text-slate-600">
                  <span>🚚 ارسال</span>
                  {group.shippingFree ? (
                    <span className="font-extrabold text-emerald-700">ارسال رایگان</span>
                  ) : (
                    <span className="font-extrabold text-brand-navy">{group.shippingCost.toLocaleString("fa-IR")} تومان</span>
                  )}
                </p>
                <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[13.5px] font-black text-brand-navy">
                  <span>جمع فروشگاه</span>
                  <span>{group.total.toLocaleString("fa-IR")} تومان</span>
                </div>
              </div>

              <PrimaryButton type="button" onClick={() => startCheckout(group)}>
                ➡️ ادامه به چک‌اوت
              </PrimaryButton>
            </section>
          ))}

          {/* ── خلاصه کل سبد ── */}
          <section aria-label="خلاصه سبد" className="space-y-1.5 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
            <h2 className="mb-2 text-[14px] font-black text-brand-navy">📊 خلاصه کل سبد</h2>
            <SummaryRow label="جمع اقلام" value={`${cart.totals.subtotal.toLocaleString("fa-IR")} تومان`} />
            {cart.totals.discount > 0 ? (
              <SummaryRow label="تخفیف" value={`− ${cart.totals.discount.toLocaleString("fa-IR")} تومان`} valueClass="text-emerald-700" />
            ) : null}
            <SummaryRow
              label="ارسال"
              value={cart.totals.shipping === 0 ? "ارسال رایگان" : `${cart.totals.shipping.toLocaleString("fa-IR")} تومان`}
              valueClass={cart.totals.shipping === 0 ? "text-emerald-700" : undefined}
            />
            <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
              <span className="text-[13px] font-bold text-slate-600">مبلغ نهایی</span>
              <span className="text-[17px] font-black text-brand-navy">
                {cart.totals.total.toLocaleString("fa-IR")} تومان
              </span>
            </div>
          </section>

          {/* ── پاک‌کردن کل سبد ── */}
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                type="button"
                className="mx-auto flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 text-[12px] font-extrabold text-rose-600 transition-colors hover:bg-rose-50"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                پاک‌کردن کل سبد
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent dir="rtl">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-right">پاک‌کردن کل سبد</AlertDialogTitle>
                <AlertDialogDescription className="text-right">
                  همه اقلام از همه فروشگاه‌ها حذف می‌شوند. این عمل بازگشت‌پذیر نیست.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="flex-row-reverse gap-2">
                <AlertDialogCancel className="min-h-[44px]">انصراف</AlertDialogCancel>
                <AlertDialogAction
                  className="min-h-[44px] bg-rose-600 hover:bg-rose-700"
                  onClick={() => void handleClearCart()}
                >
                  پاک کن
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </div>
  );
}

/* ─────────── اجزای کوچک ─────────── */

function SummaryRow({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <p className="flex items-center justify-between gap-2 text-[12.5px]">
      <span className="font-bold text-slate-600">{label}</span>
      <span className={cn("font-extrabold text-brand-navy", valueClass)}>{value}</span>
    </p>
  );
}

/** نشانگر چهارمرحله‌ای چک‌اوت — cart → address → review → pay */
function StepIndicator({ step }: { step: CheckoutStep }) {
  const steps: readonly { id: CheckoutStep; label: string }[] = [
    { id: "cart", label: "سبد" },
    { id: "address", label: "آدرس" },
    { id: "review", label: "بازبینی" },
    { id: "pay", label: "پرداخت" },
  ];
  const activeIndex = steps.findIndex((entry) => entry.id === step);
  return (
    <ol aria-label="مراحل چک‌اوت" className="flex items-center gap-1.5">
      {steps.map((entry, index) => {
        const reached = index <= activeIndex;
        return (
          <li key={entry.id} className="flex min-w-0 flex-1 items-center gap-1.5">
            <span
              aria-current={index === activeIndex ? "step" : undefined}
              className={cn(
                "flex min-h-[32px] flex-1 items-center justify-center rounded-full px-2 text-[11px] font-extrabold transition-colors",
                reached ? "bg-brand-teal text-white" : "bg-brand-slate-light/70 text-slate-500",
              )}
            >
              {toPersianDigits(index + 1)} {entry.label}
            </span>
            {index < steps.length - 1 ? (
              <span aria-hidden="true" className={cn("h-0.5 w-3 shrink-0 rounded", reached ? "bg-brand-teal" : "bg-slate-200")} />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
