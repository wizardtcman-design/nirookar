import { NextResponse } from "next/server";
import { getShopCategory, isValidShopCategoryCode } from "@shared/shop-categories";
import { getComplementShopCategoriesForShop, getTradesForShopCategory } from "@shared/trade-to-shop-map";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { writeAudit } from "@/server/audit";
import { refreshSearchRowSafely } from "@/server/search-indexer";

/**
 * GET/PATCH /api/shop/category — دسته فروشگاه (فروشگاه مکمل هر شغل) — بیلد ۰۱۸.
 * GET: دسته فعلی + پیشنهاد «فروشگاه‌های مکمل کسب‌وکار شما» (مسیر معکوس نقشه
 * شغل→فروشگاه) + فهرست شغل‌هایی که این دسته مکملشان است.
 * PATCH: تغییر دسته — در همه وضعیت‌های پرونده مجاز است (دست‌نخورده مدارک).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "این بخش فقط برای حساب فروشگاه فعال است." }, { status: 403 });
  }
  const profile = await db.shopProfile.findUnique({ where: { userId: session.id }, select: { categoryCode: true } });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل فروشگاه یافت نشد." }, { status: 404 });
  }

  const category = getShopCategory(profile.categoryCode);
  return NextResponse.json({
    ok: true,
    categoryCode: profile.categoryCode,
    category: category ?? null,
    /** فروشگاه‌های مکمل کسب‌وکار شما — کارت پنل فروشگاه */
    complementCategories: getComplementShopCategoriesForShop(profile.categoryCode),
    /** شغل‌هایی که این دسته مکملشان است */
    relatedTrades: getTradesForShopCategory(profile.categoryCode).map((trade) => ({
      key: trade.key,
      label: trade.label,
      emoji: trade.emoji ?? "",
      available: trade.available,
    })),
  });
}

export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "این عملیات فقط برای حساب فروشگاه فعال است." }, { status: 403 });
  }

  let body: { categoryCode?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const categoryCode = typeof body.categoryCode === "string" ? body.categoryCode.trim() : "";
  if (!isValidShopCategoryCode(categoryCode)) {
    return NextResponse.json({ ok: false, error: "دسته انتخاب‌شده معتبر نیست." }, { status: 400 });
  }

  const profile = await db.shopProfile.findUnique({ where: { userId: session.id } });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل فروشگاه یافت نشد." }, { status: 404 });
  }

  const updated = await db.shopProfile.update({
    where: { id: profile.id },
    data: { categoryCode },
  });

  await writeAudit({
    actorId: session.id,
    actorName: updated.shopName,
    actorRole: "shop",
    action: "SHOP_CATEGORY_UPDATED",
    entityType: "ShopProfile",
    entityId: updated.id,
    details: { from: profile.categoryCode, to: categoryCode },
  });

  // بیلد ۰۱۹ — دسته فروشگاه در ستون categoryTitle ایندکس جستجو نقش دارد
  void refreshSearchRowSafely(session.id);

  return NextResponse.json({
    ok: true,
    categoryCode,
    complementCategories: getComplementShopCategoriesForShop(categoryCode),
  });
}
