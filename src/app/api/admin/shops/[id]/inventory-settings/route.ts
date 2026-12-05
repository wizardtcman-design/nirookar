import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";

/**
 * PATCH /api/admin/shops/[id]/inventory-settings — روشن/خاموش کردن اجباری انبار
 * یک فروشگاه توسط ادمین (بیلد 024). همیشه در Audit با نقش ادمین ثبت می‌شود.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("shops.manage");
  if (!guard.ok) return guard.response;
  const { id } = await context.params;

  let body: { inventoryEnabled?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }
  if (typeof body.inventoryEnabled !== "boolean") {
    return NextResponse.json({ ok: false, error: "inventoryEnabled باید boolean باشد." }, { status: 400 });
  }

  const profile = await db.shopProfile.findUnique({
    where: { userId: id },
    select: { id: true, shopName: true, inventoryEnabled: true },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "فروشگاه یافت نشد." }, { status: 404 });
  }

  const updated = await db.shopProfile.update({
    where: { userId: id },
    data: { inventoryEnabled: body.inventoryEnabled },
  });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: body.inventoryEnabled ? "INVENTORY_ENABLED" : "INVENTORY_DISABLED",
    entityType: "ShopProfile",
    entityId: profile.id,
    details: {
      shopId: id,
      shopName: profile.shopName,
      previous: profile.inventoryEnabled,
      inventoryEnabled: updated.inventoryEnabled,
      byAdmin: true,
    },
  });

  return NextResponse.json({
    ok: true,
    inventoryEnabled: updated.inventoryEnabled,
  });
}
