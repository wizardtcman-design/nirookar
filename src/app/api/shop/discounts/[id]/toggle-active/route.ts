import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireShopSession } from "@/server/shop-products";

/**
 * POST /api/shop/discounts/[id]/toggle-active — فعال/غیرفعال سریع تخفیف (بیلد 022).
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile } = guard;
  const { id } = await context.params;

  const discount = await db.discount.findFirst({ where: { id, shopId: session.id } });
  if (!discount) {
    return NextResponse.json({ ok: false, error: "تخفیف یافت نشد." }, { status: 404 });
  }

  const next = !discount.isActive;
  await db.discount.update({ where: { id: discount.id }, data: { isActive: next } });

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: next ? "DISCOUNT_ACTIVATED" : "DISCOUNT_DEACTIVATED",
    entityType: "Discount",
    entityId: discount.id,
    details: { title: discount.title },
  });

  return NextResponse.json({ ok: true, isActive: next });
}
