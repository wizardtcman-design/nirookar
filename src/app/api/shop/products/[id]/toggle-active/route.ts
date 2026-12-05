import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { refreshProductRowSafely } from "@/server/search-indexer";
import { requireShopSession } from "@/server/shop-products";

/**
 * POST /api/shop/products/[id]/toggle-active — فعال/غیرفعال سریع (بیلد 022).
 * فعال‌سازی مجدد سقف maxActivePerShop را چک می‌کند.
 */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;
  const { id } = await context.params;

  const product = await db.product.findFirst({
    where: { id, shopId: session.id, deletedAt: null },
  });
  if (!product) {
    return NextResponse.json({ ok: false, error: "محصول یافت نشد." }, { status: 404 });
  }

  const next = !product.isActive;
  if (next && profile.status !== "ACTIVE") {
    return NextResponse.json(
      { ok: false, error: "فروشگاه شما هنوز تأیید نشده است — امکان فعال‌سازی محصول نیست." },
      { status: 403 },
    );
  }
  if (next) {
    const activeCount = await db.product.count({
      where: { shopId: session.id, deletedAt: null, isActive: true, NOT: { id: product.id } },
    });
    if (activeCount >= settings.product.maxActivePerShop) {
      return NextResponse.json(
        { ok: false, error: `سقف محصولات فعال فروشگاه (${settings.product.maxActivePerShop.toLocaleString("fa-IR")}) پر شده است.` },
        { status: 409 },
      );
    }
  }

  const updated = await db.product.update({
    where: { id: product.id },
    data: { isActive: next },
  });

  await refreshProductRowSafely(product.id);
  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: next ? "PRODUCT_ACTIVATED" : "PRODUCT_DEACTIVATED",
    entityType: "Product",
    entityId: product.id,
    details: { title: product.title },
  });

  return NextResponse.json({ ok: true, isActive: updated.isActive });
}
