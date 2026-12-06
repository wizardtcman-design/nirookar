import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { notify } from "@/server/escrow";
import { loadPlatformSettings } from "@/server/installer-view";
import {
  applyFinancialResolution,
  auditComplaintAction,
  notifyAdmins,
  resolutionNeedsSecondApproval,
} from "@/server/complaints";
import { COMPLAINT_RESOLUTION_TYPE_FA, type ComplaintResolutionType } from "@shared/complaint-core";

const RESOLUTION_STATUS: Record<string, string> = {
  REJECTED: "RESOLVED_REJECTED",
  REFUND: "RESOLVED_REFUND",
  PARTIAL: "RESOLVED_PARTIAL",
  PENALTY: "RESOLVED_PENALTY",
};

/**
 * POST /api/admin/complaints/[id]/resolve — حل پرونده با اقدام مالی (بیلد 025).
 *
 * بدنه: { resolutionType: REJECTED|REFUND|PARTIAL|PENALTY, refundAmount?,
 *          penaltyAmount?, penaltyPoints?, resolutionNotes (الزامی),
 *          approveSecond?: boolean }
 *
 * قانون تأیید دوم: جمع مبالغ بالای complaints.dualApprovalAmount بدون تأیید
 * مدیر ارشد (SUPER_ADMIN با ادمین دوم متفاوت از ثبت‌کننده) اجرا نمی‌شود؛
 * بار اول پیش‌نویس در pendingResolutionJson ثبت و درخواست تأیید دوم صادر
 * می‌شود؛ بار دوم با approveSecond=true توسط SUPER_ADMIN اجرا می‌شود.
 * همه اقدامات مالی در prisma.$transaction + WalletLedger + Audit.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin("violations.view");
  if (!guard.ok) return guard.response;
  const admin = guard.user;

  const { id } = await context.params;
  const complaint = await db.objection.findUnique({
    where: { id },
    select: {
      id: true,
      orderId: true,
      status: true,
      openedByUserId: true,
      pendingResolutionJson: true,
      secondApprovalAdminId: true,
      order: {
        select: {
          id: true,
          orderNumber: true,
          customerId: true,
          installerId: true,
          shopId: true,
          customer: { select: { role: true } },
          installer: { select: { role: true } },
          shop: { select: { role: true } },
          escrowHold: { select: { id: true, status: true, amountCaptured: true, amountReleased: true } },
        },
      },
    },
  });
  if (!complaint) {
    return NextResponse.json({ ok: false, error: "پرونده یافت نشد." }, { status: 404 });
  }
  if (!["OPEN", "UNDER_REVIEW", "NEED_INFO", "ESCALATED"].includes(complaint.status)) {
    return NextResponse.json({ ok: false, error: "این پرونده قبلاً حل یا بسته شده است." }, { status: 409 });
  }
  if (!complaint.order) {
    return NextResponse.json({ ok: false, error: "سفارش این پرونده یافت نشد." }, { status: 409 });
  }

  const settings = await loadPlatformSettings();

  let body: {
    resolutionType?: string;
    refundAmount?: number;
    penaltyAmount?: number;
    penaltyPoints?: number;
    resolutionNotes?: string;
    approveSecond?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const resolutionType = String(body.resolutionType ?? "REJECTED").toUpperCase() as ComplaintResolutionType;
  if (!["REJECTED", "REFUND", "PARTIAL", "PENALTY"].includes(resolutionType)) {
    return NextResponse.json({ ok: false, error: "نوع حل پرونده نامعتبر است." }, { status: 422 });
  }
  const resolutionNotes = String(body.resolutionNotes ?? "").trim().slice(0, 1000);
  if (resolutionNotes.length < 5) {
    return NextResponse.json({ ok: false, error: "دلیل حل پرونده الزامی است (حداقل ۵ کاراکتر)." }, { status: 422 });
  }

  const refundAmount = Math.max(0, Math.round(Number(body.refundAmount ?? 0) || 0));
  const penaltyAmount = Math.max(0, Math.round(Number(body.penaltyAmount ?? 0) || 0));
  const penaltyPoints = Math.max(0, Math.round(Number(body.penaltyPoints ?? 0) || 0));
  if ((resolutionType === "REFUND" || resolutionType === "PARTIAL") && refundAmount <= 0) {
    return NextResponse.json({ ok: false, error: "مبلغ برگشتی باید بیشتر از صفر باشد." }, { status: 422 });
  }
  if (resolutionType === "PENALTY" && penaltyAmount <= 0 && penaltyPoints <= 0) {
    return NextResponse.json({ ok: false, error: "مبلغ یا امتیاز جریمه باید مشخص شود." }, { status: 422 });
  }

  const order = complaint.order;
  const totalFinancial = refundAmount + penaltyAmount;
  const needsSecond = resolutionNeedsSecondApproval(totalFinancial, settings.complaints.dualApprovalAmount);

  /* ── تأیید دوم ── */
  if (needsSecond) {
    const draft = {
      resolutionType,
      refundAmount,
      penaltyAmount,
      penaltyPoints,
      resolutionNotes,
      submittedByAdminId: admin.id,
      submittedByAdminName: admin.displayName,
      submittedAt: new Date().toISOString(),
    };

    /* بار دوم — تأیید توسط SUPER_ADMIN متفاوت از ثبت‌کننده */
    if (body.approveSecond) {
      if (admin.adminRole !== "super_admin") {
        return NextResponse.json(
          { ok: false, error: "تأیید دوم فقط با نقش مدیر ارشد (SUPER_ADMIN) امکان‌پذیر است." },
          { status: 403 },
        );
      }
      const pending = complaint.pendingResolutionJson ? (JSON.parse(complaint.pendingResolutionJson) as typeof draft) : null;
      if (!pending) {
        return NextResponse.json(
          { ok: false, error: "پیش‌نویس اقدام مالی یافت نشد — ابتدا حل پرونده را ثبت کنید." },
          { status: 409 },
        );
      }
      if (pending.submittedByAdminId === admin.id) {
        return NextResponse.json(
          { ok: false, error: "تأیید دوم باید توسط ادمین دیگری غیر از ثبت‌کننده انجام شود." },
          { status: 403 },
        );
      }
      /* اجرای نهایی با مقادیر پیش‌نویس */
      return executeResolution(complaint, pending, admin, settings.complaints, true);
    }

    /* بار اول — ثبت پیش‌نویس و درخواست تأیید دوم */
    await db.objection.update({
      where: { id },
      data: { pendingResolutionJson: JSON.stringify(draft), status: complaint.status === "OPEN" ? "UNDER_REVIEW" : complaint.status },
    });
    await auditComplaintAction("COMPLAINT_FINANCIAL_ACTION", { id: admin.id, name: admin.displayName, role: admin.role }, id, {
      stage: "DRAFT_SUBMITTED",
      requiresSecondApproval: true,
      totalFinancial,
      draft,
    });
    await notifyAdmins(
      "COMPLAINT_OPENED",
      "نیاز به تأیید دوم",
      `اقدام مالی «${COMPLAINT_RESOLUTION_TYPE_FA[resolutionType]}» روی پرونده سفارش ${order.orderNumber} به مبلغ ${totalFinancial.toLocaleString("fa-IR")} تومان نیاز به تأیید دوم مدیر ارشد دارد.`,
      order.id,
    );
    return NextResponse.json(
      {
        ok: true,
        requiresSecondApproval: true,
        pending: true,
        messageFa: "اقدام مالی بالای سقف است — پیش‌نویس ثبت شد و در انتظار تأیید دوم مدیر ارشد (SUPER_ADMIN) است.",
      },
      { status: 202 },
    );
  }

  return executeResolution(complaint, { resolutionType, refundAmount, penaltyAmount, penaltyPoints, resolutionNotes }, admin, settings.complaints, false);
}

/* ── اجرای نهایی حل پرونده در تراکنش ── */
async function executeResolution(
  complaint: {
    id: string;
    orderId: string;
    status: string;
    openedByUserId: string | null;
    order: {
      id: string;
      orderNumber: string;
      customerId: string;
      installerId: string | null;
      shopId: string | null;
      customer: { role: string } | null;
      installer: { role: string } | null;
      shop: { role: string } | null;
      escrowHold: { id: string; status: string; amountCaptured: number; amountReleased: number } | null;
    } | null;
  },
  draft: {
    resolutionType: ComplaintResolutionType;
    refundAmount: number;
    penaltyAmount: number;
    penaltyPoints: number;
    resolutionNotes: string;
  },
  admin: { id: string; displayName: string; role: string; adminRole: string | null },
  complaintsSettings: {
    allowNegativeRecovery: boolean;
    penaltyRecipient: "CUSTOMER" | "PLATFORM";
  },
  wasSecondApproved: boolean,
) {
  const order = complaint.order;
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 409 });
  }

  const resolutionType = draft.resolutionType;
  const status = RESOLUTION_STATUS[resolutionType] ?? "RESOLVED_REJECTED";
  const now = new Date();

  /* طرف مقابل برای جریمه — نصاب یا فروشگاه */
  const againstUserId = order.installerId ?? order.shopId;
  const againstRole = order.installerId ? "installer" : "shop";

  const financial = await db.$transaction(async (tx) => {
    await tx.objection.update({
      where: { id: complaint.id },
      data: {
        status,
        resolvedAt: now,
        closedAt: now,
        resolutionType,
        resolutionNotes: draft.resolutionNotes,
        resolutionNote: draft.resolutionNotes,
        refundAmount: draft.refundAmount || null,
        penaltyAmount: draft.penaltyAmount || null,
        penaltyPoints: draft.penaltyPoints || null,
        pendingResolutionJson: null,
        secondApprovalAdminId: wasSecondApproved ? admin.id : null,
        secondApprovalAt: wasSecondApproved ? now : null,
        /* قفل امانی با حل پرونده آزاد می‌شود */
      },
    });

    const result = await applyFinancialResolution(tx, {
      resolutionType,
      refundAmount: draft.refundAmount,
      penaltyAmount: draft.penaltyAmount,
      customerId: order.customerId,
      customerRole: order.customer?.role ?? "customer",
      againstUserId,
      againstRole,
      shopId: order.shopId,
      installerId: order.installerId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      penaltyRecipient: complaintsSettings.penaltyRecipient,
      allowNegativeRecovery: complaintsSettings.allowNegativeRecovery,
    });

    /* وضعیت امانی سفارش برای REFUND کامل — اگر هنوز HELD است */
    if (resolutionType === "REFUND" && order.escrowHold && order.escrowHold.status === "HELD") {
      await tx.order.update({
        where: { id: order.id },
        data: { escrowStatus: "REFUNDED" },
      });
    }

    return result;
  });

  await auditComplaintAction("COMPLAINT_RESOLVED", { id: admin.id, name: admin.displayName, role: admin.role }, complaint.id, {
    resolutionType,
    refundAmount: draft.refundAmount,
    penaltyAmount: draft.penaltyAmount,
    penaltyPoints: draft.penaltyPoints,
    wasSecondApproved,
  });
  if (financial.ledgerKinds.length > 0) {
    await auditComplaintAction("COMPLAINT_FINANCIAL_ACTION", { id: admin.id, name: admin.displayName, role: admin.role }, complaint.id, {
      resolutionType,
      ...financial,
    });
  }

  /* اعلان حل به طرفین */
  const recipients = new Set<string>();
  recipients.add(order.customerId);
  if (order.installerId) recipients.add(order.installerId);
  if (order.shopId) recipients.add(order.shopId);
  for (const userId of recipients) {
    const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
    await notify({
      userId,
      role: user?.role ?? "customer",
      type: "COMPLAINT_RESOLVED",
      title: "پرونده شکایت حل شد",
      body: `پرونده سفارش ${order.orderNumber} با «${COMPLAINT_RESOLUTION_TYPE_FA[resolutionType]}» حل شد.`,
      relatedOrderId: order.id,
    });
  }

  return NextResponse.json({
    ok: true,
    resolved: true,
    status,
    financial,
  });
}
