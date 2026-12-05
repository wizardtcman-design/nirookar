import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getShopCategoryLabel } from "@shared/shop-categories";
import { loadPlatformSettings } from "@/server/installer-view";

/**
 * GET /api/shops/[id]/products/[productId] — جزئیات عمومی محصول + مشابه‌ها (بیلد 022).
 *
 * شمارنده viewsCount به‌صورت «تجمیع هر ۶۰ ثانیه» به‌روز می‌شود (aggregate batch —
 * دستور مالک: بدون rate-limit per بازدید؛ شمارش در حافظه و flush دوره‌ای).
 * مشابه‌ها: همان categoryCode، حداکثر ۶ محصول فعال دیگر.
 */

/* ── batch شمارنده بازدید — flush هر ۶۰ ثانیه (تنظیم‌نشده = سقف مقاوم) ── */
const VIEW_FLUSH_MS = 60_000;
const viewBatch = new Map<string, number>();
let flushTimer: ReturnType<typeof setInterval> | null = null;

function recordProductView(productId: string): void {
  viewBatch.set(productId, (viewBatch.get(productId) ?? 0) + 1);
  if (!flushTimer) {
    flushTimer = setInterval(() => {
      void flushViewBatch();
    }, VIEW_FLUSH_MS);
    /* عدم مانع شدن از خروج پروسه */
    if (typeof flushTimer === "object" && "unref" in flushTimer) {
      (flushTimer as unknown as { unref: () => void }).unref();
    }
  }
}

async function flushViewBatch(): Promise<void> {
  const entries = [...viewBatch.entries()];
  viewBatch.clear();
  for (const [productId, count] of entries) {
    try {
      await db.product.update({
        where: { id: productId },
        data: { viewsCount: { increment: count } },
      });
    } catch {
      /* محصول حذف شده — نادیده */
    }
  }
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; productId: string }> }) {
  const { id, productId } = await params;

  const shopUser = await db.user.findFirst({
    where: { id, role: "shop", deletedAt: null, shopProfile: { status: "ACTIVE" } },
    include: { shopProfile: { select: { shopName: true, id: true } } },
  });
  if (!shopUser) {
    return NextResponse.json({ ok: false, error: "فروشگاه یافت نشد یا فعال نیست." }, { status: 404 });
  }

  const product = await db.product.findFirst({
    where: { id: productId, shopId: shopUser.id, isActive: true, deletedAt: null },
    include: { shop: { select: { createdAt: true } } },
  });
  if (!product) {
    return NextResponse.json({ ok: false, error: "محصول یافت نشد یا در دسترس نیست." }, { status: 404 });
  }

  recordProductView(product.id);

  const settings = await loadPlatformSettings();

  /* تخفیف‌های خودکار فعال روی این محصول — بهترین تخفیف (موتور مشترک) */
  const { computeBestDiscount, filterValidDiscounts } = await import("@shared/discount-engine");
  const discounts = await db.discount.findMany({ where: { shopId: shopUser.id, isActive: true } });
  const valid = filterValidDiscounts(
    discounts.map((d) => ({
      id: d.id,
      title: d.title,
      type: d.type as "PERCENTAGE" | "FIXED",
      value: d.value,
      code: d.code,
      isCoupon: d.isCoupon,
      appliesTo: d.appliesTo as "ALL" | "SELECTED",
      productIds: parseIds(d.productIds),
      minSpend: d.minSpend,
      maxUses: d.maxUses,
      usedCount: d.usedCount,
      validFrom: d.validFrom,
      validTo: d.validTo,
      isActive: d.isActive,
    })),
  );
  const auto = valid.filter((d) => !d.isCoupon);
  const engine = computeBestDiscount([{ productId: product.id, quantity: 1, price: product.price }], auto);
  const bestOff = engine.discountTotal;

  /* محصولات مشابه — همان دسته، حداکثر ۶ */
  const similar = await db.product.findMany({
    where: { shopId: shopUser.id, isActive: true, deletedAt: null, categoryCode: product.categoryCode, NOT: { id: product.id } },
    orderBy: [{ salesCount: "desc" }, { createdAt: "desc" }],
    take: 6,
    select: { id: true, title: true, price: true, comparePrice: true, photos: true, stock: true },
  });

  let photos: string[] = [];
  try {
    const parsed = JSON.parse(product.photos) as unknown;
    if (Array.isArray(parsed)) photos = parsed.map(String).filter(Boolean);
  } catch {
    photos = [];
  }
  let tags: string[] = [];
  try {
    const parsed = JSON.parse(product.tags) as unknown;
    if (Array.isArray(parsed)) tags = parsed.map(String).filter(Boolean);
  } catch {
    tags = [];
  }

  const { membershipFromCreatedAt } = await import("@/server/installer-view");
  const membership = membershipFromCreatedAt(product.shop.createdAt);

  const similarMapped = similar.map((row) => {
    let photoCover: string | null = null;
    try {
      const parsed = JSON.parse(row.photos) as unknown;
      if (Array.isArray(parsed)) photoCover = String(parsed[0] ?? "") || null;
    } catch {
      photoCover = null;
    }
    return {
      id: row.id,
      title: row.title,
      price: row.price,
      comparePrice: row.comparePrice,
      photoCover,
      stock: row.stock,
      inStock: row.stock > 0,
    };
  });

  return NextResponse.json(
    {
      ok: true,
      product: {
        id: product.id,
        title: product.title,
        description: product.description,
        price: product.price,
        comparePrice: product.comparePrice,
        /** بهترین تخفیف خودکار فعال — موتور مشترک (تخفیف‌ها جمع نمی‌شوند) */
        discountAmount: bestOff,
        priceAfterDiscount: product.price - bestOff,
        photos,
        tags,
        stock: product.stock,
        inStock: product.stock > 0,
        salesCount: product.salesCount,
        viewsCount: product.viewsCount,
        categoryCode: product.categoryCode,
        categoryTitle: getShopCategoryLabel(product.categoryCode),
        isFeatured: product.isFeatured,
        /** ارسال از تنظیمات — صفر هاردکد */
        shipping: {
          defaultCost: settings.shipping.defaultCost,
          freeMinSpend: settings.shipping.freeMinSpend,
        },
      },
      shop: {
        id: shopUser.id,
        shopProfileId: shopUser.shopProfile?.id ?? "",
        name: shopUser.shopProfile?.shopName ?? "فروشگاه نیروکار",
        membershipDays: membership.totalDays,
        membershipDurationText: membership.durationText,
        memberSinceJalali: membership.jalaliDate,
      },
      similar: similarMapped,
      bnpl: settings.bnpl.enabled
        ? { enabled: true, installmentsCount: settings.bnpl.installmentsCount, label: settings.bnpl.label }
        : { enabled: false, installmentsCount: 0, label: "" },
    },
    { headers: { "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } },
  );
}

function parseIds(raw: string | null): string[] {
  try {
    const parsed = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}
