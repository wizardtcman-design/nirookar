import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { loadPlatformSettings } from "@/server/installer-view";
import { appendOrderEvent } from "@/server/orders";
import { notify } from "@/server/escrow";
import { getSessionUser } from "@/server/session";

const MAX_PHOTO_DATAURL_CHARS = 420_000;

/**
 * POST /api/orders/[id]/supplementary-invoices — صدور فاکتور متمم توسط نصاب
 * (بیلد 017 — بخش ۹.۱). فقط وقتی escrowStatus = HELD. مبلغ + دلیل الزامی
 * (۱۰ تا ۵۰۰ کاراکتر) + عکس شاهد اختیاری فشرده ۲۰۰KB.
 * سقف فاکتورهای فعال per سفارش: escrow.maxSupplementaryInvoices از تنظیمات.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "installer") {
    return NextResponse.json({ ok: false, error: "صدور فاکتور متمم فقط برای حساب نصاب فعال است." }, { status: 403 });
  }

  const { id } = await context.params;

  const order = await db.order.findUnique({
    where: { id },
    include: { customer: { select: { id: true, role: true } } },
  });
  if (!order || order.installerId !== session.id) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد یا متعلق به شما نیست." }, { status: 404 });
  }
  if (order.escrowStatus !== "HELD") {
    return NextResponse.json({ ok: false, error: "فاکتور متمم فقط برای سفارش در حساب امانی صادر می‌شود." }, { status: 403 });
  }
  if (!["IN_PROGRESS", "SCHEDULED", "INSTALLER_ACCEPTED"].includes(order.status)) {
    return NextResponse.json({ ok: false, error: "سفارش در مرحله صدور فاکتور متمم نیست." }, { status: 400 });
  }

  const settings = await loadPlatformSettings();
  const activeCount = await db.supplementaryInvoice.count({ where: { orderId: order.id, status: "PENDING" } });
  if (activeCount >= settings.escrow.maxSupplementaryInvoices) {
    return NextResponse.json(
      {
        ok: false,
        error: `حداکثر ${settings.escrow.maxSupplementaryInvoices.toLocaleString("fa-IR")} فاکتور متمم فعال برای هر سفارش مجاز است (طبق تنظیمات پلتفرم).`,
      },
      { status: 422 },
    );
  }

  let body: { amount?: number; reason?: string; evidencePhotoUrl?: string };
  try {
    body = (await request.json()) as { amount?: number; reason?: string; evidencePhotoUrl?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const amount = Math.round(Number(body.amount ?? 0));
  const reason = String(body.reason ?? "").trim();
  const evidence = String(body.evidencePhotoUrl ?? "");

  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ ok: false, error: "مبلغ متمم باید عددی مثبت باشد." }, { status: 400 });
  }
  if (amount > 2_000_000_000) {
    return NextResponse.json({ ok: false, error: "مبلغ متمم خارج از سقف مجاز است." }, { status: 422 });
  }
  if (reason.length < 10 || reason.length > 500) {
    return NextResponse.json({ ok: false, error: "دلیل فاکتور متمم باید ۱۰ تا ۵۰۰ کاراکتر باشد." }, { status: 400 });
  }
  const evidenceOk = evidence === "" || (evidence.startsWith("data:image/") && evidence.length <= MAX_PHOTO_DATAURL_CHARS);
  if (!evidenceOk) {
    return NextResponse.json({ ok: false, error: "عکس شاهد نامعتبر است (باید تصویر فشرده‌شده ۲۰۰KB باشد)." }, { status: 422 });
  }

  const invoice = await db.supplementaryInvoice.create({
    data: {
      orderId: order.id,
      installerId: session.id,
      amount,
      reason,
      evidencePhotoUrl: evidence || null,
    },
  });

  await appendOrderEvent({
    orderId: order.id,
    fromStatus: order.status,
    toStatus: order.status,
    eventType: "SUPPLEMENTARY_REQUESTED",
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    note: reason,
    metadata: JSON.stringify({ amount, invoiceId: invoice.id }),
  });

  await notify({
    userId: order.customer.id,
    role: order.customer.role,
    type: "SUPPLEMENTARY_REQUESTED",
    title: "درخواست فاکتور متمم",
    body: `نصاب برای سفارش ${order.orderNumber} فاکتور متمم ${amount.toLocaleString("fa-IR")} تومان ثبت کرد — ${reason}`,
    relatedOrderId: order.id,
  });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "SUPPLEMENTARY_INVOICE_CREATED",
    entityType: "SupplementaryInvoice",
    entityId: invoice.id,
    details: { orderId: order.id, orderNumber: order.orderNumber, amount, reason },
  });

  return NextResponse.json({ ok: true, invoiceId: invoice.id });
}

/** GET — فهرست فاکتورهای متمم سفارش (نصاب صاحب، مشتری صاحب، ادمین) */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  const { id } = await context.params;

  const order = await db.order.findUnique({ where: { id }, select: { id: true, customerId: true, installerId: true } });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }
  const allowed = order.customerId === session.id || order.installerId === session.id || session.role === "admin";
  if (!allowed) {
    return NextResponse.json({ ok: false, error: "دسترسی مجاز نیست." }, { status: 403 });
  }

  const invoices = await db.supplementaryInvoice.findMany({
    where: { orderId: order.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, amount: true, reason: true, status: true, createdAt: true, decidedAt: true, evidencePhotoUrl: true, installerId: true },
  });

  return NextResponse.json({
    ok: true,
    invoices: invoices.map((invoice) => ({
      id: invoice.id,
      amount: invoice.amount,
      reason: invoice.reason,
      status: invoice.status,
      createdAt: invoice.createdAt.toISOString(),
      decidedAt: invoice.decidedAt?.toISOString() ?? null,
      hasEvidence: Boolean(invoice.evidencePhotoUrl),
      isMine: invoice.installerId === session.id,
    })),
  });
}
