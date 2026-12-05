import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import type { PlatformSettings } from "@shared/platform-settings";
import { refreshProductRowSafely } from "@/server/search-indexer";
/* بیلد 024 — notify به src/server/inventory.ts منتقل شد */

/**
 * لایه سرور بازار باسلامی — بیلد 022.
 *
 * گارد فروشگاه، مطلع‌سازی موجودی، پاک‌سازی سبد منقضی و lazy cron سفارش‌های
 * پرداخت‌نشده. هیچ عدد تجاری اینجا هاردکد نیست — همه از PlatformSettings
 * (product / cart / shipping / shopRevenueModel) خوانده می‌شود.
 */

export interface ShopGuardOk {
  ok: true;
  session: { id: string; role: string; displayName: string };
  profile: {
    id: string;
    userId: string;
    shopName: string;
    status: string;
    categoryCode: string;
    /* بیلد 024 — کلیدهای انبار اختیاری */
    inventoryEnabled: boolean;
    lowStockThresholdDefault: number | null;
  };
  settings: PlatformSettings;
}
export interface ShopGuardFail {
  ok: false;
  response: NextResponse;
}

/** گارد پنل فروشگاه — نقش shop + پرونده موجود + تنظیمات */
export async function requireShopSession(): Promise<ShopGuardOk | ShopGuardFail> {
  const { getSessionUser } = await import("@/server/session");
  const session = await getSessionUser();
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 }),
    };
  }
  if (session.role !== "shop") {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "این بخش فقط برای حساب فروشگاه فعال است." }, { status: 403 }),
    };
  }
  const profile = await db.shopProfile.findUnique({
    where: { userId: session.id },
    select: {
      id: true,
      userId: true,
      shopName: true,
      status: true,
      categoryCode: true,
      /* بیلد 024 — کلیدهای انبار اختیاری */
      inventoryEnabled: true,
      lowStockThresholdDefault: true,
    },
  });
  if (!profile) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "پروفایل فروشگاه یافت نشد." }, { status: 404 }),
    };
  }
  const settings = await loadPlatformSettings();
  return { ok: true, session, profile, settings };
}

/** برای «ساخت/ویرایش» محصول و تخفیف، فروشگاه باید ACTIVE باشد (دستور مالک بخش ۱۲) */
export function shopActiveGuard(
  profile: { status: string; shopName: string },
): NextResponse | null {
  if (profile.status !== "ACTIVE") {
    return NextResponse.json(
      { ok: false, error: "فروشگاه شما هنوز تأیید نشده است — پس از فعال شدن پرونده می‌توانید محصول/تخفیف ثبت کنید." },
      { status: 403 },
    );
  }
  return null;
}

/** اعلان موجودی قدیمی حذف شد — بیلد 024 اعلان‌های LOW_STOCK/OUT_OF_STOCK با throttle در src/server/inventory.ts */

/** همگام‌سازی امن ایندکس FTS محصول — خطا جریان اصلی را نمی‌شکند */
export async function refreshProductSearchRow(productId: string): Promise<void> {
  await refreshProductRowSafely(productId);
}

/** پاک‌سازی اقلام سبد قدیمی‌تر از settings.cart.expiryDays — lazy cron سبک */
export async function cleanupExpiredCartItems(): Promise<void> {
  try {
    const settings = await loadPlatformSettings();
    const cutoff = new Date(Date.now() - settings.cart.expiryDays * 24 * 60 * 60 * 1000);
    await db.cartItem.deleteMany({ where: { updatedAt: { lt: cutoff } } });
  } catch (error) {
    console.error("[shop-products] cart cleanup failed:", error);
  }
}

/**
 * lazy cron سفارش‌های محصول پرداخت‌نشده — سفارش PENDING_PAYMENT که نیت
 * پرداختش منقضی/ناموفق است، لغو و موجودی رزرو‌شده برگردانده می‌شود.
 * الگوی auto-approve: با اولین فراخوانی هر endpoint فروشگاه اجرا می‌شود.
 */
export async function cancelStaleProductOrders(): Promise<void> {
  try {
    const stale = await db.order.findMany({
      where: {
        orderType: "PRODUCT",
        status: "PENDING_PAYMENT",
        createdAt: { lt: new Date(Date.now() - 60 * 60 * 1000) },
      },
      include: { items: true, paymentIntents: { orderBy: { createdAt: "desc" }, take: 1 } },
      take: 20,
    });

    for (const order of stale) {
      const intent = order.paymentIntents[0];
      const intentStillAlive =
        intent && intent.status === "INITIATED" && intent.expiresAt.getTime() > Date.now();
      if (intentStillAlive) continue;

      await db.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: order.id },
          data: { status: "CANCELLED", cancelReason: "عدم پرداخت در مهلت مقرر", cancelBy: "system" },
        });
        /* برگرداندن موجودی رزروشده */
        for (const item of order.items) {
          if (!item.productId) continue;
          await tx.product.updateMany({
            where: { id: item.productId },
            data: { stock: { increment: item.quantity } },
          });
        }
        /* کوچک‌کردن شمارنده استفاده تخفیف‌ها */
        const discountIds = [...new Set(order.items.map((i) => i.discountId).filter((v): v is string => Boolean(v)))];
        for (const discountId of discountIds) {
          await tx.discount.updateMany({
            where: { id: discountId, usedCount: { gt: 0 } },
            data: { usedCount: { decrement: 1 } },
          });
        }
        await tx.orderEvent.create({
          data: {
            orderId: order.id,
            eventType: "CANCELLED",
            fromStatus: "PENDING_PAYMENT",
            toStatus: "CANCELLED",
            actorId: null,
            actorName: "سیستم",
            actorRole: "SYSTEM",
            note: "سفارش به‌دلیل عدم پرداخت در مهلت مقرر لغو شد و موجودی محصولات آزاد گردید.",
          },
        });
      });
    }
  } catch (error) {
    console.error("[shop-products] stale order cleanup failed:", error);
  }
}

/** محاسبه کارمزد پلتفرم از سفارش محصول — طبق settings.shopRevenueModel */
export function computeProductCommission(
  productTotal: number,
  settings: PlatformSettings,
): { platformShareAmount: number; shopShareAmount: number; commissionPercentSnapshot: number; shopSharePercentSnapshot: number } {
  const model = settings.shopRevenueModel;
  if (model.mode === "PRODUCT_COMMISSION") {
    const platformShareAmount = Math.floor((productTotal * model.percent) / 100);
    return {
      platformShareAmount,
      shopShareAmount: productTotal - platformShareAmount,
      commissionPercentSnapshot: model.percent,
      shopSharePercentSnapshot: 100 - model.percent,
    };
  }
  /* FREE / SUBSCRIPTION — کارمزد صفر؛ اشتراک در بیلد 023 صورتحساب می‌شود */
  return {
    platformShareAmount: 0,
    shopShareAmount: productTotal,
    commissionPercentSnapshot: 0,
    shopSharePercentSnapshot: 100,
  };
}

/** هزینه ارسال هر سفارش محصول — از تنظیمات (سقف رایگان هم) */
export function computeShippingCost(subtotalAfterDiscount: number, settings: PlatformSettings): number {
  if (subtotalAfterDiscount >= settings.shipping.freeMinSpend) return 0;
  return settings.shipping.defaultCost;
}

/** ذخیره عکس محصول در public/uploads/products/{shopId}/ — برگرداندن URL عمومی */
export async function saveProductPhotoFile(
  shopId: string,
  fileName: string,
  bytes: Uint8Array,
): Promise<string> {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const path = await import("node:path");
  const dir = path.join(process.cwd(), "public", "uploads", "products", shopId);
  await mkdir(dir, { recursive: true });
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const filePath = path.join(dir, safeName);
  await writeFile(filePath, bytes);
  return `/uploads/products/${shopId}/${safeName}`;
}
