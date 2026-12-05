import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { validateDiscountForm } from "@shared/shop-products";
import { requireShopSession, shopActiveGuard } from "@/server/shop-products";

/**
 * GET/PATCH/DELETE /api/shop/discounts/[id] — مدیریت تک‌تخفیف (بیلد 022).
 * حذف تخفیف فعال اثر فوری روی قیمت ویترین دارد — در Audit ثبت می‌شود.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session } = guard;
  const { id } = await context.params;

  const discount = await db.discount.findFirst({ where: { id, shopId: session.id } });
  if (!discount) {
    return NextResponse.json({ ok: false, error: "تخفیف یافت نشد." }, { status: 404 });
  }

  let productIds: string[] = [];
  try {
    const parsed = JSON.parse(discount.productIds ?? "[]") as unknown;
    if (Array.isArray(parsed)) productIds = parsed.map(String).filter(Boolean);
  } catch {
    productIds = [];
  }

  return NextResponse.json({
    ok: true,
    discount: {
      id: discount.id,
      title: discount.title,
      type: discount.type,
      value: discount.value,
      code: discount.code,
      isCoupon: discount.isCoupon,
      appliesTo: discount.appliesTo,
      productIds,
      minSpend: discount.minSpend,
      maxUses: discount.maxUses,
      usedCount: discount.usedCount,
      validFrom: discount.validFrom?.toISOString() ?? null,
      validTo: discount.validTo?.toISOString() ?? null,
      isActive: discount.isActive,
      createdAt: discount.createdAt.toISOString(),
    },
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;
  const { id } = await context.params;

  const discount = await db.discount.findFirst({ where: { id, shopId: session.id } });
  if (!discount) {
    return NextResponse.json({ ok: false, error: "تخفیف یافت نشد." }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const validation = validateDiscountForm(
    {
      title: (body.title ?? discount.title) as string,
      type: (body.type ?? discount.type) as "PERCENTAGE" | "FIXED",
      value: (body.value ?? discount.value) as number,
      code: (body.code !== undefined ? body.code : discount.code) as string | null,
      isCoupon: body.isCoupon !== undefined ? Boolean(body.isCoupon) : discount.isCoupon,
      appliesTo: (body.appliesTo ?? discount.appliesTo) as "ALL" | "SELECTED",
      productIds: ((body.productIds as string[] | undefined) ?? parseIds(discount.productIds)),
      minSpend: (body.minSpend !== undefined ? body.minSpend : discount.minSpend) as number | null,
      maxUses: (body.maxUses !== undefined ? body.maxUses : discount.maxUses) as number | null,
      validFrom: (body.validFrom !== undefined ? body.validFrom : discount.validFrom?.toISOString() ?? null) as string | null,
      validTo: (body.validTo !== undefined ? body.validTo : discount.validTo?.toISOString() ?? null) as string | null,
    },
    { maxDiscountPercent: settings.product.maxDiscountPercent },
  );
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  }
  const value = validation.value;

  if (value.isCoupon && value.code && value.code !== discount.code) {
    const codeTaken = await db.discount.findFirst({
      where: { shopId: session.id, code: value.code, NOT: { id: discount.id } },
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

  await db.discount.update({
    where: { id: discount.id },
    data: {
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
    },
  });

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "DISCOUNT_UPDATED",
    entityType: "Discount",
    entityId: discount.id,
    details: { title: value.title, type: value.type, value: value.value },
  });

  return NextResponse.json({ ok: true });
}

/** حذف واقعی تخفیف — اثر فوری روی قیمت ویترین (قیمت عادی برمی‌گردد) */
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;
  const { id } = await context.params;

  const discount = await db.discount.findFirst({ where: { id, shopId: session.id } });
  if (!discount) {
    return NextResponse.json({ ok: false, error: "تخفیف یافت نشد." }, { status: 404 });
  }

  await db.discount.delete({ where: { id: discount.id } });

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "DISCOUNT_DELETED",
    entityType: "Discount",
    entityId: discount.id,
    details: { title: discount.title, type: discount.type, value: discount.value },
  });

  return NextResponse.json({ ok: true });
}

function parseIds(raw: string | null): string[] {
  try {
    const parsed = JSON.parse(raw ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}
