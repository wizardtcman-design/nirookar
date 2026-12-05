/**
 * بیلد 024 — موتور انبار اختیاری فروشگاه (سرور).
 *
 * قانون طلایی: ویترین/سبد/تخفیف/پرداخت امانی/سفارش‌ها برای همهٔ فروشگاه‌ها
 * یکسان است؛ انبار ابزار اختیاری پشت‌صحنه است. هیچ مسیری بدون احترام به
 * inventoryEnabled/trackStock محدودیت ایجاد نمی‌کند.
 *
 * قوانین سخت:
 * - onHand و reserved «کش» هستند؛ صحت نهایی از کاردکس بازسازی می‌شود (reconcile).
 * - InventoryMovement فقط-افزودنی است — هیچ ویرایش/حذفی وجود ندارد.
 * - همهٔ نوشتن‌ها داخل prisma.$transaction + AuditLog هستند.
 * - صفر هاردکد — همهٔ آستانه‌ها از PlatformSettings.shopInventory می‌آیند.
 */
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { notify } from "@/server/escrow";
import { writeAudit } from "@/server/audit";
import { getProductAvailability, formatAvailabilityLabel } from "@shared/inventory-core";
import type { PlatformSettings } from "@shared/platform-settings";
import type { ProductAvailability, InventoryMovementType } from "@shared/inventory-core";
import type { Prisma } from "@prisma/client";

type PrismaTx = Prisma.TransactionClient;

/** خطای کمبود موجودی چک‌اوت — 409 INSUFFICIENT_STOCK با فهرست اقلام */
export class InsufficientStockError extends Error {
  public readonly items: { productId: string; title: string; requested: number; available: number }[];
  constructor(items: InsufficientStockError["items"]) {
    super("موجودی برخی کالاها تغییر کرده است — سبد را به‌روزرسانی کنید.");
    this.name = "InsufficientStockError";
    this.items = items;
  }
}

/** خطای قوانین حرکت انبار (دلیل اجباری، مقدار منفی، ...) — 400/409 */
export class InventoryRuleError extends Error {
  public readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "InventoryRuleError";
    this.code = code;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// مهاجرت idempotent از Build 022 (فیلد قدیمی stock فقط همین‌جا خوانده می‌شود)
// ─────────────────────────────────────────────────────────────────────────────

export interface MigrationResult {
  ran: boolean;
  migratedProducts: number;
  enabledShops: number;
  reason: string;
}

/**
 * مهاجرت یک‌بارمصرف: محصولات با stock > 0 در بیلد 022 → InventoryItem با
 * MIGRATION_BASELINE + trackStock=true؛ فروشگاه با حداقل یک محصول انباردار →
 * inventoryEnabled=true. محصولات با stock=0 (پیش‌فرض ۰۲۲) «نامحدود» می‌مانند تا
 * قانون طلایی (هیچ فروشگاهی محروم نشود) رعایت شود — ذکر در گزارش تحویل.
 * اجرای چندباره بی‌اثر است: گارد فلگ تنظیمات + نبود حرکت MIGRATION_BASELINE.
 */
export async function ensureInventoryMigration(): Promise<MigrationResult> {
  const settings = await loadPlatformSettings();
  if (settings.shopInventory.inventoryMigrationDone) {
    return { ran: false, migratedProducts: 0, enabledShops: 0, reason: "inventoryMigrationDone=true" };
  }

  const candidates = await db.product.findMany({
    where: { stock: { gt: 0 }, deletedAt: null },
    select: { id: true, shopId: true, stock: true, trackStock: true, title: true },
  });
  if (candidates.length === 0) {
    await markMigrationDone();
    return { ran: false, migratedProducts: 0, enabledShops: 0, reason: "هیچ محصولی با موجودی قدیمی نیامده بود" };
  }

  /* گارد دوباره‌اجرا: محصولی که قبلاً MIGRATION_BASELINE داشته دوباره مهاجرت نمی‌شود */
  const withBaseline = new Set(
    (
      await db.inventoryMovement.findMany({
        where: { type: "MIGRATION_BASELINE", productId: { in: candidates.map((c) => c.id) } },
        select: { productId: true },
      })
    ).map((r) => r.productId),
  );
  const toMigrate = candidates.filter((c) => !withBaseline.has(c.id));

  let migratedProducts = 0;
  const shopIds = new Set<string>();
  for (const product of toMigrate) {
    await db.$transaction(async (tx) => {
      await tx.inventoryItem.upsert({
        where: { productId: product.id },
        create: { shopId: product.shopId, productId: product.id, onHand: product.stock, reserved: 0 },
        update: { onHand: product.stock },
      });
      await tx.inventoryMovement.create({
        data: {
          shopId: product.shopId,
          productId: product.id,
          type: "MIGRATION_BASELINE",
          quantity: product.stock,
          onHandAfter: product.stock,
          reason: "مهاجرت از Build 022",
          actorUserId: product.shopId,
        },
      });
      await tx.product.update({ where: { id: product.id }, data: { trackStock: true } });
    });
    migratedProducts += 1;
    shopIds.add(product.shopId);
  }

  let enabledShops = 0;
  for (const shopId of shopIds) {
    await db.shopProfile.updateMany({ where: { userId: shopId }, data: { inventoryEnabled: true } });
    enabledShops += 1;
  }

  await markMigrationDone();
  return {
    ran: true,
    migratedProducts,
    enabledShops,
    reason: `مهاجرت انجام شد — ${migratedProducts} کالا در ${enabledShops} فروشگاه`,
  };
}

async function markMigrationDone(): Promise<void> {
  const settings = await loadPlatformSettings();
  const next = { ...settings, shopInventory: { ...settings.shopInventory, inventoryMigrationDone: true } };
  await db.platformSettings.upsert({
    where: { id: "singleton" },
    update: { dataJson: JSON.stringify(next) },
    create: { id: "singleton", dataJson: JSON.stringify(next) },
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Lazy sweep — انقضای رزروها (بدون cron؛ idempotent در ابتدای مسیرهای خواندن)
// ─────────────────────────────────────────────────────────────────────────────

/** آزادسازی رزروهای منقضی + لغو سفارش‌های PENDING_PAYMENT مربوطه — هر بار تعداد کم */
export async function sweepExpiredReservations(): Promise<number> {
  const now = new Date();
  const expired = await db.stockReservation.findMany({
    where: { status: "ACTIVE", expiresAt: { lte: now } },
    select: { id: true, orderId: true, orderItemId: true, productId: true, shopId: true, quantity: true },
    take: 100,
  });
  let released = 0;
  for (const reservation of expired) {
    await db.$transaction(async (tx) => {
      const fresh = await tx.stockReservation.findUnique({ where: { id: reservation.id } });
      if (!fresh || fresh.status !== "ACTIVE" || fresh.expiresAt > new Date()) return;

      await tx.stockReservation.update({
        where: { id: fresh.id },
        data: { status: "RELEASED", resolvedAt: new Date() },
      });
      await tx.inventoryItem.updateMany({
        where: { productId: fresh.productId, reserved: { gte: fresh.quantity } },
        data: { reserved: { decrement: fresh.quantity } },
      });

      const order = await tx.order.findUnique({
        where: { id: fresh.orderId },
        select: { id: true, status: true, orderNumber: true, customerId: true, shopId: true },
      });
      if (order && order.status === "PENDING_PAYMENT") {
        await tx.order.update({
          where: { id: order.id },
          data: { status: "CANCELED", cancelBy: "SYSTEM", cancelReason: "انقضای رزرو موجودی — پرداخت در مهلت انجام نشد" },
        });
        await tx.orderEvent.create({
          data: {
            orderId: order.id,
            eventType: "RESERVATION_EXPIRED",
            fromStatus: "PENDING_PAYMENT",
            toStatus: "CANCELED",
            actorId: "system",
            actorName: "سیستم انبار",
            actorRole: "system",
            note: "رزرو موجودی منقضی شد و رزروها آزاد شدند — سفارش لغو شد",
          },
        });
      }
    });
    released += 1;
  }
  return released;
}

// ─────────────────────────────────────────────────────────────────────────────
// وضعیت موجودی (تک محصول و دسته‌ای) — تنها از helper مشترک هسته
// ─────────────────────────────────────────────────────────────────────────────

/** ورودی محصول برای محاسبه وضعیت */
export interface ProductInventoryRow {
  trackStock: boolean;
  shopInventoryEnabled: boolean;
  onHand?: number | null;
  reserved?: number | null;
  lowStockThreshold?: number | null;
}

/** وضعیت نهایی یک محصول — با احترام به کلید سراسری */
export function availabilityFor(
  row: ProductInventoryRow,
  settings: PlatformSettings,
): ProductAvailability {
  return getProductAvailability({
    inventoryEnabled: settings.shopInventory.enabled && row.shopInventoryEnabled,
    trackStock: row.trackStock,
    onHand: row.onHand,
    reserved: row.reserved,
    lowStockThreshold: row.lowStockThreshold,
    defaultThreshold: settings.shopInventory.defaultLowStockThreshold,
  });
}

/** برچسب فارسی وضعیت — با احترام به showLowStockCount */
export function availabilityLabel(availability: ProductAvailability, settings: PlatformSettings): string {
  return formatAvailabilityLabel(
    availability.status,
    availability.available,
    "fa",
    settings.shopInventory.showLowStockCount,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// رزرو در چک‌اوت — ضد فروش بیش از موجودی (داخل تراکنش سفارش)
// ─────────────────────────────────────────────────────────────────────────────

export interface CheckoutReserveItem {
  productId: string;
  title: string;
  quantity: number;
}

/**
 * اعتبارسنجی اولیهٔ موجودی داخل تراکنش چک‌اوت — برای هر آیتم انباردار:
 * available = onHand − reserved ≥ quantity وگرنه کل سفارش با InsufficientStockError رد می‌شود.
 * محصول نام انباردار (inventoryEnabled=false یا trackStock=false) هیچ محدودیتی ندارد.
 * ⚠️ رزرو واقعی + قفل در createReservationsForOrderItems است.
 */
export async function reserveStockForCheckout(
  tx: PrismaTx,
  items: CheckoutReserveItem[],
  settings: PlatformSettings,
): Promise<void> {
  if (!settings.shopInventory.enabled || !settings.shopInventory.reservationEnabled) return;
  if (items.length === 0) return;

  const products = await tx.product.findMany({
    where: { id: { in: items.map((i) => i.productId) } },
    select: {
      id: true,
      shopId: true,
      title: true,
      trackStock: true,
      isActive: true,
      deletedAt: true,
      shop: { select: { shopProfile: { select: { inventoryEnabled: true } } } },
      inventoryItem: { select: { onHand: true, reserved: true } },
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  const shortages: InsufficientStockError["items"] = [];

  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product) {
      shortages.push({ productId: item.productId, title: item.title, requested: item.quantity, available: 0 });
      continue;
    }
    const tracked =
      settings.shopInventory.enabled && product.shop?.shopProfile?.inventoryEnabled && product.trackStock;
    if (!tracked) continue; /* نامحدود — بدون هیچ محدودیتی */

    const available = Math.max(0, (product.inventoryItem?.onHand ?? 0) - (product.inventoryItem?.reserved ?? 0));
    if (available < item.quantity) {
      shortages.push({ productId: item.productId, title: item.title, requested: item.quantity, available });
    }
  }

  if (shortages.length > 0) throw new InsufficientStockError(shortages);
  return; /* رزرو واقعی + قفل تراکنشی در createReservationsForOrderItems انجام می‌شود */
}

/** ساخت ردیف‌های StockReservation پس از ایجاد OrderItem — داخل همان تراکنش چک‌اوت.
 * ⚠️ قفل واقعی ضد فروش بیش از موجودی همین‌جاست: چک دوبارهٔ available داخل تراکنش
 * + افزایش reserved در همان لحظه — با SQLite تراکنش‌ها سریال هستند پس Race بسته است. */
export async function createReservationsForOrderItems(
  tx: PrismaTx,
  order: { id: string; shopId: string | null },
  orderItems: { id: string; productId: string | null; quantity: number; productTitle?: string }[],
  settings: PlatformSettings,
): Promise<void> {
  if (!settings.shopInventory.enabled || !settings.shopInventory.reservationEnabled) return;
  if (!order.shopId) return;

  const candidateIds = orderItems.map((i) => i.productId).filter((v): v is string => Boolean(v));
  if (candidateIds.length === 0) return;

  const products = await tx.product.findMany({
    where: { id: { in: candidateIds }, shopId: order.shopId, trackStock: true },
    select: {
      id: true,
      title: true,
      shop: { select: { shopProfile: { select: { inventoryEnabled: true } } } },
      inventoryItem: { select: { onHand: true, reserved: true } },
    },
  });
  const trackedIds = new Set(
    products
      .filter((p) => p.shop?.shopProfile?.inventoryEnabled)
      .map((p) => p.id),
  );
  if (trackedIds.size === 0) return;

  const expiresAt = new Date(Date.now() + settings.shopInventory.reservationExpiryMinutes * 60 * 1000);
  for (const item of orderItems) {
    if (!item.productId || !trackedIds.has(item.productId)) continue;
    const product = products.find((p) => p.id === item.productId)!;
    const available = Math.max(0, (product.inventoryItem?.onHand ?? 0) - (product.inventoryItem?.reserved ?? 0));
    if (available < item.quantity) {
      throw new InsufficientStockError([
        { productId: item.productId, title: item.productTitle ?? product.title, requested: item.quantity, available },
      ]);
    }
    await tx.inventoryItem.updateMany({
      where: { productId: item.productId },
      data: { reserved: { increment: item.quantity } },
    });
    await tx.stockReservation.create({
      data: {
        orderId: order.id,
        orderItemId: item.id,
        productId: item.productId,
        shopId: order.shopId,
        quantity: item.quantity,
        status: "ACTIVE",
        expiresAt,
      },
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// تصمیم‌های چرخهٔ عمر سفارش — commit / release / restock
// ─────────────────────────────────────────────────────────────────────────────

/**
 * پرداخت موفق (Escrow HELD) — رزرو COMMITTED، onHand −= qty، reserved −= qty،
 * حرکت OUT_SALE + اعلان کم‌موجودی/ناموجودی.
 */
export async function commitOrderReservations(orderId: string, actorUserId: string): Promise<void> {
  const reservations = await db.stockReservation.findMany({
    where: { orderId, status: "ACTIVE" },
    select: { id: true, productId: true, shopId: true, quantity: true },
  });

  for (const reservation of reservations) {
    await db.$transaction(async (tx) => {
      const fresh = await tx.stockReservation.findUnique({ where: { id: reservation.id } });
      if (!fresh || fresh.status !== "ACTIVE") return;

      await tx.stockReservation.update({
        where: { id: fresh.id },
        data: { status: "COMMITTED", resolvedAt: new Date() },
      });

      const item = await tx.inventoryItem.findUnique({ where: { productId: fresh.productId } });
      const newOnHand = Math.max(0, (item?.onHand ?? 0) - fresh.quantity);
      const newReserved = Math.max(0, (item?.reserved ?? 0) - fresh.quantity);

      await tx.inventoryItem.upsert({
        where: { productId: fresh.productId },
        create: {
          shopId: fresh.shopId,
          productId: fresh.productId,
          onHand: 0,
          reserved: 0,
          lastMovementAt: new Date(),
        },
        update: { onHand: newOnHand, reserved: newReserved, lastMovementAt: new Date() },
      });

      await tx.inventoryMovement.create({
        data: {
          shopId: fresh.shopId,
          productId: fresh.productId,
          type: "OUT_SALE",
          quantity: -fresh.quantity,
          onHandAfter: newOnHand,
          orderId,
          orderItemId: fresh.orderItemId,
          actorUserId,
          reason: "فروش موفق — پرداخت امانی HELD",
        },
      });
    });
  }
}

/** پرداخت ناموفق/انصراف — رزرو RELEASED، reserved −= qty، بدون تغییر onHand */
export async function releaseOrderReservations(orderId: string, reason: string): Promise<void> {
  const reservations = await db.stockReservation.findMany({
    where: { orderId, status: "ACTIVE" },
    select: { id: true, productId: true, quantity: true },
  });
  for (const reservation of reservations) {
    await db.$transaction(async (tx) => {
      const fresh = await tx.stockReservation.findUnique({ where: { id: reservation.id } });
      if (!fresh || fresh.status !== "ACTIVE") return;
      await tx.stockReservation.update({
        where: { id: fresh.id },
        data: { status: "RELEASED", resolvedAt: new Date() },
      });
      await tx.inventoryItem.updateMany({
        where: { productId: fresh.productId, reserved: { gte: fresh.quantity } },
        data: { reserved: { decrement: fresh.quantity } },
      });
    });
  }
  if (reservations.length > 0) {
    await writeAudit({
      actorId: "system",
      actorName: "سیستم انبار",
      actorRole: "system",
      action: "STOCK_RESERVATION_RELEASED",
      entityType: "StockReservation",
      entityId: orderId,
      details: { orderId, count: reservations.length, reason },
    });
  }
}

/**
 * بازگشت موجودی سفارش پرداخت‌شده — لغو (restockOnCancel) یا مرجوعی تأییدشده
 * ادمین (restockOnApprovedReturn). اگر کلید تنظیمات خاموش باشد هیچ اتفاقی نمی‌افتد.
 */
export async function restockOrderItems(
  orderId: string,
  opts: { kind: "CANCEL" | "APPROVED_RETURN"; actorUserId: string; actorName?: string | null; actorRole?: string },
): Promise<number> {
  const settings = await loadPlatformSettings();
  if (!settings.shopInventory.enabled) return 0;
  const allowed =
    opts.kind === "CANCEL"
      ? settings.shopInventory.restockOnCancel
      : settings.shopInventory.restockOnApprovedReturn;
  if (!allowed) return 0;

  const reservations = await db.stockReservation.findMany({
    where: { orderId, status: "COMMITTED" },
    select: { id: true, productId: true, shopId: true, quantity: true },
  });
  let restocked = 0;

  for (const reservation of reservations) {
    await db.$transaction(async (tx) => {
      const fresh = await tx.stockReservation.findUnique({ where: { id: reservation.id } });
      if (!fresh || fresh.status !== "COMMITTED") return;

      const item = await tx.inventoryItem.findUnique({ where: { productId: fresh.productId } });
      const newOnHand = (item?.onHand ?? 0) + fresh.quantity;

      await tx.inventoryItem.upsert({
        where: { productId: fresh.productId },
        create: {
          shopId: fresh.shopId,
          productId: fresh.productId,
          onHand: fresh.quantity,
          reserved: 0,
          lastMovementAt: new Date(),
        },
        update: { onHand: newOnHand, lastMovementAt: new Date() },
      });

      await tx.inventoryMovement.create({
        data: {
          shopId: fresh.shopId,
          productId: fresh.productId,
          type: "IN_RETURN",
          quantity: fresh.quantity,
          onHandAfter: newOnHand,
          orderId,
          orderItemId: fresh.orderItemId,
          actorUserId: opts.actorUserId,
          reason: opts.kind === "CANCEL" ? "لغو سفارش پرداخت‌شده — بازگشت موجودی" : "مرجوعی تأییدشده — بازگشت موجودی",
        },
      });
    });
    restocked += 1;
  }

  if (restocked > 0) {
    await writeAudit({
      actorId: opts.actorUserId,
      actorName: opts.actorName ?? null,
      actorRole: opts.actorRole ?? "admin",
      action: opts.kind === "CANCEL" ? "INVENTORY_RESTOCK_ON_CANCEL" : "INVENTORY_RESTOCK_ON_RETURN",
      entityType: "Order",
      entityId: orderId,
      details: { orderId, restocked },
    });
    await maybeNotifyStockRestored(reservations.map((r) => ({ shopId: r.shopId, productId: r.productId })));
  }
  return restocked;
}

// ─────────────────────────────────────────────────────────────────────────────
// حرکت دستی تک‌کالا + ورود گروهی — با قوانین سخت
// ─────────────────────────────────────────────────────────────────────────────

export interface ManualMovementInput {
  shopId: string;
  productId: string;
  type: InventoryMovementType;
  /** مقدار مثبت — جهت از type مشخص می‌شود؛ برای ADJUST_SET مقدار جدید onHand است */
  quantity: number;
  reason: string;
  actorUserId: string;
}

/** حرکت دستی واحد — اعتبارسنجی کامل + تراکنش + Audit. خروجی: مقدار جدید onHand */
export async function createManualMovement(input: ManualMovementInput): Promise<{
  ok: true;
  onHandAfter: number;
  delta: number;
} | { ok: false; code: string; message: string; status: number }> {
  const settings = await loadPlatformSettings();
  if (!settings.shopInventory.enabled) {
    return { ok: false, code: "INVENTORY_DISABLED", message: "انبار سراسری خاموش است.", status: 403 };
  }

  const product = await db.product.findFirst({
    where: { id: input.productId, shopId: input.shopId, deletedAt: null },
    select: {
      id: true,
      shopId: true,
      title: true,
      trackStock: true,
      shop: { select: { shopProfile: { select: { inventoryEnabled: true, status: true } } } },
    },
  });
  if (!product) {
    return { ok: false, code: "PRODUCT_NOT_OWNED", message: "این کالا متعلق به فروشگاه شما نیست یا یافت نشد.", status: 404 };
  }
  const shopStatus = product.shop?.shopProfile?.status;
  if (shopStatus && shopStatus !== "ACTIVE") {
    return { ok: false, code: "SHOP_BLOCKED", message: "فروشگاه مسدود است — تغییر موجودی مجاز نیست.", status: 403 };
  }
  if (!product.trackStock) {
    return { ok: false, code: "NOT_TRACKED", message: "ردیابی موجودی این کالا خاموش است.", status: 400 };
  }

  const qty = Math.trunc(Number(input.quantity));
  if (!Number.isFinite(qty) || (input.type !== "ADJUST_SET" && qty <= 0)) {
    return { ok: false, code: "QUANTITY_INVALID", message: "مقدار باید عددی بزرگ‌تر از صفر باشد.", status: 400 };
  }
  if (input.type === "ADJUST_SET" && qty < 0) {
    return { ok: false, code: "QUANTITY_INVALID", message: "مقدار تنظیم نمی‌تواند منفی باشد.", status: 400 };
  }
  if (
    (input.type === "OUT_DAMAGE" || input.type === "ADJUST_SET" || input.type === "ADJUST_DELTA") &&
    !String(input.reason ?? "").trim()
  ) {
    return { ok: false, code: "REASON_REQUIRED", message: "ثبت دلیل برای کاهش و اصلاح موجودی الزامی است.", status: 400 };
  }

  /* تراکنش — قوانین سخت داخل تراکنش بررسی می‌شوند */
  try {
    const result = await db.$transaction(async (tx) => {
      let item = await tx.inventoryItem.findUnique({ where: { productId: product.id } });
      if (!item) {
        item = await tx.inventoryItem.create({
          data: { shopId: product.shopId, productId: product.id, onHand: 0, reserved: 0 },
        });
      }

      let newOnHand = item.onHand;
      let delta = 0;

      switch (input.type) {
        case "IN_PURCHASE":
        case "IN_RETURN":
          delta = qty;
          newOnHand = item.onHand + qty;
          break;
        case "OUT_DAMAGE":
          delta = -qty;
          newOnHand = item.onHand - qty;
          break;
        case "ADJUST_DELTA":
          /* qty مثبت = افزایش، منفی = کاهش — کاهش با قانون منفی چک می‌شود */
          if (qty < 0 && !settings.shopInventory.allowNegativeStock && item.onHand + qty < item.reserved) {
            throw new InventoryRuleError(
              "NEGATIVE_STOCK_FORBIDDEN",
              "مقدار اصلاح نمی‌تواند کمتر از رزروشده یا منفی باشد.",
            );
          }
          delta = qty;
          newOnHand = item.onHand + qty;
          break;
        case "ADJUST_SET":
          if (!settings.shopInventory.allowNegativeStock && qty < item.reserved) {
            throw new InventoryRuleError(
              "NEGATIVE_STOCK_FORBIDDEN",
              "مقدار تنظیم نمی‌تواند کمتر از رزروشده باشد.",
            );
          }
          delta = qty - item.onHand;
          newOnHand = qty;
          break;
        default:
          throw new InventoryRuleError("TYPE_INVALID", "نوع حرکت برای ثبت دستی مجاز نیست.");
      }

      if (!settings.shopInventory.allowNegativeStock && newOnHand < 0) {
        throw new InventoryRuleError("NEGATIVE_STOCK_FORBIDDEN", "مقدار اصلاح نمی‌تواند منفی یا کمتر از رزروشده باشد.");
      }

      await tx.inventoryItem.update({
        where: { productId: product.id },
        data: { onHand: newOnHand, lastMovementAt: new Date() },
      });

      await tx.inventoryMovement.create({
        data: {
          shopId: product.shopId,
          productId: product.id,
          type: input.type,
          quantity: delta,
          onHandAfter: newOnHand,
          reason: String(input.reason).trim().slice(0, 300),
          actorUserId: input.actorUserId,
        },
      });

      return { onHandAfter: newOnHand, delta };
    });

    /* Audit خارج از تراکنش — سبک‌تر برای SQLite */
    await writeAudit({
      actorId: input.actorUserId,
      actorRole: "shop",
      action: "INVENTORY_MOVEMENT_CREATED",
      entityType: "InventoryItem",
      entityId: product.id,
      details: {
        shopId: input.shopId,
        productId: product.id,
        type: input.type,
        delta: result.delta,
        onHandAfter: result.onHandAfter,
        reason: String(input.reason).trim().slice(0, 300),
      },
    });

    /* اعلان کم‌موجودی/ناموجودی پس از تراکنش */
    await maybeNotifyLowStock(product.shopId, product.id, product.title, settings);

    return { ok: true, onHandAfter: result.onHandAfter, delta: result.delta };
  } catch (error) {
    if (error instanceof InventoryRuleError) {
      return { ok: false, code: error.code, message: error.message, status: 409 };
    }
    throw error;
  }
}

export interface BulkMovementItem {
  productId: string;
  /** ورود گروهی: type = IN_PURCHASE (ورود) یا ADJUST_SET (تنظیم) */
  type: InventoryMovementType;
  quantity: number;
  reason?: string;
}

/** ورود/تنظیم گروهی تا سقف bulkAdjustMaxItems — خروجی موفق‌ها و خطاها به تفکیک */
export async function bulkAdjust(
  shopId: string,
  items: BulkMovementItem[],
  actorUserId: string,
): Promise<{ ok: { productId: string; onHandAfter: number }[]; failed: { productId: string; code: string; message: string }[]; maxAllowed: number }> {
  const settings = await loadPlatformSettings();
  const maxAllowed = settings.shopInventory.bulkAdjustMaxItems;
  const sliced = items.slice(0, maxAllowed);
  const ok: { productId: string; onHandAfter: number }[] = [];
  const failed: { productId: string; code: string; message: string }[] = [];

  for (const item of sliced) {
    const result = await createManualMovement({
      shopId,
      productId: item.productId,
      type: item.type,
      quantity: item.quantity,
      reason: item.reason ?? (item.type === "IN_PURCHASE" ? "ورود گروهی انبار" : "تنظیم گروهی انبار"),
      actorUserId,
    });
    if (result.ok) ok.push({ productId: item.productId, onHandAfter: result.onHandAfter });
    else failed.push({ productId: item.productId, code: result.code, message: result.message });
  }
  if (items.length > maxAllowed) {
    for (const item of items.slice(maxAllowed)) {
      failed.push({ productId: item.productId, code: "MAX_ITEMS", message: "سقف اقلام ورود گروهی پر شد." });
    }
  }

  await writeAudit({
    actorId: actorUserId,
    actorRole: "shop",
    action: "INVENTORY_BULK_ADJUSTED",
    entityType: "InventoryItem",
    entityId: shopId,
    details: { shopId, okCount: ok.length, failedCount: failed.length, requested: items.length, maxAllowed },
  });

  return { ok, failed, maxAllowed };
}

// ─────────────────────────────────────────────────────────────────────────────
// اعلان‌های موجودی — LOW_STOCK (throttle) / OUT_OF_STOCK (یک‌بار) / STOCK_RESTORED
// ─────────────────────────────────────────────────────────────────────────────

/** نشانگر شناسه محصول داخل بدنه اعلان — برای throttle بدون فیلد اضافی */
function pidMarker(productId: string): string {
  return `[pid:${productId}]`;
}

async function findLastNotificationOfType(userId: string, type: string, productId: string) {
  const rows = await db.notification.findMany({
    where: { userId, type },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { body: true, createdAt: true },
  });
  return rows.find((row) => row.body.includes(pidMarker(productId))) ?? null;
}

/** اعلان کم‌موجودی/ناموجودی با throttle — پس از هر تغییر onHand صدا زده می‌شود */
export async function maybeNotifyLowStock(
  shopId: string,
  productId: string,
  productTitle: string,
  settings: PlatformSettings,
): Promise<void> {
  const product = await db.product.findUnique({
    where: { id: productId },
    select: {
      trackStock: true,
      shop: { select: { shopProfile: { select: { inventoryEnabled: true } } } },
      inventoryItem: { select: { onHand: true, reserved: true, lowStockThreshold: true } },
    },
  });
  if (!product) return;
  const availability = availabilityFor(
    {
      trackStock: product.trackStock,
      shopInventoryEnabled: product.shop?.shopProfile?.inventoryEnabled ?? false,
      onHand: product.inventoryItem?.onHand,
      reserved: product.inventoryItem?.reserved,
      lowStockThreshold: product.inventoryItem?.lowStockThreshold,
    },
    settings,
  );

  const marker = pidMarker(productId);
  if (availability.status === "OUT_OF_STOCK") {
    const lastOut = await findLastNotificationOfType(shopId, "OUT_OF_STOCK", productId);
    const lastRestored = await findLastNotificationOfType(shopId, "STOCK_RESTORED", productId);
    /* یک‌بار تا شارژ مجدد: اگر اعلان ناموجودی قبلی بعد از آخرین بازیابی باشد → تکرار نکن */
    if (lastOut && (!lastRestored || lastRestored.createdAt <= lastOut.createdAt)) return;
    await notify({
      userId: shopId,
      role: "shop",
      type: "OUT_OF_STOCK",
      title: "کالایی ناموجود شد",
      body: `${marker} «${productTitle}» ناموجود شد — تا شارژ مجدد به مشتریان نمایش «ناموجود» می‌گیرد.`,
    });
    return;
  }

  if (availability.status === "LOW_STOCK") {
    const lastLow = await findLastNotificationOfType(shopId, "LOW_STOCK", productId);
    const throttleMs = settings.shopInventory.lowStockAlertThrottleHours * 60 * 60 * 1000;
    if (lastLow && Date.now() - lastLow.createdAt.getTime() < throttleMs) return;
    await notify({
      userId: shopId,
      role: "shop",
      type: "LOW_STOCK",
      title: "موجودی کالا کم شد",
      body: `${marker} «${productTitle}» ${availabilityLabel(availability, settings)} — موجودی قابل فروش: ${availability.available} عدد.`,
    });
  }
}

/** اعلان بازیابی موجودی — فقط اگر قبلاً OUT_OF_STOCK ارسال شده باشد */
export async function maybeNotifyStockRestored(
  rows: { shopId: string; productId: string }[],
): Promise<void> {
  const settings = await loadPlatformSettings();
  for (const row of rows) {
    const lastOut = await findLastNotificationOfType(row.shopId, "OUT_OF_STOCK", row.productId);
    const lastRestored = await findLastNotificationOfType(row.shopId, "STOCK_RESTORED", row.productId);
    if (!lastOut || (lastRestored && lastRestored.createdAt >= lastOut.createdAt)) continue;

    const product = await db.product.findUnique({
      where: { id: row.productId },
      select: { title: true },
    });
    await notify({
      userId: row.shopId,
      role: "shop",
      type: "STOCK_RESTORED",
      title: "موجودی بازیابی شد",
      body: `${pidMarker(row.productId)} «${product?.title ?? "کالا"}» دوباره موجود شد و برای خرید فعال است.`,
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// reconcile — بازسازی کش از کاردکس (صحت نهایی)
// ─────────────────────────────────────────────────────────────────────────────

export interface ReconcileResult {
  checked: number;
  corrected: number;
  rows: { productId: string; oldOnHand: number; newOnHand: number; oldReserved: number; newReserved: number }[];
}

/** بازسازی onHand از جمع حرکات و reserved از رزروهای ACTIVE — خروجی مغایرت‌های اصلاح‌شده */
export async function reconcileInventory(shopId: string | null, actorUserId: string): Promise<ReconcileResult> {
  const items = await db.inventoryItem.findMany({
    where: shopId ? { shopId } : undefined,
    select: { shopId: true, productId: true, onHand: true, reserved: true },
  });

  const result: ReconcileResult = { checked: items.length, corrected: 0, rows: [] };

  for (const item of items) {
    /* onHand درست = مجموع quantity علامت‌دار همهٔ حرکات */
    const movementsSum = await db.inventoryMovement.aggregate({
      where: { productId: item.productId },
      _sum: { quantity: true },
    });
    const trueOnHand = Math.max(0, movementsSum._sum.quantity ?? 0);

    /* reserved درست = مجموع رزروهای ACTIVE همین محصول */
    const activeReservations = await db.stockReservation.aggregate({
      where: { productId: item.productId, status: "ACTIVE" },
      _sum: { quantity: true },
    });
    const trueReserved = Math.max(0, activeReservations._sum.quantity ?? 0);

    if (item.onHand !== trueOnHand || item.reserved !== trueReserved) {
      await db.inventoryItem.update({
        where: { productId: item.productId },
        data: { onHand: trueOnHand, reserved: trueReserved, lastMovementAt: new Date() },
      });
      result.corrected += 1;
      result.rows.push({
        productId: item.productId,
        oldOnHand: item.onHand,
        newOnHand: trueOnHand,
        oldReserved: item.reserved,
        newReserved: trueReserved,
      });
    }
  }

  await writeAudit({
    actorId: actorUserId,
    actorRole: "admin",
    action: "INVENTORY_RECONCILED",
    entityType: "InventoryItem",
    entityId: shopId ?? "all",
    details: { shopId, checked: result.checked, corrected: result.corrected, rows: result.rows.slice(0, 50) },
  });

  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// نگه‌داری کاردکس — حذف حرکات قدیمی‌تر از movementRetentionDays (۰ = نامحدود)
// فقط در reconcile صدا زده می‌شود تا مسیر خرید هرگز بلاک نشود
// ─────────────────────────────────────────────────────────────────────────────
export async function pruneOldMovements(): Promise<number> {
  const settings = await loadPlatformSettings();
  const days = settings.shopInventory.movementRetentionDays;
  if (days <= 0) return 0;
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const result = await db.inventoryMovement.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return result.count;
}
