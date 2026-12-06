import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireProviderKind } from "@/server/provider-guard";
import { loadPlatformSettings } from "@/server/installer-view";
import { consumeRateLimit } from "@/server/rate-limit";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { parseServiceAreas } from "@/server/vanetbar";
import { censorChatMessage } from "@shared/censor";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * POST /api/vanetbar/orders/[id]/proposal — پیشنهاد مبلغ/زمان وانت بار (S3).
 *  - فقط سفارش حمل AWAITING_INSTALLER بدون پذیرش
 *  - فقط وانت بارهای واجد شرایط (تأیید نقلیه + بیمه + محدودهٔ کاری شامل مبدأ)
 *  - سقف پیشنهاد فعال هر سفارش و اعتبار ساعت از تنظیمات
 *  - rate limit روزانه از تنظیمات (S11)
 *  - پیام معرفی با پلیس چت فیلتر شماره/آیدی می‌شود (ضد تبانی — همان سیستم چت)
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireProviderKind("TRANSPORT");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  if (!consumeRateLimit(`vanetbar-proposal:${guard.userId}`, settings.vanetbar.maxProposalsPerProviderPerDay, 86_400_000)) {
    return NextResponse.json(
      { ok: false, error: `سقف پیشنهاد روزانه (${settings.vanetbar.maxProposalsPerProviderPerDay}) پر شده است.` },
      { status: 429 },
    );
  }

  const { id } = await context.params;
  let body: { amount?: number; introMessage?: string; slotId?: string; estimatedDurationMinutes?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const amount = Math.round(Number(body.amount ?? 0));
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ ok: false, error: "مبلغ پیشنهاد باید عددی مثبت باشد." }, { status: 400 });
  }
  if (amount > 1_000_000_000) {
    return NextResponse.json({ ok: false, error: "مبلغ پیشنهاد از سقف مجاز بیشتر است." }, { status: 400 });
  }

  const profile = await db.installerProfile.findUnique({
    where: { userId: guard.userId },
    select: {
      id: true,
      status: true,
      serviceAreas: true,
      vehicleVerified: true,
      insuranceExpiryDate: true,
      inspectionExpiryDate: true,
      ratingAverage: true,
      vanetbarVehicleType: true,
      vehicleType: true,
      vanetbarLoadCapacityKg: true,
    },
  });
  if (!profile) return NextResponse.json({ ok: false, error: "پروندهٔ وانت بار یافت نشد." }, { status: 404 });

  const order = await db.order.findUnique({
    where: { id },
    include: { customer: { select: { id: true, role: true } } },
  });
  if (!order || order.serviceKind !== "TRANSPORT") {
    return NextResponse.json({ ok: false, error: "سفارش حمل یافت نشد." }, { status: 404 });
  }
  if (order.status !== "AWAITING_INSTALLER") {
    return NextResponse.json({ ok: false, error: "این سفارش دیگر در مرحلهٔ دریافت پیشنهاد نیست." }, { status: 409 });
  }

  /* eligibility وانت بار */
  if (profile.status !== "ACTIVE") {
    return NextResponse.json({ ok: false, error: "حساب شما فعال نیست." }, { status: 403 });
  }
  if (settings.vanetbar.requireVehicleVerification && !profile.vehicleVerified) {
    return NextResponse.json({ ok: false, error: "پروفایل نقلیهٔ شما در انتظار تأیید است — تا تأیید مدیریت امکان پیشنهاد نیست." }, { status: 403 });
  }
  const now = Date.now();
  if (
    settings.vanetbar.insuranceExpiryBlocksOrders &&
    ((profile.insuranceExpiryDate && profile.insuranceExpiryDate.getTime() < now) ||
      (profile.inspectionExpiryDate && profile.inspectionExpiryDate.getTime() < now))
  ) {
    return NextResponse.json({ ok: false, error: "بیمه یا معاینهٔ فنی منقضی شده — پذیرش سفارش جدید مسدود است." }, { status: 403 });
  }
  const myAreas = parseServiceAreas(profile.serviceAreas);
  let payload: { originArea?: string } = {};
  try {
    payload = JSON.parse(order.transportPayload ?? "{}") as { originArea?: string };
  } catch {
    payload = {};
  }
  if (!payload.originArea || !myAreas.includes(payload.originArea)) {
    return NextResponse.json({ ok: false, error: "محلهٔ مبدأ این سفارش در محدودهٔ کاری شما نیست." }, { status: 403 });
  }

  /* سقف پیشنهاد فعال هر سفارش */
  const pendingCount = await db.priceProposal.count({ where: { orderId: order.id, status: "PENDING" } });
  if (pendingCount >= settings.vanetbar.maxActiveProposalsPerOrder) {
    return NextResponse.json(
      { ok: false, error: `سقف پیشنهاد فعال این سفارش (${settings.vanetbar.maxActiveProposalsPerOrder}) پر شده است.` },
      { status: 409 },
    );
  }

  /* هر وانت بار فقط یک پیشنهاد فعال روی هر سفارش */
  const existing = await db.priceProposal.findFirst({
    where: { orderId: order.id, installerId: guard.userId, status: "PENDING" },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json({ ok: false, error: "شما یک پیشنهاد فعال روی این سفارش دارید." }, { status: 409 });
  }

  /* پیام معرفی — فیلتر شماره/آیدی با پلیس چت (ضد تبانی — همان موتور مشترک) */
  const censored = censorChatMessage(String(body.introMessage ?? "").trim().slice(0, 300), {
    maxBodyLength: 300,
    enabled: settings.chat.censorEnabled,
  });
  const introMessage = censored.body;

  const expiresAt = new Date(Date.now() + settings.vanetbar.proposalValidityHours * 3_600_000);
  const proposal = await db.priceProposal.create({
    data: {
      orderId: order.id,
      installerId: guard.userId,
      amount,
      estimatedDurationMinutes: body.estimatedDurationMinutes ? Math.round(Number(body.estimatedDurationMinutes)) : null,
      introMessage: introMessage || null,
      status: "PENDING",
      expiresAt,
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: order.status,
    eventType: "PROPOSAL_SUBMITTED",
    actorId: guard.userId,
    actorName: guard.displayName,
    actorRole: guard.role,
    note: `وانت بار پیشنهاد ${amount.toLocaleString("fa-IR")} تومان داد`,
    metadata: JSON.stringify({ proposalId: proposal.id, amount, transport: true }),
  });

  await notify({
    userId: order.customerId,
    role: order.customer?.role ?? "customer",
    type: "TRANSPORT_PROPOSAL_RECEIVED",
    title: "پیشنهاد حمل دریافت شد",
    body: `برای سفارش حمل ${order.orderNumber} یک پیشنهاد ${amount.toLocaleString("fa-IR")} تومانی ثبت شد.`,
    relatedOrderId: order.id,
  });

  return NextResponse.json({
    ok: true,
    proposal: { id: proposal.id, amount: proposal.amount, expiresAt: proposal.expiresAt.toISOString() },
    display: { pendingCountFa: toPersianDigits(pendingCount + 1) },
  });
}
