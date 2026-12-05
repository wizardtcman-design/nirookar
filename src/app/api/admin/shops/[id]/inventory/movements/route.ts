import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { sweepExpiredReservations } from "@/server/inventory";

/**
 * GET /api/admin/shops/[id]/inventory/movements — کاردکس یک فروشگاه از دید ادمین (بیلد 024).
 * فقط-خواندنی؛ ویرایش/حذف API ندارد.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("shops.view");
  if (!guard.ok) return guard.response;
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const productId = (searchParams.get("productId") ?? "").trim();
  const page = Math.max(1, Math.min(1000, Number(searchParams.get("page") ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(100, Number(searchParams.get("pageSize") ?? 30) || 30));

  await sweepExpiredReservations();

  const where: Record<string, unknown> = { shopId: id };
  if (productId) where.productId = productId;

  const [rows, total] = await Promise.all([
    db.inventoryMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { product: { select: { title: true, sku: true } } },
    }),
    db.inventoryMovement.count({ where }),
  ]);

  return NextResponse.json({
    ok: true,
    movements: rows.map((row) => ({
      id: row.id,
      productId: row.productId,
      productTitle: row.product.title,
      sku: row.product.sku,
      type: row.type,
      quantity: row.quantity,
      onHandAfter: row.onHandAfter,
      reason: row.reason,
      orderId: row.orderId,
      actorUserId: row.actorUserId,
      createdAt: row.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  });
}
