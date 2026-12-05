import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { validateDiscountForm } from "@shared/shop-products";
import { requireShopSession, shopActiveGuard } from "@/server/shop-products";

/**
 * GET /api/shop/discounts — لیست تخفیف‌های فروشگاه خودم (بیلد 022).
 * فیلتر وضعیت: all | active | scheduled | expired — از بازه زمانی محاسبه می‌شود.
 */
export async function GET(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session } = guard;

  const { searchParams } = new URL(request.url);
  const statusFilter = (searchParams.get("status") ?? "all").trim();
  const q = (searchParams.get("q") ?? "").trim();

  const now = Date.now();
  const rows = await db.discount.findMany({
    where: {
      shopId: session.id,
      ...(q ? { title: { contains: q } } : {}),
    },
    orderBy: { createdAt: "desc" },
  });

  const discounts = rows
    .map((row) => {
      const from = row.validFrom?.getTime() ?? null;
      const to = row.validTo?.getTime() ?? null;
      const phase =
        from && now < from
          ? "scheduled"
          : to && now > to
            ? "expired"
            : row.isActive
              ? "active"
              : "paused";
      let productIds: string[] = [];
      try {
        const parsed = JSON.parse(row.productIds ?? "[]") as unknown;
        if (Array.isArray(parsed)) productIds = parsed.map(String).filter(Boolean);
      } catch {
        productIds = [];
      }
      return {
        id: row.id,
        title: row.title,
        type: row.type,
        value: row.value,
        code: row.code,
        isCoupon: row.isCoupon,
        appliesTo: row.appliesTo,
        productIds,
        minSpend: row.minSpend,
        maxUses: row.maxUses,
        usedCount: row.usedCount,
        validFrom: row.validFrom?.toISOString() ?? null,
        validTo: row.validTo?.toISOString() ?? null,
        isActive: row.isActive,
        phase,
        createdAt: row.createdAt.toISOString(),
      };
    })
    .filter((row) => (statusFilter === "all" ? true : row.phase === statusFilter));

  const counts = {
    active: discounts.filter((d) => d.phase === "active").length,
    scheduled: discounts.filter((d) => d.phase === "scheduled").length,
    expired: discounts.filter((d) => d.phase === "expired").length,
    all: discounts.length,
  };

  return NextResponse.json({ ok: true, discounts, counts, nowIso: new Date(now).toISOString() });
}

/**
 * POST /api/shop/discounts — ایجاد تخفیف (بیلد 022).
 * اعتبارسنجی کامل + یونیک بودن کد کوپن در فروشگاه + تعلق همه productIds به همین فروشگاه.
 */
export async function POST(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const validation = validateDiscountForm(
    {
      title: body.title as string,
      type: body.type as "PERCENTAGE" | "FIXED",
      value: body.value as number,
      code: (body.code ?? null) as string | null,
      isCoupon: Boolean(body.isCoupon),
      appliesTo: body.appliesTo as "ALL" | "SELECTED",
      productIds: (body.productIds ?? []) as string[],
      minSpend: (body.minSpend ?? null) as number | null,
      maxUses: (body.maxUses ?? null) as number | null,
      validFrom: (body.validFrom ?? null) as string | null,
      validTo: (body.validTo ?? null) as string | null,
    },
    { maxDiscountPercent: settings.product.maxDiscountPercent },
  );
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  }
  const value = validation.value;

  if (value.isCoupon && value.code) {
    const codeTaken = await db.discount.findFirst({
      where: { shopId: session.id, code: value.code },
      select: { id: true },
    });
    if (codeTaken) {
      return NextResponse.json({ ok: false, error: "این کد کوپن قبلاً در فروشگاه شما ثبت شده است." }, { status: 409 });
    }
  }

  if (value.appliesTo === "SELECTED" && value.productIds.length > 0) {
    const owned = await db.product.count({
      where: { id: { in: value.productIds }, shopId: session.id, deletedAt: null },
    });
    if (owned !== value.productIds.length) {
      return NextResponse.json({ ok: false, error: "همه محصولات انتخابی باید متعلق به فروشگاه شما باشند." }, { status: 400 });
    }
  }

  const discount = await db.discount.create({
    data: {
      shopId: session.id,
      title: value.title,
      type: value.type,
      value: value.value,
      code: value.code,
      isCoupon: value.isCoupon,
      appliesTo: value.appliesTo,
      productIds: value.appliesTo === "SELECTED" ? JSON.stringify(value.productIds) : null,
      minSpend: value.minSpend,
      maxUses: value.maxUses,
      validFrom: value.validFrom ? new Date(value.validFrom) : null,
      validTo: value.validTo ? new Date(value.validTo) : null,
      isActive: true,
    },
  });

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "DISCOUNT_CREATED",
    entityType: "Discount",
    entityId: discount.id,
    details: { title: value.title, type: value.type, value: value.value, isCoupon: value.isCoupon },
  });

  return NextResponse.json({ ok: true, discount: { id: discount.id } });
}
