import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireShopSession, shopActiveGuard } from "@/server/shop-products";
import { createManualMovement, sweepExpiredReservations } from "@/server/inventory";
import { INVENTORY_MOVEMENT_TYPES, type InventoryMovementType } from "@shared/inventory-core";

/**
 * POST /api/shop/inventory/movements — ثبت حرکت تک‌کالا (بیلد 024).
 * بدنه: { productId, type, quantity, reason } — کاهش/اصلاح نیاز به دلیل اجباری دارند.
 * کاردکس فقط-افزودنی است؛ این تنها راه اصلاح موجودی.
 */
export async function POST(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;

  let body: { productId?: string; type?: string; quantity?: number; reason?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const type = String(body.type ?? "").trim() as InventoryMovementType;
  if (!(INVENTORY_MOVEMENT_TYPES as readonly string[]).includes(type)) {
    return NextResponse.json({ ok: false, error: "نوع حرکت نامعتبر است." }, { status: 400 });
  }
  if (type === "OUT_SALE" || type === "IN_RETURN" || type === "MIGRATION_BASELINE") {
    /* این سه نوع فقط توسط سیستم (فروش/مرجوعی/مهاجرت) ثبت می‌شوند */
    return NextResponse.json({ ok: false, error: "این نوع حرکت فقط توسط سیستم ثبت می‌شود." }, { status: 400 });
  }

  const result = await createManualMovement({
    shopId: session.id,
    productId: String(body.productId ?? "").trim(),
    type,
    quantity: Number(body.quantity ?? 0),
    reason: String(body.reason ?? "").trim(),
    actorUserId: session.id,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, code: result.code, error: result.message }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    onHandAfter: result.onHandAfter,
    delta: result.delta,
  });
}

/**
 * GET /api/shop/inventory/movements?productId=&from=&to=&page= — کاردکس فروشگاه (بیلد 024).
 * فقط-خواندنی؛ ویرایش/حذف API ندارد.
 */
export async function GET(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session } = guard;

  await sweepExpiredReservations();

  const { searchParams } = new URL(request.url);
  const productId = (searchParams.get("productId") ?? "").trim();
  const from = (searchParams.get("from") ?? "").trim();
  const to = (searchParams.get("to") ?? "").trim();
  const page = Math.max(1, Math.min(1000, Number(searchParams.get("page") ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(100, Number(searchParams.get("pageSize") ?? 25) || 25));

  const where: Record<string, unknown> = { shopId: session.id };
  if (productId) where.productId = productId;
  const createdAt: { gte?: Date; lte?: Date } = {};
  if (from && !Number.isNaN(Date.parse(from))) createdAt.gte = new Date(from);
  if (to && !Number.isNaN(Date.parse(to))) createdAt.lte = new Date(to);
  if (Object.keys(createdAt).length > 0) where.createdAt = createdAt;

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
