"use client";

import { ChevronLeft, ChevronRight, Loader2, Minus, Plus, RefreshCw, Star, Store } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";

import { StartChatButton } from "@/components/nirookar/chat/chat-conversation";
import { RatingsPanel } from "@/components/nirookar/ratings/ratings-display";
import { ShopProfileModal } from "@/components/nirookar/discovery/shop-profile-modal";
import { ProductCard } from "@/components/nirookar/market/product-card";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { getHashSubPath, navigateToView, type ViewId } from "@/lib/navigation";
import { addToCart, fetchProductDetail, type ProductDetailResponse } from "@/services/market-api";
import { cn } from "@/lib/utils";

/**
 * صفحه جزئیات محصول — بیلد 022 (بازار باسلامی، دستور مالک بخش ۴.۱).
 *
 * نمای مستقل: productId را خودش از hash می‌خواند (هم‌الگوی WarrantyCertificateView):
 *   #/products/{shopUserId}/{productId}   — شکل کامل (همه کلیک‌های داخلی همین را می‌سازند)
 *   #/products/{productId}                — فاقد شناسه فروشگاه → پیام صادقانه
 * endpoint عمومی GET /api/shops/{shopUserId}/products/{productId} به shopUserId نیاز دارد.
 *
 * گالری با لایت‌باکس، باکس قیمت با بهترین تخفیف موتور مشترک، استپر تعداد،
 * افزودن به سبد (فقط مشتری)، چت امن با فروشگاه، محصولات مشابه اسکرول افقی.
 */

const PRODUCTS_HASH_PREFIX = "#/products/";

/** سقف استپر تعداد — min(موجودی انبار، ۲۰) */
const MAX_QUANTITY_HARD_CAP = 20;

interface ProductDetailViewProps {
  /** حالت prop-driven (وایرینگ ارکستراتور) — مقدم بر hash */
  productId?: string;
  /** userId مالک فروشگاه — برای endpoint عمومی محصول */
  shopUserId?: string;
}

function parseProductHash(): { shopUserId: string | null; productId: string | null } {
  if (typeof window === "undefined") return { shopUserId: null, productId: null };
  const rest = getHashSubPath(PRODUCTS_HASH_PREFIX);
  if (!rest) return { shopUserId: null, productId: null };
  const segments = rest.split("/").filter((segment) => segment.length > 0);
  if (segments.length >= 2) return { shopUserId: segments[0], productId: segments[1] };
  return { shopUserId: null, productId: segments[0] ?? null };
}

export function ProductDetailView({ productId: productIdProp, shopUserId: shopUserIdProp }: ProductDetailViewProps) {
  const { user, loading: authLoading } = useAuth();

  const [ids, setIds] = useState<{ shopUserId: string | null; productId: string | null }>(() =>
    productIdProp ? { shopUserId: shopUserIdProp ?? null, productId: productIdProp } : { shopUserId: null, productId: null },
  );
  const [detail, setDetail] = useState<ProductDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [quantity, setQuantity] = useState(1);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  const [shopModalOpen, setShopModalOpen] = useState(false);

  /* خواندن productId از hash + واکنش به تغییر hash (کلیک محصولات مشابه) */
  useEffect(() => {
    if (productIdProp) {
      setIds({ shopUserId: shopUserIdProp ?? ids.shopUserId, productId: productIdProp });
      return;
    }
    function readHash() {
      const parsed = parseProductHash();
      setIds(parsed);
      setQuantity(1);
      setPhotoIndex(0);
      setAdded(false);
    }
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
    }, [productIdProp, shopUserIdProp]);

  const loadDetail = useCallback(async (shopUserId: string, productId: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchProductDetail(shopUserId, productId);
      setDetail(response);
      setQuantity(1);
      setPhotoIndex(0);
      setAdded(false);
    } catch (loadError) {
      setDetail(null);
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت محصول");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ids.shopUserId && ids.productId) {
      void loadDetail(ids.shopUserId, ids.productId);
      return;
    }
    /* productId بدون shopUserId — endpoint عمومی به شناسه فروشگاه نیاز دارد */
    if (ids.productId && !ids.shopUserId) {
      setDetail(null);
      setError("آدرس محصول کامل نیست — شناسه فروشگاه در لینک یافت نشد.");
      setLoading(false);
      return;
    }
    setDetail(null);
    setLoading(false);
  }, [ids.shopUserId, ids.productId, loadDetail]);

  /* اول spinner — بعد گارد «شناسه در hash نیست» تا فلش خطا در اولین رندر نداشته باشیم */
  if (loading || authLoading) {
    return (
      <div className="mx-auto w-full max-w-lg">
        <div
          aria-busy="true"
          aria-label="در حال دریافت محصول"
          className="flex h-56 items-center justify-center rounded-2xl border border-slate-200/80 bg-white"
        >
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      </div>
    );
  }

  if (!ids.productId && !productIdProp) {
    return (
      <div className="mx-auto w-full max-w-lg">
        <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center text-[12px] leading-6 text-slate-500">
          برای مشاهده محصول، آدرس باید شناسه محصول داشته باشد:{" "}
          <span dir="ltr" className="font-bold">
            #/products/«شناسه فروشگاه»/«شناسه محصول»
          </span>
        </p>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-3">
        <div role="alert" className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center">
          <p className="text-sm font-bold text-rose-800">{error ?? "محصول یافت نشد."}</p>
          {ids.shopUserId && ids.productId ? (
            <button
              type="button"
              onClick={() => void loadDetail(ids.shopUserId!, ids.productId!)}
              className="mx-auto flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 text-[12.5px] font-extrabold text-rose-700 hover:bg-rose-100"
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              تلاش دوباره
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const { product, shop, similar, bnpl } = detail;
  const photos = product.photos.length > 0 ? product.photos : [null];
  const activePhoto = photos[Math.min(photoIndex, photos.length - 1)] ?? null;
  /* بیلد 024 — سقف انتخاب از helper مشترک: نامحدود = سقف عمومی سفارش؛ انباردار = قابل فروش */
  const purchasable = product.purchasable;
  const availabilityMax = product.availability.maxQuantity;
  const maxQuantity = Math.max(
    1,
    Math.min(
      availabilityMax != null ? Math.max(availabilityMax, quantity) : MAX_QUANTITY_HARD_CAP,
      MAX_QUANTITY_HARD_CAP,
    ),
  );
  const hasAutoDiscount = product.discountAmount > 0;
  const finalPrice = hasAutoDiscount ? product.priceAfterDiscount : product.price;
  const hasCompare = product.comparePrice != null && product.comparePrice > product.price;

  function requireCustomer(): boolean {
    if (!user || user.role !== "customer") {
      toast.error("برای خرید باید با حساب مشتری وارد شوید");
      navigateToView("login-customer");
      return false;
    }
    return true;
  }

  async function handleAddToCart() {
    if (!requireCustomer() || adding) return;
    setAdding(true);
    try {
      await addToCart(product.id, quantity);
      toast.success("به سبد خرید اضافه شد ✅");
      setAdded(true);
    } catch (addError) {
      toast.error(addError instanceof Error ? addError.message : "خطا در افزودن به سبد");
    } finally {
      setAdding(false);
    }
  }

  function openSimilar(similarId: string) {
    window.location.hash = `#/products/${encodeURIComponent(shop.id)}/${encodeURIComponent(similarId)}`;
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      {/* ── گالری ── */}
      <section aria-label="گالری تصاویر محصول" className="rounded-3xl border border-slate-200/80 bg-white p-3 shadow-sm">
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          aria-label="نمایش بزرگ عکس محصول"
          className="relative block w-full overflow-hidden rounded-2xl pt-[75%]"
        >
          {activePhoto ? (
            <img src={activePhoto} alt={`عکس محصول ${product.title}`} className="absolute inset-0 size-full object-cover" />
          ) : (
            <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-brand-slate-light text-5xl text-brand-teal">
              🛍️
            </span>
          )}
          {photos.length > 1 ? (
            <span className="absolute bottom-2 left-2 rounded-full bg-brand-navy/70 px-2.5 py-1 text-[10.5px] font-bold text-white">
              {toPersianDigits(photos.length)} عکس — برای بزرگ‌نمایی بزنید
            </span>
          ) : null}
        </button>
        {photos.length > 1 ? (
          <div className="scrollbar-thin mt-2.5 flex gap-2 overflow-x-auto pb-1">
            {photos.map((photo, index) => (
              <button
                key={`${photo ?? "placeholder"}-${index}`}
                type="button"
                onClick={() => setPhotoIndex(index)}
                aria-label={`عکس ${toPersianDigits(index + 1)}`}
                aria-pressed={index === photoIndex}
                className={cn(
                  "relative size-16 shrink-0 overflow-hidden rounded-xl border-2 transition-colors",
                  index === photoIndex ? "border-brand-teal" : "border-slate-200 hover:border-brand-teal/50",
                )}
              >
                {photo ? (
                  <img src={photo} alt="" className="size-full object-cover" />
                ) : (
                  <span aria-hidden="true" className="flex size-full items-center justify-center bg-brand-slate-light text-brand-teal">🛍️</span>
                )}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {/* ── عنوان و دسته ── */}
      <section aria-label="مشخصات محصول" className="space-y-2 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full border border-slate-200 bg-brand-slate-light/60 px-2.5 py-1 text-[11px] font-extrabold text-slate-600">
            {product.categoryTitle}
          </span>
          {product.isFeatured ? (
            <span className="flex items-center gap-1 rounded-full bg-amber-400 px-2.5 py-1 text-[11px] font-black text-amber-950">
              <Star className="size-3.5 fill-amber-950" aria-hidden="true" />
              محصول ویترین فروشگاه
            </span>
          ) : null}
        </div>
        <h1 className="text-lg font-black leading-8 text-brand-navy sm:text-xl">{product.title}</h1>
        {product.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {product.tags.map((tag) => (
              <span key={tag} className="rounded-full bg-slate-100 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">
                #{tag}
              </span>
            ))}
          </div>
        ) : null}
        {product.description ? (
          <p className="whitespace-pre-line pt-1 text-[13px] leading-7 text-slate-600">{product.description}</p>
        ) : null}
      </section>

      {/* ── باکس قیمت و خرید ── */}
      <section aria-label="قیمت و خرید" className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="space-y-1">
          {hasCompare || hasAutoDiscount ? (
            <p className="text-[12.5px] font-bold text-slate-400">
              <span className="line-through">
                {(hasAutoDiscount ? product.price : product.comparePrice!).toLocaleString("fa-IR")} تومان
              </span>
            </p>
          ) : null}
          <p className="text-xl font-black text-brand-navy">{finalPrice.toLocaleString("fa-IR")} تومان</p>
          {hasAutoDiscount ? (
            <p className="text-[12.5px] font-extrabold text-emerald-700">
              🎁 ذخیره {product.discountAmount.toLocaleString("fa-IR")} تومان (بهترین تخفیف فعال)
            </p>
          ) : null}
        </div>

        {/* بیلد 024 — بج وضعیت فقط برای کالای انباردار؛ نامحدود بدون بج موجودی */}
        {product.availability.status !== "UNLIMITED" ? (
          <p
            className={cn(
              "text-[13px] font-extrabold",
              product.availability.status === "OUT_OF_STOCK" && "text-rose-600",
              product.availability.status === "LOW_STOCK" && "text-amber-700",
              product.availability.status === "IN_STOCK" && "text-emerald-700",
            )}
          >
            {product.availability.status === "OUT_OF_STOCK" ? "❌ این کالا فعلاً موجود نیست" : product.availability.label}
          </p>
        ) : null}

        {/* استپر تعداد */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2" role="group" aria-label="انتخاب تعداد">
            <button
              type="button"
              onClick={() => setQuantity((previous) => Math.min(maxQuantity, previous + 1))}
              disabled={!purchasable || quantity >= maxQuantity}
              aria-label="افزایش تعداد"
              className="flex size-11 items-center justify-center rounded-xl border border-brand-teal/40 bg-brand-teal-light text-brand-teal transition-colors hover:bg-brand-teal/20 disabled:opacity-40"
            >
              <Plus className="size-4.5" aria-hidden="true" />
            </button>
            <span aria-live="polite" className="min-w-10 text-center text-[15px] font-black text-brand-navy">
              {toPersianDigits(quantity)}
            </span>
            <button
              type="button"
              onClick={() => setQuantity((previous) => Math.max(1, previous - 1))}
              disabled={!purchasable || quantity <= 1}
              aria-label="کاهش تعداد"
              className="flex size-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-40"
            >
              <Minus className="size-4.5" aria-hidden="true" />
            </button>
          </div>
          {!purchasable ? (
            <span className="text-[11.5px] font-bold text-rose-500">این کالا فعلاً موجود نیست — بعداً سر بزنید.</span>
          ) : (
            <span className="text-[11px] text-slate-400">حداکثر {toPersianDigits(maxQuantity)} عدد در هر سفارش</span>
          )}
        </div>

        {purchasable ? (
          added ? (
            <div className="space-y-2">
              <div className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 text-[13px] font-extrabold text-emerald-700">
                ✅ در سبد خرید شماست ({toPersianDigits(quantity)} عدد)
              </div>
              <button
                type="button"
                onClick={() => navigateToView("cart" as ViewId)}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 text-[13.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
              >
                🛒 مشاهده سبد
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleAddToCart()}
              disabled={adding}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-teal text-[15px] font-black text-white transition-colors hover:bg-brand-teal-dark disabled:opacity-60"
            >
              {adding ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <span aria-hidden="true">🛒</span>}
              افزودن به سبد — {(finalPrice * quantity).toLocaleString("fa-IR")} تومان
            </button>
          )
        ) : null}

        {bnpl.enabled ? (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[12px] font-bold leading-6 text-emerald-800">
            💳 امکان پرداخت در {toPersianDigits(bnpl.installmentsCount)} قسط — {bnpl.label}
          </p>
        ) : null}

        {product.shipping.defaultCost > 0 ? (
          <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-[12px] font-bold leading-6 text-slate-600">
            🚚 هزینه ارسال {product.shipping.defaultCost.toLocaleString("fa-IR")} تومان — سفارش بالای{" "}
            {product.shipping.freeMinSpend.toLocaleString("fa-IR")} تومان ارسال رایگان دارد
          </p>
        ) : null}
      </section>

      {/* ── باکس فروشنده ── */}
      <section aria-label="فروشنده" className="space-y-2.5 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-brand-teal-light text-brand-teal" aria-hidden="true">
            <Store className="size-5.5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-black text-brand-navy">🏪 {shop.name}</p>
            <p className="text-[11.5px] font-bold text-slate-500">
              ⏳ {shop.membershipDurationText} — عضو از {shop.memberSinceJalali}
            </p>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setShopModalOpen(true)}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-brand-teal/40 bg-brand-teal-light/60 px-4 text-[12.5px] font-extrabold text-brand-teal-dark transition-colors hover:bg-brand-teal-light"
          >
            مشاهده ویترین فروشگاه
          </button>
          <StartChatButton peerRole="SHOP" peerId={shop.id} peerName={shop.name} />
        </div>
      </section>

      {/* ── امتیاز چندمعیاره محصول — بیلد 025 ── */}
      <RatingsPanel targetType="PRODUCT" targetId={product.id} compact={false} />

      {/* ── محصولات مشابه ── */}
      {similar.length > 0 ? (
        <section aria-label="محصولات مشابه" className="space-y-2.5">
          <h2 className="text-[15px] font-black text-brand-navy">محصولات مشابه فروشگاه</h2>
          <div className="scrollbar-thin flex gap-2.5 overflow-x-auto pb-1.5">
            {similar.map((item) => (
              <ProductCard
                key={item.id}
                product={item}
                onClick={() => openSimilar(item.id)}
                className="w-36 shrink-0 sm:w-40"
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* لایت‌باکس گالری */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent className="max-w-3xl bg-brand-navy/95 p-2 sm:p-3" showCloseButton={false}>
          <DialogTitle className="sr-only">عکس محصول {product.title}</DialogTitle>
          <div className="relative">
            {activePhoto ? (
              <img src={activePhoto} alt={`عکس بزرگ محصول ${product.title}`} className="max-h-[70vh] w-full rounded-xl object-contain" />
            ) : (
              <div className="flex h-72 items-center justify-center text-5xl" aria-hidden="true">🛍️</div>
            )}
            {photos.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={() => setPhotoIndex((previous) => (previous + 1) % photos.length)}
                  aria-label="عکس بعدی"
                  className="absolute left-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur transition-colors hover:bg-white/35"
                >
                  <ChevronLeft className="size-5.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoIndex((previous) => (previous - 1 + photos.length) % photos.length)}
                  aria-label="عکس قبلی"
                  className="absolute right-2 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur transition-colors hover:bg-white/35"
                >
                  <ChevronRight className="size-5.5" aria-hidden="true" />
                </button>
                <p className="mt-2 text-center text-[12px] font-bold text-white/85">
                  {toPersianDigits(photoIndex + 1)} از {toPersianDigits(photos.length)}
                </p>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="بستن نمایش بزرگ"
              className="mt-2 flex min-h-[44px] w-full items-center justify-center rounded-xl bg-white/15 text-[13px] font-extrabold text-white transition-colors hover:bg-white/25"
            >
              بستن
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* پروفایل عمومی فروشگاه — بیلد ۰۲۲ با ویترین محصولات واقعی */}
      <ShopProfileModal shopId={shopModalOpen ? shop.shopProfileId : null} onClose={() => setShopModalOpen(false)} />
    </div>
  );
}
