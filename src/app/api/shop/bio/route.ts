import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { writeAudit } from "@/server/audit";
import { refreshSearchRowSafely } from "@/server/search-indexer";

/**
 * PATCH /api/shop/bio — ویرایش توضیح عمومی فروشگاه (بیو) — بیلد ۰۱۹.
 *
 * بیو در پروفایل عمومی فروشگاه و ستون description ایندکس جستجوی FTS5 استفاده
 * می‌شود. در همه وضعیت‌های پرونده مجاز است (دست‌نخورده مدارک). حد مجاز:
 * ۵۰۰ کاراکتر — همان محدوده‌ای که در ایندکس جستجو بریده نمی‌شود.
 */
export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "این عملیات فقط برای حساب فروشگاه فعال است." }, { status: 403 });
  }

  let body: { bio?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const bio = typeof body.bio === "string" ? body.bio.trim() : "";
  if (bio.length > 500) {
    return NextResponse.json({ ok: false, error: "توضیح فروشگاه حداکثر ۵۰۰ کاراکتر است." }, { status: 400 });
  }

  const profile = await db.shopProfile.findUnique({ where: { userId: session.id } });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل فروشگاه یافت نشد." }, { status: 404 });
  }

  const updated = await db.shopProfile.update({
    where: { id: profile.id },
    data: { bio: bio || null },
  });

  await writeAudit({
    actorId: session.id,
    actorName: updated.shopName,
    actorRole: "shop",
    action: "SHOP_BIO_UPDATED",
    entityType: "ShopProfile",
    entityId: updated.id,
    details: { bioLength: bio.length },
  });

  // بیلد ۰۱۹ — تازه‌سازی ردیف جستجو (ستون description تغییر می‌کند)
  void refreshSearchRowSafely(session.id);

  return NextResponse.json({ ok: true, bio: updated.bio ?? "" });
}
