import { NextResponse } from "next/server";
import { requireAdmin } from "@/server/guards";
import { reconcileInventory, pruneOldMovements, ensureInventoryMigration } from "@/server/inventory";

/**
 * POST /api/admin/inventory/reconcile — بازسازی کش انبار از کاردکس (بیلد 024).
 * بدنه اختیاری: { shopId?: string } — بدون shopId همهٔ فروشگاه‌ها.
 * خروجی: مغایرت‌های اصلاح‌شده. حرکات قدیمی‌تر از movementRetentionDays نیز پاک می‌شوند.
 */
export async function POST(request: Request) {
  const guard = await requireAdmin("shops.manage");
  if (!guard.ok) return guard.response;

  let body: { shopId?: string } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  const shopId = String(body.shopId ?? "").trim() || null;

  /* مهاجرت معوقه نیز اینجا اجرا می‌شود (idempotent) */
  const migration = await ensureInventoryMigration();
  const result = await reconcileInventory(shopId, guard.user.id);
  const pruned = await pruneOldMovements();

  return NextResponse.json({
    ok: true,
    migration,
    reconcile: result,
    prunedMovements: pruned,
  });
}
