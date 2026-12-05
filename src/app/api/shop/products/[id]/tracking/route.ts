import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { requireShopSession, shopActiveGuard } from "@/server/shop-products";
import { sweepExpiredReservations } from "@/server/inventory";

/**
 * PATCH /api/shop/products/[id]/tracking — روشن/خاموش کردن trackStock یک محصول
 * + موجودی اولیه + آستانه اختصاصی (بیلد 024).
 *
 * - روشن‌کردن: InventoryItem با موجودی اولیه ساخته می‌شود (حرکت IN_PURCHASE «ورود اولیه»
 *   وقتی مقدار اولیه > 0) — صحت کاردکس حفظ می‌شود.
 * - خاموش‌کردن: InventoryItem حذف نمی‌شود؛ فقط نادیده گرفته می‌شود (محصول نامحدود).
 * - اگر رزرو فعال باشد، خاموش‌کردن رد می‌شود (409) — طبق قوانین ماده ۲.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireShopSession();
  if (!guard.ok) return guard.response;
  const { session, profile, settings } = guard;
  const activeGuard = shopActiveGuard(profile);
  if (activeGuard) return activeGuard;

  const { id } = await context.params;

  let body: { trackStock?: boolean; initialStock?: number; lowStockThreshold?: number | null };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  if (!settings.shopInventory.enabled || !profile.inventoryEnabled) {
    return NextResponse.json(
      { ok: false, code: "INVENTORY_DISABLED", error: "ابتدا مدیریت موجودی (اختیاری) را در پنل فروشگاه فعال کنید." },
      { status: 403 },
    );
  }

  const product = await db.product.findFirst({
    where: { id, shopId: session.id, deletedAt: null },
    select: { id: true, title: true, trackStock: true },
  });
  if (!product) {
    return NextResponse.json({ ok: false, error: "محصول یافت نشد یا متعلق به فروشگاه شما نیست." }, { status: 404 });
  }

  await sweepExpiredReservations();

  const nextTrack = typeof body.trackStock === "boolean" ? body.trackStock : product.trackStock;

  /* آستانه اختصاصی — خالی = تنظیمات فروشگاه/جهانی */
  let thresholdValue: number | null | undefined;
  if (body.lowStockThreshold !== undefined) {
    if (body.lowStockThreshold === null || body.lowStockThreshold === 0) {
      thresholdValue = null;
    } else {
      const value = Math.round(Number(body.lowStockThreshold));
      if (!Number.isFinite(value) || value < 1) {
        return NextResponse.json({ ok: false, error: "آستانه باید عددی ۱ یا بیشتر باشد یا خالی." }, { status: 400 });
      }
      thresholdValue = value;
    }
  }

  if (!nextTrack) {
    /* خاموش‌کردن با رزرو فعال ممنوع */
    const activeReservation = await db.stockReservation.findFirst({
      where: { productId: product.id, status: "ACTIVE" },
      select: { id: true },
    });
    if (activeReservation) {
      return NextResponse.json(
        { ok: false, code: "PRODUCT_HAS_ACTIVE_RESERVATION", error: "این کالا رزرو فعال دارد — ابتدا رزروها را آزاد کنید یا صبر کنید." },
        { status: 409 },
      );
    }
    await db.product.update({ where: { id: product.id }, data: { trackStock: false } });
    if (thresholdValue !== undefined) {
      await db.inventoryItem.upsert({
        where: { productId: product.id },
        create: { shopId: session.id, productId: product.id, onHand: 0, reserved: 0, lowStockThreshold: thresholdValue },
        update: { lowStockThreshold: thresholdValue },
      });
    }
    await writeAudit({
      actorId: session.id,
      actorName: profile.shopName,
      actorRole: "shop",
      action: "PRODUCT_TRACKING_TOGGLED",
      entityType: "Product",
      entityId: product.id,
      details: { productTitle: product.title, trackStock: false },
    });
    return NextResponse.json({ ok: true, trackStock: false });
  }

  /* روشن‌کردن — با موجودی اولیه اختیاری */
  const initialRaw = body.initialStock;
  const initialStock = initialRaw === undefined || initialRaw === null ? null : Math.round(Number(initialRaw));
  if (initialStock !== null && (!Number.isFinite(initialStock) || initialStock < 0)) {
    return NextResponse.json({ ok: false, error: "موجودی اولیه باید عددی ۰ یا بیشتر باشد." }, { status: 400 });
  }

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.inventoryItem.findUnique({ where: { productId: product.id } });

    if (!existing) {
      const onHand = Math.max(0, initialStock ?? 0);
      await tx.inventoryItem.create({
        data: {
          shopId: session.id,
          productId: product.id,
          onHand,
          reserved: 0,
          lowStockThreshold: thresholdValue ?? null,
        },
      });
      if (onHand > 0) {
        await tx.inventoryMovement.create({
          data: {
            shopId: session.id,
            productId: product.id,
            type: "IN_PURCHASE",
            quantity: onHand,
            onHandAfter: onHand,
            reason: "ورود اولیه هنگام فعال‌سازی ردیابی",
            actorUserId: session.id,
          },
        });
      }
    } else if (thresholdValue !== undefined) {
      await tx.inventoryItem.update({
        where: { productId: product.id },
        data: { lowStockThreshold: thresholdValue },
      });
    }

    await tx.product.update({ where: { id: product.id }, data: { trackStock: true } });
    return { onHand: existing?.onHand ?? Math.max(0, initialStock ?? 0) };
  });

  await writeAudit({
    actorId: session.id,
    actorName: profile.shopName,
    actorRole: "shop",
    action: "PRODUCT_TRACKING_TOGGLED",
    entityType: "Product",
    entityId: product.id,
    details: {
      productTitle: product.title,
      trackStock: true,
      initialStock: initialStock ?? null,
      lowStockThreshold: thresholdValue ?? null,
    },
  });

  return NextResponse.json({ ok: true, trackStock: true, onHand: result.onHand });
}
