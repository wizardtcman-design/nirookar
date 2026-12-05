/**
 * سرویس کلاینت بازار محصولات — بیلد 022 (بازار باسلامی، دستور مالک بخش ۴).
 *
 * متصل به API Routes واقعی:
 *  GET    /api/shops/{shopUserId}/products            — ویترین عمومی محصولات فروشگاه
 *  GET    /api/shops/{shopUserId}/products/{id}       — جزئیات محصول + مشابه‌ها
 *  GET    /api/cart                                   — سبد خرید گروه‌بندی‌شده (با کوپن اختیاری)
 *  POST   /api/cart/items                             — افزودن به سبد
 *  PATCH  /api/cart/items/{itemId}                    — تغییر تعداد
 *  DELETE /api/cart/items/{itemId}                    — حذف قلم
 *  DELETE /api/cart                                   — پاک‌سازی کل سبد
 *  GET    /api/cart/count                             — شمارنده Badge هدر
 *  POST   /api/cart/apply-coupon                      — پیش‌نمایش اعتبار کوپن
 *  POST   /api/orders                                 — چک‌اوت سفارش محصول (PRODUCT)
 *  GET    /api/customer/orders                        — لیست یکپارچه (خدمت + محصول)
 *  GET    /api/customer/orders/{id}                   — جزئیات (اتحاد SERVICE | PRODUCT)
 *  POST   /api/orders/{id}/approve                    — تأیید دریافت محصول (تسویه امانی)
 *  POST   /api/orders/{id}/object                     — درخواست مرجوعی محصول
 *
 * الگوی احراز هویت همان کوکی httpOnly وب است؛ خطاهای فارسی سرور عیناً propagate می‌شوند.
 */

import type { PublicProductSort } from "@shared/shop-products";

import type { CustomerOrderCardData, CustomerOrderDetailData, OrderCardData } from "@/types/orders";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    credentials: "same-origin",
  });

  const data = (await response.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!response.ok || !data || data.ok === false) {
    const message = data && typeof data.error === "string" ? data.error : "خطای ارتباط با سرور. دوباره تلاش کنید.";
    throw new Error(message);
  }
  return data;
}

/* ─────────── ویترین محصولات فروشگاه ─────────── */

/** کارت محصول در ویترین عمومی — بدون داده تماسی (قانون ضد تبانی) */
export interface MarketProductCard {
  id: string;
  title: string;
  price: number;
  comparePrice: number | null;
  photoCover: string | null;
  /** بیلد 024 — وضعیت از helper مشترک هسته؛ هرگز onHand خام عمومی نمی‌آید */
  availability: {
    status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
    available: number | null;
    label: string;
  };
  purchasable: boolean;
  salesCount: number;
  categoryCode: string;
  categoryTitle: string;
  isFeatured: boolean;
}

export interface ShopProductsData {
  ok: true;
  products: MarketProductCard[];
  total: number;
  page: number;
  pageSize: number;
  categoriesUsed: { code: string; title: string }[];
  sort: PublicProductSort;
  sortLabel: string;
}

export interface ShopProductsQuery {
  q?: string;
  categoryCode?: string;
  sort?: PublicProductSort;
  page?: number;
  pageSize?: number;
}

export async function fetchShopProducts(shopUserId: string, query: ShopProductsQuery = {}): Promise<ShopProductsData> {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.categoryCode && query.categoryCode !== "all") params.set("categoryCode", query.categoryCode);
  if (query.sort) params.set("sort", query.sort);
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("pageSize", String(query.pageSize));
  const suffix = params.size > 0 ? `?${params.toString()}` : "";
  return requestJson<ShopProductsData>(`/api/shops/${encodeURIComponent(shopUserId)}/products${suffix}`);
}

/* ─────────── جزئیات محصول ─────────── */

export interface ProductDetailData {
  id: string;
  title: string;
  description: string;
  price: number;
  comparePrice: number | null;
  /** بهترین تخفیف خودکار از موتور مشترک (تخفیف‌ها جمع نمی‌شوند) */
  discountAmount: number;
  priceAfterDiscount: number;
  photos: string[];
  tags: string[];
  /** بیلد 024 — وضعیت موجودی + سقف انتخاب تعداد (null = نامحدود) */
  availability: {
    status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
    available: number | null;
    label: string;
    maxQuantity: number | null;
  };
  purchasable: boolean;
  salesCount: number;
  viewsCount: number;
  categoryCode: string;
  categoryTitle: string;
  isFeatured: boolean;
  shipping: { defaultCost: number; freeMinSpend: number };
}

export interface ProductDetailShopData {
  /** userId مالک فروشگاه — برای endpoint محصولات و چت */
  id: string;
  /** شناسه ShopProfile — برای پروفایل عمومی فروشگاه */
  shopProfileId: string;
  name: string;
  membershipDays: number;
  membershipDurationText: string;
  memberSinceJalali: string;
}

export interface ProductDetailResponse {
  ok: true;
  product: ProductDetailData;
  shop: ProductDetailShopData;
  similar: {
    id: string;
    title: string;
    price: number;
    comparePrice: number | null;
    photoCover: string | null;
    availability: {
      status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
      available: number | null;
      label: string;
    };
    purchasable: boolean;
  }[];
  bnpl: { enabled: boolean; installmentsCount: number; label: string };
}

export async function fetchProductDetail(shopUserId: string, productId: string): Promise<ProductDetailResponse> {
  return requestJson<ProductDetailResponse>(
    `/api/shops/${encodeURIComponent(shopUserId)}/products/${encodeURIComponent(productId)}`,
  );
}

/* ─────────── سبد خرید ─────────── */

export interface CartLineItem {
  id: string;
  productId: string;
  title: string;
  photoCover: string | null;
  price: number;
  comparePrice: number | null;
  quantity: number;
  /** بیلد 024 — سقف قابل فروش (null = نامحدود)؛ فیلد قدیمی stock حذف شد */
  maxQuantity: number | null;
  availabilityStatus: string;
  availabilityLabel: string;
  lineTotal: number;
  discountAmount: number;
  lineTotalAfterDiscount: number;
}

export interface CartShopGroup {
  shopId: string;
  shopName: string;
  items: CartLineItem[];
  subtotal: number;
  discountTotal: number;
  appliedDiscounts: { discountId: string; discountTitle: string; productId: string; amountOff: number }[];
  appliedCoupon: { id: string; title: string; savings: number } | null;
  shippingCost: number;
  shippingFree: boolean;
  total: number;
}

export interface CartData {
  ok: true;
  shopGroups: CartShopGroup[];
  cartItemsCount: number;
  cartLinesCount: number;
  removedDeadItems: number;
  totals: { subtotal: number; discount: number; shipping: number; total: number };
  limits: { maxQuantityPerItem: number; maxItems: number };
  bnpl: { enabled: boolean; installmentsCount: number; label: string; minAmount: number; maxAmount: number; eligible: boolean };
}

export async function fetchCart(couponCode?: string): Promise<CartData> {
  const suffix = couponCode ? `?couponCode=${encodeURIComponent(couponCode)}` : "";
  return requestJson<CartData>(`/api/cart${suffix}`);
}

export async function addToCart(productId: string, quantity: number): Promise<{ ok: true; cartLinesCount: number; quantity: number }> {
  return requestJson("/api/cart/items", {
    method: "POST",
    body: JSON.stringify({ productId, quantity }),
  });
}

export async function updateCartItem(itemId: string, quantity: number): Promise<{ ok: true; quantity: number }> {
  return requestJson(`/api/cart/items/${encodeURIComponent(itemId)}`, {
    method: "PATCH",
    body: JSON.stringify({ quantity }),
  });
}

export async function removeCartItem(itemId: string): Promise<{ ok: true }> {
  return requestJson(`/api/cart/items/${encodeURIComponent(itemId)}`, { method: "DELETE" });
}

export async function clearCart(): Promise<{ ok: true }> {
  return requestJson("/api/cart", { method: "DELETE" });
}

export interface CartCountData {
  ok: true;
  /** مجموع تعدادها (برای Badge) */
  count: number;
  /** تعداد ردیف‌ها */
  lines: number;
}

export async function fetchCartCount(): Promise<CartCountData> {
  return requestJson<CartCountData>("/api/cart/count");
}

export interface CouponPreviewData {
  ok: true;
  valid: boolean;
  discountTitle?: string;
  discountAmount?: number;
  subtotal?: number;
  newTotal?: number;
  /** خطای فارسی عیناً از سرور (کوپن نامعتبر/منقضی/نامنطبق) */
  error?: string;
}

export async function applyCoupon(code: string): Promise<CouponPreviewData> {
  return requestJson<CouponPreviewData>("/api/cart/apply-coupon", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

/* ─────────── چک‌اوت سفارش محصول ─────────── */

export interface CreateProductOrderInput {
  type: "PRODUCT";
  /** userId مالک فروشگاه (User.id) */
  shopId: string;
  items: { productId: string; quantity: number }[];
  shippingAddress: string;
  shippingPhone: string;
  shippingNotes?: string;
  couponCode?: string;
  useBnpl?: boolean;
}

export interface ProductOrderIntentData {
  id: string;
  amount: number;
  kind: "PRODUCT_PAYMENT";
  status: string;
  /** «/payments/sandbox/<id>» — با sandboxRedirectToHash به hash اپ تبدیل می‌شود */
  redirectUrl: string;
  expiresAt: string;
}

export interface CreateProductOrderResponse {
  ok: true;
  order: {
    id: string;
    orderNumber: string;
    orderType: "PRODUCT";
    status: string;
    statusLabel: string;
  };
  paymentIntent: ProductOrderIntentData;
}

export async function createProductOrder(input: CreateProductOrderInput): Promise<CreateProductOrderResponse> {
  return requestJson<CreateProductOrderResponse>("/api/orders", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/* ─────────── سفارش‌های محصول مشتری ─────────── */

/** کارت سفارش محصول — از GET /api/customer/orders (بیلد 022) */
export interface ProductOrderCardData {
  id: string;
  orderNumber: string;
  orderType: "PRODUCT";
  status: string;
  statusLabel: string;
  escrowStatus: string;
  shopName: string;
  productTotal: number;
  productDiscount: number;
  productShipping: number;
  trackingNumber: string | null;
  itemCount: number;
  itemPreviews: { productTitle: string; productPhoto: string | null; quantity: number; lineTotal: number }[];
  createdAt: string;
  completedAt: string | null;
  bnplRequested: boolean;
}

/** پاسخ یکپارچه GET /api/customer/orders — سفارش‌های خدمت + محصول */
export interface CustomerOrdersUnifiedData {
  ok: true;
  /** سفارش‌های خدمت فعال — بیلد 015 (سازگاری کامل) */
  active: CustomerOrderCardData[];
  history: OrderCardData[];
  /** بیلد 022 — سفارش‌های محصول فعال + تاریخی */
  productOrders: ProductOrderCardData[];
  productOrdersHistory: ProductOrderCardData[];
}

export async function fetchCustomerOrdersUnified(): Promise<CustomerOrdersUnifiedData> {
  return requestJson<CustomerOrdersUnifiedData>("/api/customer/orders");
}

/** جزئیات سفارش محصول از دید مشتری — GET /api/customer/orders/{id} با orderType=PRODUCT */
export interface ProductOrderDetailData {
  id: string;
  orderNumber: string;
  status: string;
  statusLabel: string;
  escrowStatus: string;
  shopName: string;
  productSubtotal: number;
  productShipping: number;
  productDiscount: number;
  productTotal: number;
  shippingAddress: string;
  shippingPhone: string;
  shippingNotes: string | null;
  trackingNumber: string | null;
  bnplRequested: boolean;
  customerApprovalDeadline: string | null;
  createdAt: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  items: {
    id: string;
    productTitle: string;
    productPhoto: string | null;
    unitPrice: number;
    unitPriceAfterDiscount: number;
    quantity: number;
    lineTotal: number;
  }[];
  payments: { id: string; amount: number; kind: string; status: string; refId: string | null; createdAt: string }[];
  escrowHold: {
    id: string;
    amountCaptured: number;
    status: string;
    platformShareAmount: number;
    shopShareAmount: number;
    orderType: string;
  } | null;
  timeline: {
    id: string;
    eventType: string;
    fromStatus: string | null;
    toStatus: string;
    toStatusLabel: string;
    actorName: string | null;
    note: string | null;
    createdAt: string;
  }[];
  objections: { id: string; reason: string; status: string; objectionType: string; createdAt: string }[];
}

export interface ProductOrderDetailResponse {
  ok: true;
  orderType: "PRODUCT";
  order: ProductOrderDetailData;
  actions: {
    canConfirmReceipt: boolean;
    canRequestReturn: boolean;
    allowedTransitions?: string[];
    returnWindowHours: number;
  };
  escrowBanner: string;
}

/** اتحاد جزئیات سفارش — تفکیک با orderType === "PRODUCT" */
export type OrderDetailUnion =
  | { kind: "PRODUCT"; data: ProductOrderDetailResponse }
  | { kind: "SERVICE"; data: CustomerOrderDetailData };

export async function fetchOrderDetail(orderId: string): Promise<OrderDetailUnion> {
  const data = await requestJson<(ProductOrderDetailResponse | CustomerOrderDetailData) & { orderType?: string }>(
    `/api/customer/orders/${encodeURIComponent(orderId)}`,
  );
  if (data.orderType === "PRODUCT") {
    return { kind: "PRODUCT", data: data as ProductOrderDetailResponse };
  }
  return { kind: "SERVICE", data: data as CustomerOrderDetailData };
}

/** تأیید دریافت محصول توسط مشتری → تسویه امانی به فروشگاه */
export async function confirmOrderReceipt(orderId: string): Promise<{ ok: true; status: string }> {
  return requestJson(`/api/orders/${encodeURIComponent(orderId)}/approve`, { method: "POST" });
}

/** درخواست مرجوعی محصول (PRODUCT_RETURN) — خطای خارج از مهلت عیناً از سرور */
export async function requestOrderReturn(orderId: string, reason: string): Promise<{ ok: true; objectionId: string }> {
  return requestJson(`/api/orders/${encodeURIComponent(orderId)}/object`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}
