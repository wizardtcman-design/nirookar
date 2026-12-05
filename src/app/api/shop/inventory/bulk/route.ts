import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireShopSession, shopActiveGuard } from "@/server/shop-products";
import { bulkAdjust } from "@/server/inventory";
import { INVENTORY_MOVEMENT_FA, type InventoryMovementType } from "@shared/inventory-core";

/**
 * POST /api/shop/inventory/bulk — ورود/تنظیم گروهی (بیلد 024).
 * بدنه: { items: [{ productId, type: IN_PURCHASE | ADJUST_SET, quantity, reason? }] }
 * سقف اقلام از settings.shopInventory.bulkAdjustMaxItems؛ خروجی موفق‌ها و خطاها به تفکیک.
 */
export async function POST(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;

  let body: { items?: { productId?: string; type?: string; quantity?: number; reason?: string }[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    return NextResponse.json({ ok: false, error: "هیچ قلمی برای ثبت ارسال نشده است." }, { status: 400 });
  }

  /* فقط دو نوع مجاز: ورود خرید و تنظیم مقدار */
  const items: { productId: string; type: InventoryMovementType; quantity: number; reason?: string }[] = [];
  const invalid: { index: number; message: string }[] = [];
  rawItems.forEach((item, index) => {
    const type = String(item.type ?? "") as InventoryMovementType;
    if (type !== "IN_PURCHASE" && type !== "ADJUST_SET") {
      invalid.push({ index, message: `نوع حرکت باید ${INVENTORY_MOVEMENT_FA.IN_PURCHASE} یا ${INVENTORY_MOVEMENT_FA.ADJUST_SET} باشد.` });
      return;
    }
    const quantity = Math.round(Number(item.quantity ?? 0));
    if (!Number.isFinite(quantity) || quantity < 0 || (type === "IN_PURCHASE" && quantity <= 0)) {
      invalid.push({ index, message: "مقدار باید عددی بزرگ‌تر از صفر باشد." });
      return;
    }
    items.push({
      productId: String(item.productId ?? "").trim(),
      type,
      quantity,
      reason: String(item.reason ?? "").trim() || undefined,
    });
  });

  const result = await bulkAdjust(session.id, items, session.id);

  return NextResponse.json({
    ok: true,
    okItems: result.ok,
    failed: [...result.failed, ...invalid.map((v) => ({ productId: String(v.index + 1), code: "INVALID_ROW", message: v.message }))],
    maxAllowed: result.maxAllowed,
    requested: rawItems.length,
  });
}

/**
 * GET /api/shop/inventory/bulk — پیش‌نمایش اقلام برای ورود گروهی (کدها/عنوان).
 */
export async function GET() {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  const rows = await db.product.findMany({
    where: { shopId: session.id, deletedAt: null, isActive: true, trackStock: true },
    select: { id: true, title: true, sku: true, inventoryItem: { select: { onHand: true } } },
    orderBy: { title: "asc" },
  });

  return NextResponse.json({
    ok: true,
    products: rows.map((row) => ({
      productId: row.id,
      title: row.title,
      sku: row.sku,
      onHand: row.inventoryItem?.onHand ?? null,
    })),
    maxAllowed: settings.shopInventory.bulkAdjustMaxItems,
    shopInventoryEnabled: profile.inventoryEnabled,
  });
}
