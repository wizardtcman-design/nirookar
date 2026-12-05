/**
 * سرویس کلاینت «بازار محصولات فروشگاه» — بیلد 022.
 *
 * متصل به API Routes واقعی با RBAC سمت سرور (نقش SHOP) — الگوی احراز همان
 * کوکی httpOnly وب و پاکت پاسخ { ok, error } است (هم‌سبک shop-api.ts):
 *
 *  GET    /api/shop/products                 — لیست محصولات + شمارنده‌ها + سقف‌ها
 *  POST   /api/shop/products                 — ثبت محصول جدید
 *  GET    /api/shop/products/[id]            — جزئیات محصول (فرم ویرایش)
 *  PATCH  /api/shop/products/[id]            — ویرایش محصول
 *  DELETE /api/shop/products/[id]            — حذف نرم (۴۰۹ اگر در سفارش فعال)
 *  POST   /api/shop/products/[id]/toggle-active — فعال/غیرفعال کردن
 *  POST   /api/shop/products/bulk            — عملیات گروهی
 *  POST   /api/shop/products/photo           — آپلود عکس (dataURL فشرده)
 *  GET/POST /api/shop/discounts              — لیست/ثبت تخفیف
 *  PATCH/DELETE /api/shop/discounts/[id]     — ویرایش/حذف تخفیف
 *  POST   /api/shop/discounts/[id]/toggle-active
 *  GET    /api/shop/orders                   — سفارش‌های محصول فروشگاه
 *  GET    /api/shop/orders/[id]              — جزئیات کامل سفارش
 *  POST   /api/shop/orders/[id]/status       — تغییر وضعیت / یادداشت داخلی
 *  POST   /api/shop/orders/[id]/cancel       — لغو سفارش (دلیل ≥ ۱۰ کاراکتر)
 *  GET    /api/shop/dashboard                — داشبورد خانه فروشگاه
 */

/* ─────────── محصولات ─────────── */

export type ProductStockStatusValue = "in-stock" | "low-stock" | "out-of-stock";

/** بیلد 024 — وضعیت موجودی از helper مشترک هسته (وب و موبایل یکسان) */
export interface ProductAvailabilityView {
  status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
  available: number | null;
  onHand: number | null;
  reserved: number | null;
  threshold: number | null;
  label: string;
  lastMovementAt: string | null;
}

export interface ShopProduct {
  id: string;
  title: string;
  description: string;
  price: number;
  comparePrice: number | null;
  /** بیلد 024 — فیلد قدیمی stock حذف شد */
  sku: string | null;
  photos: string[];
  categoryCode: string;
  tags: string[];
  isActive: boolean;
  isFeatured: boolean;
  viewsCount: number;
  salesCount: number;
  trackStock: boolean;
  availability: ProductAvailabilityView;
  createdAt: string;
  updatedAt: string;
}

export interface ShopProductCounters {
  all: number;
  active: number;
  inactive: number;
  /** بیلد 024 — تعداد کالای انباردار (trackStock=true) */
  tracked: number;
  lowStock: number;
  outOfStock: number;
  featured: number;
}

export interface ShopProductLimits {
  maxActivePerShop: number;
  featuredMaxPerShop: number;
  maxPhotosPerProduct: number;
  maxPhotoSizeKb: number;
  maxDiscountPercent: number;
}

export interface ShopProductsQuery {
  q?: string;
  categoryCode?: string;
  /** true | false | all */
  isActive?: "true" | "false" | "all";
  /** بیلد 024 — وضعیت هسته مشترک */
  stockStatus?: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" | "in-stock" | "low-stock" | "out-of-stock" | "untracked" | "all";
  sort?: "newest" | "top-selling" | "low-stock";
  page?: number;
  pageSize?: number;
}

export interface ShopProductsPage {
  products: ShopProduct[];
  total: number;
  page: number;
  pageSize: number;
  counters: ShopProductCounters;
  limits: ShopProductLimits;
  profileStatus: string;
}

export interface ShopProductPayload {
  title: string;
  description: string;
  price: number;
  comparePrice: number | null;
  /** بیلد 024 — منسوخ؛ موجودی از انبار (InventoryItem) مدیریت می‌شود و در DB نوشته نمی‌شود */
  stock?: number;
  /** بیلد 024 — ردیابی موجودی این کالا (فقط وقتی انبار فروشگاه روشن است معنا دارد) */
  trackStock?: boolean;
  sku: string | null;
  photos: string[];
  categoryCode: string;
  tags: string[];
  isFeatured?: boolean;
}

export type ShopProductBulkAction = "activate" | "deactivate" | "delete" | "change-category";

/* ─────────── تخفیف‌ها ─────────── */

export interface ShopDiscount {
  id: string;
  title: string;
  type: "PERCENTAGE" | "FIXED";
  value: number;
  code: string | null;
  isCoupon: boolean;
  appliesTo: "ALL" | "SELECTED";
  productIds: string[];
  minSpend: number | null;
  maxUses: number | null;
  usedCount: number;
  validFrom: string | null;
  validTo: string | null;
  isActive: boolean;
  phase: "active" | "scheduled" | "expired" | "paused";
  createdAt: string;
}

export interface ShopDiscountCounts {
  active: number;
  scheduled: number;
  expired: number;
  all: number;
}

export interface ShopDiscountPayload {
  title: string;
  type: "PERCENTAGE" | "FIXED";
  value: number;
  code: string | null;
  isCoupon: boolean;
  appliesTo: "ALL" | "SELECTED";
  productIds: string[];
  minSpend: number | null;
  maxUses: number | null;
  validFrom: string | null;
  validTo: string | null;
}

/* ─────────── سفارش‌های محصول ─────────── */

export interface ShopOrderItemPreview {
  productTitle: string;
  productPhoto: string | null;
  quantity: number;
}

export interface ShopOrderListItem {
  id: string;
  orderNumber: string;
  status: string;
  statusLabel: string;
  escrowStatus: string;
  /** فقط پس از escrowStatus=HELD پر می‌شود — قانون ضد زد و بند */
  customerPhone: string | null;
  customerName: string;
  productTotal: number;
  productShipping: number;
  productDiscount: number;
  itemCount: number;
  itemPreviews: ShopOrderItemPreview[];
  moreItems: number;
  trackingNumber: string | null;
  createdAt: string;
  shippedAt: string | null;
  deliveredAt: string | null;
}

export interface ShopOrdersQuery {
  status?: "all" | "new" | "preparing" | "shipped" | "delivered" | "cancelled" | "active";
  q?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

export interface ShopOrdersPage {
  orders: ShopOrderListItem[];
  total: number;
  page: number;
  pageSize: number;
  lowStockThreshold: number;
}

export interface ShopOrderItem {
  id: string;
  productTitle: string;
  productPhoto: string | null;
  unitPrice: number;
  unitPriceAfterDiscount: number;
  quantity: number;
  lineTotal: number;
}

export interface ShopOrderTimelineEvent {
  id: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string;
  toStatusLabel: string;
  actorName: string | null;
  note: string | null;
  createdAt: string;
}

export interface ShopOrderObjection {
  id: string;
  reason: string;
  status: string;
  objectionType: string;
  createdAt: string;
}

export interface ShopOrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  statusLabel: string;
  escrowStatus: string;
  customerName: string;
  /** null تا نگهداری امانی */
  shippingPhone: string | null;
  shippingAddress: string | null;
  shippingNotes: string | null;
  shippingLocked: boolean;
  trackingNumber: string | null;
  productSubtotal: number;
  productShipping: number;
  productDiscount: number;
  productTotal: number;
  bnplRequested: boolean;
  internalNote: string;
  createdAt: string;
  shippedAt: string | null;
  deliveredAt: string | null;
  items: ShopOrderItem[];
  escrow: {
    amountCaptured: number;
    status: string;
    platformShareAmount: number;
    shopShareAmount: number;
  } | null;
  timeline: ShopOrderTimelineEvent[];
  objections: ShopOrderObjection[];
}

/* ─────────── داشبورد ─────────── */

export interface ShopDashboardData {
  shopName: string;
  profileStatus: string;
  kpis: {
    activeProducts: number;
    newOrders: number;
    lowStockCount: number;
    monthRevenue: number;
    activeDiscounts: number;
  };
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    productTotal: number;
    customerName: string;
    createdAt: string;
    items: Array<{ productTitle: string; quantity: number }>;
  }>;
  lowStockProducts: Array<{
    id: string;
    title: string;
    stock: number;
    cover: string | null;
    price: number;
  }>;
  activeDiscounts: Array<{
    id: string;
    title: string;
    type: "PERCENTAGE" | "FIXED";
    value: number;
    isCoupon: boolean;
  }>;
  quickLinks: {
    products: boolean;
    discounts: boolean;
    orders: boolean;
    installers: boolean;
    profile: boolean;
  };
}

/* ─────────── بدنه درخواست مشترک ─────────── */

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

function buildQueryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

/* ─────────── محصولات ─────────── */

export async function fetchShopProducts(query: ShopProductsQuery = {}): Promise<ShopProductsPage> {
  return requestJson<ShopProductsPage>(
    `/api/shop/products${buildQueryString({
      q: query.q,
      categoryCode: query.categoryCode,
      isActive: query.isActive,
      stockStatus: query.stockStatus,
      sort: query.sort,
      page: query.page,
      pageSize: query.pageSize,
    })}`,
  );
}

export async function fetchShopProduct(productId: string): Promise<ShopProduct> {
  const data = await requestJson<{ product: ShopProduct }>(
    `/api/shop/products/${encodeURIComponent(productId)}`,
  );
  return data.product;
}

export async function createShopProduct(payload: ShopProductPayload): Promise<{ id: string }> {
  const data = await requestJson<{ product: { id: string } }>("/api/shop/products", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return { id: data.product.id };
}

export async function updateShopProduct(
  productId: string,
  payload: Partial<ShopProductPayload>,
): Promise<{ id: string }> {
  const data = await requestJson<{ product: { id: string } }>(
    `/api/shop/products/${encodeURIComponent(productId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
  return { id: data.product.id };
}

export async function deleteShopProduct(productId: string): Promise<void> {
  await requestJson(`/api/shop/products/${encodeURIComponent(productId)}`, { method: "DELETE" });
}

export async function toggleShopProductActive(productId: string): Promise<{ isActive: boolean }> {
  return requestJson<{ isActive: boolean }>(
    `/api/shop/products/${encodeURIComponent(productId)}/toggle-active`,
    { method: "POST" },
  );
}

export async function bulkShopProducts(
  action: ShopProductBulkAction,
  productIds: string[],
  categoryCode?: string,
): Promise<{ affected: number }> {
  return requestJson<{ affected: number }>("/api/shop/products/bulk", {
    method: "POST",
    body: JSON.stringify({ action, productIds, categoryCode: categoryCode ?? null }),
  });
}

/** آپلود عکس محصول — ورودی dataURL خروجی compressImageTo200KB (JSON) */
export async function uploadShopProductPhoto(dataUrl: string): Promise<{ url: string; sizeKb: number }> {
  return requestJson<{ url: string; sizeKb: number }>("/api/shop/products/photo", {
    method: "POST",
    body: JSON.stringify({ dataUrl }),
  });
}

/* ─────────── تخفیف‌ها ─────────── */

export async function fetchShopDiscounts(
  status: "all" | "active" | "scheduled" | "expired" = "all",
  q = "",
): Promise<{ discounts: ShopDiscount[]; counts: ShopDiscountCounts; nowIso: string }> {
  return requestJson(
    `/api/shop/discounts${buildQueryString({ status, q })}`,
  );
}

export async function fetchShopDiscount(discountId: string): Promise<ShopDiscount> {
  const data = await requestJson<{ discount: ShopDiscount }>(
    `/api/shop/discounts/${encodeURIComponent(discountId)}`,
  );
  return data.discount;
}

export async function createShopDiscount(payload: ShopDiscountPayload): Promise<{ id: string }> {
  const data = await requestJson<{ discount: { id: string } }>("/api/shop/discounts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return { id: data.discount.id };
}

export async function updateShopDiscount(
  discountId: string,
  payload: Partial<ShopDiscountPayload>,
): Promise<{ id: string }> {
  const data = await requestJson<{ discount: { id: string } }>(
    `/api/shop/discounts/${encodeURIComponent(discountId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
  return { id: data.discount.id };
}

export async function deleteShopDiscount(discountId: string): Promise<void> {
  await requestJson(`/api/shop/discounts/${encodeURIComponent(discountId)}`, { method: "DELETE" });
}

export async function toggleShopDiscountActive(discountId: string): Promise<{ isActive: boolean }> {
  return requestJson<{ isActive: boolean }>(
    `/api/shop/discounts/${encodeURIComponent(discountId)}/toggle-active`,
    { method: "POST" },
  );
}

/* ─────────── سفارش‌های محصول ─────────── */

export async function fetchShopOrders(query: ShopOrdersQuery = {}): Promise<ShopOrdersPage> {
  return requestJson<ShopOrdersPage>(
    `/api/shop/orders${buildQueryString({
      status: query.status,
      q: query.q,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      page: query.page,
      pageSize: query.pageSize,
    })}`,
  );
}

export async function fetchShopOrderDetail(
  orderId: string,
): Promise<{ order: ShopOrderDetail; allowedTransitions: string[] }> {
  return requestJson(`/api/shop/orders/${encodeURIComponent(orderId)}`);
}

export async function updateShopOrderStatus(
  orderId: string,
  payload: {
    /** بدون status = فقط ذخیره یادداشت داخلی (سرور پشتیبانی می‌کند) */
    status?: "PREPARING" | "SHIPPED" | "DELIVERED" | "COMPLETED";
    trackingNumber?: string;
    internalNote?: string;
  },
): Promise<{ status?: string; noteSaved?: boolean }> {
  return requestJson(`/api/shop/orders/${encodeURIComponent(orderId)}/status`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function cancelShopOrder(orderId: string, reason: string): Promise<void> {
  await requestJson(`/api/shop/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

/* ─────────── داشبورد ─────────── */

export async function fetchShopDashboard(): Promise<ShopDashboardData> {
  return requestJson<ShopDashboardData>("/api/shop/dashboard");
}

/* ─────────── انبار اختیاری فروشگاه — بیلد 024 ─────────── */

export interface ShopInventorySettings {
  globalEnabled: boolean;
  shopInventoryEnabled: boolean;
  shopLowStockThresholdDefault: number | null;
  globalDefaultLowStockThreshold: number;
  showLowStockCount: boolean;
  reservationEnabled: boolean;
  reservationExpiryMinutes: number;
  outOfStockBehavior: "SHOW_BADGE" | "HIDE_FROM_SHOWCASE";
  bulkAdjustMaxItems: number;
}

export interface InventoryListItem {
  productId: string;
  title: string;
  sku: string | null;
  isActive: boolean;
  trackStock: boolean;
  onHand: number | null;
  reserved: number | null;
  available: number | null;
  threshold: number | null;
  status: "UNLIMITED" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
  label: string;
  lastMovementAt: string | null;
}

export interface InventoryListResponse {
  items: InventoryListItem[];
  total: number;
  page: number;
  pageSize: number;
  kpi: { tracked: number; low: number; out: number };
  inventoryActive: boolean;
  statusFilters: Record<string, string>;
  defaultThreshold: number;
  bulkAdjustMaxItems: number;
}

export interface InventoryMovementRow {
  id: string;
  productId: string;
  productTitle: string;
  sku: string | null;
  type: string;
  quantity: number;
  onHandAfter: number;
  reason: string | null;
  orderId: string | null;
  actorUserId: string;
  createdAt: string;
}

/** GET وضعیت انبار فروشگاه خودم */
export async function fetchShopInventorySettings(): Promise<ShopInventorySettings> {
  const data = await requestJson<{ inventory: ShopInventorySettings }>("/api/shop/inventory/settings");
  return data.inventory;
}

/** PATCH روشن/خاموش انبار + آستانه پیش‌فرض */
export async function updateShopInventorySettings(
  payload: { inventoryEnabled?: boolean; lowStockThresholdDefault?: number | null },
): Promise<{ shopInventoryEnabled: boolean; shopLowStockThresholdDefault: number | null }> {
  const data = await requestJson<{ inventory: { shopInventoryEnabled: boolean; shopLowStockThresholdDefault: number | null } }>(
    "/api/shop/inventory/settings",
    { method: "PATCH", body: JSON.stringify(payload) },
  );
  return data.inventory;
}

/** GET لیست اقلام انبار */
export async function fetchShopInventory(
  query: { q?: string; status?: string; page?: number; pageSize?: number } = {},
): Promise<InventoryListResponse> {
  return requestJson<InventoryListResponse>(
    `/api/shop/inventory${buildQueryString({ q: query.q, status: query.status, page: query.page, pageSize: query.pageSize })}`,
  );
}

/** GET اقلام کم‌موجود/ناموجود */
export async function fetchLowStock(): Promise<{ items: InventoryListItem[]; total: number }> {
  return requestJson<{ items: InventoryListItem[]; total: number }>("/api/shop/inventory/low-stock");
}

/** POST حرکت تک‌کالا */
export async function createInventoryMovement(payload: {
  productId: string;
  type: string;
  quantity: number;
  reason: string;
}): Promise<{ onHandAfter: number; delta: number }> {
  return requestJson<{ onHandAfter: number; delta: number }>("/api/shop/inventory/movements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/** GET کاردکس */
export async function fetchInventoryMovements(
  query: { productId?: string; from?: string; to?: string; page?: number; pageSize?: number } = {},
): Promise<{ movements: InventoryMovementRow[]; total: number; page: number; pageSize: number }> {
  return requestJson(`/api/shop/inventory/movements${buildQueryString({ ...query })}`);
}

/** POST ورود گروهی */
export async function bulkInventoryAdjust(
  items: { productId: string; type: "IN_PURCHASE" | "ADJUST_SET"; quantity: number; reason?: string }[],
): Promise<{
  okItems: { productId: string; onHandAfter: number }[];
  failed: { productId: string; code: string; message: string }[];
  maxAllowed: number;
}> {
  return requestJson("/api/shop/inventory/bulk", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
}

/** PATCH ردیابی موجودی یک محصول + موجودی اولیه + آستانه */
export async function updateProductTracking(
  productId: string,
  payload: { trackStock?: boolean; initialStock?: number; lowStockThreshold?: number | null },
): Promise<{ trackStock: boolean; onHand?: number }> {
  return requestJson(`/api/shop/products/${encodeURIComponent(productId)}/tracking`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

/** GET خروجی CSV انبار — دانلود مستقیم */
export function inventoryExportUrl(): string {
  return "/api/shop/inventory/export";
}
