import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { requireShopSession, shopActiveGuard } from "@/server/shop-products";

/**
 * GET /api/shop/inventory/settings — وضعیت انبار فروشگاه خودم (بیلد 024).
 * خروجی: inventoryEnabled، آستانه پیش‌فرض فروشگاه، تنظیمات جهانی مرتبط.
 */
export async function GET() {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;

  return NextResponse.json({
    ok: true,
    inventory: {
      globalEnabled: settings.shopInventory.enabled,
      shopInventoryEnabled: profile.inventoryEnabled,
      shopLowStockThresholdDefault: profile.lowStockThresholdDefault,
      globalDefaultLowStockThreshold: settings.shopInventory.defaultLowStockThreshold,
      showLowStockCount: settings.shopInventory.showLowStockCount,
      reservationEnabled: settings.shopInventory.reservationEnabled,
      reservationExpiryMinutes: settings.shopInventory.reservationExpiryMinutes,
      outOfStockBehavior: settings.shopInventory.outOfStockBehavior,
      bulkAdjustMaxItems: settings.shopInventory.bulkAdjustMaxItems,
    },
  });
}

/**
 * PATCH /api/shop/inventory/settings — روشن/خاموش کردن inventoryEnabled و
 * تغییر آستانه پیش‌فرض فروشگاه. همه در Audit (INVENTORY_ENABLED / DISABLED).
 * خاموش کردن انبار داده‌ها را پاک نمی‌کند — فقط پنهان و بدون محدودیت خرید.
 */
export async function PATCH(request: Request) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;

  let body: { inventoryEnabled?: boolean; lowStockThresholdDefault?: number | null };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const data: { inventoryEnabled?: boolean; lowStockThresholdDefault?: number | null } = {};
  if (typeof body.inventoryEnabled === "boolean") {
    if (!settings.shopInventory.enabled && body.inventoryEnabled) {
      return NextResponse.json(
        { ok: false, error: "انبار فروشگاه‌ها در سطح پلتفرم خاموش است — با پشتیبانی تماس بگیرید." },
        { status: 403 },
      );
    }
    data.inventoryEnabled = body.inventoryEnabled;
  }
  if (body.lowStockThresholdDefault !== undefined) {
    if (body.lowStockThresholdDefault === null || body.lowStockThresholdDefault === 0) {
      data.lowStockThresholdDefault = null; /* خالی = تنظیمات جهانی */
    } else {
      const value = Math.round(Number(body.lowStockThresholdDefault));
      if (!Number.isFinite(value) || value < 1) {
        return NextResponse.json({ ok: false, error: "آستانه باید عددی ۱ یا بیشتر باشد یا خالی (تنظیمات جهانی)." }, { status: 400 });
      }
      data.lowStockThresholdDefault = value;
    }
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ ok: false, error: "هیچ تغییری ارسال نشده است." }, { status: 400 });
  }

  const updated = await db.shopProfile.update({
    where: { userId: session.id },
    data,
  });

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: data.inventoryEnabled === true ? "INVENTORY_ENABLED" : data.inventoryEnabled === false ? "INVENTORY_DISABLED" : "INVENTORY_SETTINGS_UPDATED",
    entityType: "ShopProfile",
    entityId: updated.id,
    details: {
      shopId: session.id,
      inventoryEnabled: updated.inventoryEnabled,
      lowStockThresholdDefault: updated.lowStockThresholdDefault,
    },
  });

  return NextResponse.json({
    ok: true,
    inventory: {
      shopInventoryEnabled: updated.inventoryEnabled,
      shopLowStockThresholdDefault: updated.lowStockThresholdDefault,
    },
  });
}
