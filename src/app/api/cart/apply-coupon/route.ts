import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { computeBestDiscount, filterValidDiscounts, type EngineDiscount } from "@shared/discount-engine";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";

/**
 * POST /api/cart/apply-coupon — اعتبارسنجی کد کوپن روی سبد (بیلد 022، بخش ۴.۳).
 *
 * کوپن روی همه گروه‌های فروشگاهی که محصول مشمول دارند امتحان می‌شود؛
 * پاسخ: { valid, discountAmount, newTotal, appliedShopIds }.
 */
export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json({ ok: false, error: "سبد خرید فقط با حساب مشتری فعال است." }, { status: 403 });
  }

  let body: { code?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }
  const code = String(body.code ?? "").trim().toUpperCase();
  if (!code) {
    return NextResponse.json({ ok: false, error: "کد تخفیف را وارد کنید." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();

  const items = await db.cartItem.findMany({
    where: { customerId: session.id },
    include: {
      product: {
        select: { id: true, price: true, isActive: true, shopId: true, deletedAt: true, shop: { select: { shopProfile: { select: { status: true } } } } },
      },
    },
  });
  const liveItems = items.filter(
    (item) => item.product.isActive && !item.product.deletedAt && item.product.shop.shopProfile?.status === "ACTIVE",
  );
  if (liveItems.length === 0) {
    return NextResponse.json({ ok: false, valid: false, error: "سبد خرید شما خالی است." }, { status: 400 });
  }

  /* کوپن باید در یکی از فروشگاه‌های سبد موجود باشد */
  const shopIds = [...new Set(liveItems.map((item) => item.product.shopId))];
  const discounts = await db.discount.findMany({ where: { shopId: { in: shopIds }, isActive: true, code } });

  const matching = discounts.find((d) => (d.code ?? "").toUpperCase() === code);
  if (!matching) {
    return NextResponse.json({ ok: true, valid: false, error: "کد تخفیف معتبر نیست یا به این سبد تعلق ندارد." });
  }
  if (!filterValidDiscounts([engineFromDb(matching)]).length) {
    return NextResponse.json({ ok: true, valid: false, error: "این کد تخفیف منقضی شده یا سهمیه آن به پایان رسیده است." });
  }

  /* اعمال کوپن روی همه اقلام همان فروشگاه */
  const shopItems = liveItems.filter((item) => item.product.shopId === matching.shopId);
  const engineDiscounts = await db.discount.findMany({ where: { shopId: matching.shopId, isActive: true } });
  const engine = computeBestDiscount(
    shopItems.map((item) => ({ productId: item.product.id, quantity: item.quantity, price: item.product.price })),
    engineDiscounts.map(engineFromDb),
    { couponCode: code },
  );

  if (engine.discountTotal === 0) {
    return NextResponse.json({
      ok: true,
      valid: false,
      error: matching.minSpend
        ? `این کد برای خرید بالای ${matching.minSpend.toLocaleString("fa-IR")} تومان از فروشگاه معتبر است.`
        : "این کد به محصولات سبد شما تعلق ندارد.",
    });
  }

  const shipping = engine.finalSubtotal >= settings.shipping.freeMinSpend ? 0 : settings.shipping.defaultCost;

  return NextResponse.json({
    ok: true,
    valid: true,
    discountTitle: matching.title,
    discountAmount: engine.discountTotal,
    subtotal: engine.subtotal,
    newTotal: engine.finalSubtotal + shipping,
    appliedShopIds: [matching.shopId],
  });
}

/** تبدیل رکورد DB به شکل موتور تخفیف */
function engineFromDb(d: {
  id: string;
  title: string;
  type: string;
  value: number;
  code: string | null;
  isCoupon: boolean;
  appliesTo: string;
  productIds: string | null;
  minSpend: number | null;
  maxUses: number | null;
  usedCount: number;
  validFrom: Date | null;
  validTo: Date | null;
  isActive: boolean;
}): EngineDiscount {
  let productIds: string[] = [];
  try {
    const parsed = JSON.parse(d.productIds ?? "[]") as unknown;
    if (Array.isArray(parsed)) productIds = parsed.map(String).filter(Boolean);
  } catch {
    productIds = [];
  }
  return {
    id: d.id,
    title: d.title,
    type: d.type as "PERCENTAGE" | "FIXED",
    value: d.value,
    code: d.code,
    isCoupon: d.isCoupon,
    appliesTo: d.appliesTo as "ALL" | "SELECTED",
    productIds,
    minSpend: d.minSpend,
    maxUses: d.maxUses,
    usedCount: d.usedCount,
    validFrom: d.validFrom,
    validTo: d.validTo,
    isActive: d.isActive,
  };
}
