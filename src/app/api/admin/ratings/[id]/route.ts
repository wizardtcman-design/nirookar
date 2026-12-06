import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { auditRatingAction, recomputeTargetAggregates } from "@/server/ratings";

/**
 * PATCH /api/admin/ratings/[id] — مخفی‌سازی/بازگردانی امتیاز با دلیل (بیلد 025).
 * حذف واقعی ممنوع؛ فقط تغییر وضعیت با Audit (RATING_HIDDEN / RATING_RESTORED).
 * پس از هر تغییر، تجمیع هدف بازمحاسبه می‌شود.
 */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;
  const admin = guard.user;

  const { id } = await context.params;
  const rating = await db.rating.findUnique({
    where: { id },
    select: {
      id: true,
      orderId: true,
      status: true,
      targetUserId: true,
      targetShopId: true,
      targetProductId: true,
    },
  });
  if (!rating) {
    return NextResponse.json({ ok: false, error: "امتیاز یافت نشد." }, { status: 404 });
  }

  let body: { action?: string; reason?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const action = String(body.action ?? "").toUpperCase();
  if (!["HIDE", "RESTORE"].includes(action)) {
    return NextResponse.json({ ok: false, error: "اقدام باید HIDE یا RESTORE باشد." }, { status: 400 });
  }
  const reason = String(body.reason ?? "").trim().slice(0, 300);
  if (action === "HIDE" && reason.length < 3) {
    return NextResponse.json({ ok: false, error: "دلیل مخفی‌سازی الزامی است." }, { status: 422 });
  }
  if (action === "HIDE" && rating.status === "HIDDEN_BY_ADMIN") {
    return NextResponse.json({ ok: false, error: "این امتیاز قبلاً مخفی شده است." }, { status: 409 });
  }
  if (action === "RESTORE" && rating.status !== "HIDDEN_BY_ADMIN" && rating.status !== "REMOVED") {
    return NextResponse.json({ ok: false, error: "این امتیاز مخفی نشده است." }, { status: 409 });
  }

  await db.$transaction(async (tx) => {
    await tx.rating.update({
      where: { id: rating.id },
      data: {
        status: action === "HIDE" ? "HIDDEN_BY_ADMIN" : "ACTIVE",
        hiddenReason: reason || null,
      },
    });
    if (rating.targetUserId) await recomputeTargetAggregates("INSTALLER", rating.targetUserId, tx);
    if (rating.targetShopId) await recomputeTargetAggregates("SHOP", rating.targetShopId, tx);
    if (rating.targetProductId) await recomputeTargetAggregates("PRODUCT", rating.targetProductId, tx);
  });

  await auditRatingAction(
    action === "HIDE" ? "RATING_HIDDEN" : "RATING_RESTORED",
    { id: admin.id, name: admin.displayName, role: admin.role },
    rating.id,
    { orderId: rating.orderId, reason },
  );

  return NextResponse.json({ ok: true, status: action === "HIDE" ? "HIDDEN_BY_ADMIN" : "ACTIVE" });
}
