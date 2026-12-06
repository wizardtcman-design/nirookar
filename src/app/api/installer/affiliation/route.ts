import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { writeAudit } from "@/server/audit";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * درخواست اتصال نصاب به فروشگاه — بیلد 013 (دستور مالک).
 *
 * GET  — لیست فروشگاه‌های ACTIVE موجود + وضعیت درخواست‌های خود نصاب
 * POST — ارسال درخواست اتصال { shopId } → PENDING؛ تأیید نهایی این بیلد فقط
 *        با ادمین است (برچسب فروشگاه وابسته پس از APPROVED در ویترین می‌نشیند).
 *
 * قواعد صادقانه:
 * - هر نصاب فقط یک درخواست PENDING هم‌زمان دارد؛
 * - تا وقتی APPROVED نشده، پروفایل عمومی برچسب فروشگاه ندارد؛
 * - اگر نصاب قبلاً APPROVED داشته، درخواست جدید ممنوع است (ابتدا باید ادمین
 *   درخواست قبلی را رد کند یا تغییر دهد).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "درخواست اتصال فقط برای حساب نصاب فعال است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  const profile = await db.installerProfile.findUnique({ where: { userId: session.id } });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const shops = await db.shopProfile.findMany({
    where: { status: "ACTIVE" },
    orderBy: { shopName: "asc" },
    select: { id: true, shopName: true, address: true },
  });

  const myRequests = await db.affiliationRequest.findMany({
    where: { installerId: profile.id },
    orderBy: { createdAt: "desc" },
    include: { shopProfile: { select: { shopName: true } } },
  });

  return NextResponse.json({
    ok: true,
    shops: shops.map((shop) => ({
      id: shop.id,
      shopName: shop.shopName,
    })),
    currentAffiliatedShopName: profile.affiliatedShopName,
    requests: myRequests.map((request) => ({
      id: request.id,
      shopId: request.shopId,
      shopName: request.shopProfile.shopName,
      status: request.status,
      createdAt: request.createdAt.toISOString(),
      decidedAt: request.decidedAt ? request.decidedAt.toISOString() : null,
    })),
  });
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "درخواست اتصال فقط برای حساب نصاب فعال است." }, { status: 403 });
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return transportBlock;


  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const shopId = typeof body.shopId === "string" ? body.shopId.trim() : "";
  if (!shopId) {
    return NextResponse.json({ ok: false, error: "فروشگاه مورد نظر را انتخاب کنید" }, { status: 400 });
  }

  const profile = await db.installerProfile.findUnique({ where: { userId: session.id } });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
  }

  const shop = await db.shopProfile.findUnique({ where: { id: shopId } });
  if (!shop || shop.status !== "ACTIVE") {
    return NextResponse.json({ ok: false, error: "این فروشگاه در حال حاضر فعال نیست." }, { status: 404 });
  }

  const existingApproved = await db.affiliationRequest.findFirst({
    where: { installerId: profile.id, status: "APPROVED" },
  });
  if (existingApproved) {
    return NextResponse.json(
      { ok: false, error: "شما قبلاً به یک فروشگاه متصل شده‌اید؛ تغییر اتصال فقط با رسیدگی ادمین ممکن است." },
      { status: 400 },
    );
  }

  const existingPending = await db.affiliationRequest.findFirst({
    where: { installerId: profile.id, status: "PENDING" },
  });
  if (existingPending) {
    return NextResponse.json(
      { ok: false, error: "یک درخواست اتصال در انتظار بررسی دارید؛ لطفاً منتظر نتیجه بمانید." },
      { status: 400 },
    );
  }

  const created = await db.affiliationRequest.create({
    data: { installerId: profile.id, shopId: shop.id, status: "PENDING" },
  });

  await writeAudit({
    actorId: session.id,
    actorName: profile.fullName,
    actorRole: "installer",
    action: "AFFILIATION_REQUEST_SENT",
    entityType: "AffiliationRequest",
    entityId: created.id,
    details: { shopName: shop.shopName },
  });

  return NextResponse.json({
    ok: true,
    request: { id: created.id, shopId: shop.id, shopName: shop.shopName, status: created.status },
  });
}
