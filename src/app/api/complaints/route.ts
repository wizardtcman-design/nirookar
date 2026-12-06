import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { consumeRateLimit } from "@/server/rate-limit";
import { notify } from "@/server/escrow";
import { loadPlatformSettings } from "@/server/installer-view";
import {
  countOpenComplaints,
  notifyAdmins,
  resolveComplaintParties,
  slaDueAtForPriority,
  auditComplaintAction,
} from "@/server/complaints";
import {
  COMPLAINT_PRIORITY_ORDER,
  COMPLAINT_TYPE_FA,
  isOrderComplainable,
  type ComplaintPriority,
  type ComplaintType,
} from "@shared/complaint-core";

const COMPLAINT_TYPES: readonly ComplaintType[] = [
  "SERVICE_QUALITY",
  "PRODUCT_RETURN",
  "SUPPLEMENTARY_REJECTED",
  "CUSTOMER_OBJECTION",
  "PAYMENT",
  "CANCELLATION",
  "OTHER",
];

/**
 * POST /api/complaints — ثبت شکایت جدید (بیلد 025).
 * هر طرف سفارش (مشتری/نصاب/فروشگاه) فقط برای سفارش خودش (RBAC سختگیرانه).
 * سقف شکایت باز + سقف نرخ ۵ در روز؛ شکایت روی سفارش ناموجود/بسته 409.
 * SLA از اولویت و تنظیمات؛ قفل امانی lazy طبق تنظیمات.
 */
export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای ثبت شکایت باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer" && session.role !== "installer" && session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "ثبت شکایت فقط برای طرفین سفارش فعال است." }, { status: 403 });
  }

  const settings = await loadPlatformSettings();
  if (!settings.complaints.enabled) {
    return NextResponse.json({ ok: false, error: "ثبت شکایت در حال حاضر غیرفعال است." }, { status: 403 });
  }

  /* سقف نرخ — ۵ شکایت در روز */
  if (!consumeRateLimit(`complaint-open:${session.id}`, 5, 86_400_000)) {
    return NextResponse.json(
      { ok: false, error: "سقف ثبت شکایت روزانه پر شده است؛ لطفاً فردا دوباره تلاش کنید." },
      { status: 429 },
    );
  }

  /* سقف شکایت باز هم‌زمان */
  const openCount = await countOpenComplaints(session.id);
  if (openCount >= settings.complaints.maxOpenPerUser) {
    return NextResponse.json(
      {
        ok: false,
        error: `حداکثر ${settings.complaints.maxOpenPerUser.toLocaleString("fa-IR")} پرونده باز هم‌زمان مجاز است؛ تا حل پرونده‌های فعلی منتظر بمانید.`,
      },
      { status: 409 },
    );
  }

  let body: { orderId?: string; type?: string; priority?: string; subject?: string; description?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const orderId = String(body.orderId ?? "").trim();
  if (!orderId) {
    return NextResponse.json({ ok: false, error: "سفارش شکایت مشخص نشده است." }, { status: 400 });
  }

  const type = String(body.type ?? "OTHER").toUpperCase() as ComplaintType;
  if (!COMPLAINT_TYPES.includes(type)) {
    return NextResponse.json({ ok: false, error: "نوع شکایت نامعتبر است." }, { status: 422 });
  }
  const priority = (COMPLAINT_PRIORITY_ORDER.includes(String(body.priority ?? "NORMAL").toUpperCase() as ComplaintPriority)
    ? String(body.priority ?? "NORMAL").toUpperCase()
    : "NORMAL") as ComplaintPriority;

  const subject = String(body.subject ?? "").trim().slice(0, 120);
  const description = String(body.description ?? "").trim().slice(0, settings.complaints.messageMaxLength);
  if (subject.length < 3) {
    return NextResponse.json({ ok: false, error: "موضوع شکایت را وارد کنید (حداقل ۳ کاراکتر)." }, { status: 422 });
  }
  if (description.length < 10) {
    return NextResponse.json({ ok: false, error: "شرح شکایت باید حداقل ۱۰ کاراکتر باشد." }, { status: 422 });
  }

  /* RBAC سختگیرانه — فقط طرف سفارش */
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      customerId: true,
      installerId: true,
      shopId: true,
      customer: { select: { id: true, role: true } },
      installer: { select: { id: true, role: true } },
      shop: { select: { id: true, role: true } },
    },
  });
  if (!order) {
    return NextResponse.json({ ok: false, error: "سفارش یافت نشد." }, { status: 404 });
  }
  const isParty =
    order.customerId === session.id ||
    (order.installerId !== null && order.installerId === session.id) ||
    (order.shopId !== null && order.shopId === session.id);
  if (!isParty) {
    return NextResponse.json({ ok: false, error: "شکایت فقط روی سفارش خودتان امکان‌پذیر است." }, { status: 403 });
  }
  if (!isOrderComplainable(order.status)) {
    return NextResponse.json(
      { ok: false, error: "شکایت روی سفارش بسته‌شده/لغوشده امکان‌پذیر نیست." },
      { status: 409 },
    );
  }

  /* هر سفارش فقط یک پرونده باز هم‌زمان */
  const existingOpen = await db.objection.findFirst({
    where: { orderId, status: { in: ["OPEN", "UNDER_REVIEW", "NEED_INFO", "ESCALATED"] } },
    select: { id: true },
  });
  if (existingOpen) {
    return NextResponse.json({ ok: false, error: "پرونده باز روی این سفارش قبلاً ثبت شده است." }, { status: 409 });
  }

  const now = new Date();
  const slaDueAt = await slaDueAtForPriority(now, priority);
  const openerRole = session.role === "customer" ? "CUSTOMER" : session.role === "installer" ? "INSTALLER" : "SHOP";
  const parties = resolveComplaintParties(order, openerRole);

  const complaint = await db.objection.create({
    data: {
      orderId: order.id,
      customerId: order.customerId,
      /* reason = شرح — سازگاری با جریان قدیمی بیلد ۰۱۷/۰۲۲ */
      reason: description,
      objectionType: type === "PRODUCT_RETURN" ? "PRODUCT_RETURN" : "SERVICE",
      type,
      priority,
      status: "OPEN",
      subject,
      description,
      openedByUserId: session.id,
      openedByRole: openerRole,
      againstUserId: parties.againstUserId,
      againstShopId: parties.againstShopId,
      slaDueAt,
    },
  });

  await auditComplaintAction("COMPLAINT_OPENED", { id: session.id, name: session.displayName, role: session.role }, complaint.id, {
    orderId: order.id,
    orderNumber: order.orderNumber,
    type,
    priority,
  });

  /* اعلان به ادمین‌ها و طرف مقابل — بدون افشای اطلاعات تماس */
  await notifyAdmins(
    "COMPLAINT_OPENED",
    "شکایت جدید ثبت شد",
    `پرونده «${subject}» روی سفارش ${order.orderNumber} ثبت شد — اولویت ${priority}.`,
    order.id,
  );
  const againstUserId = parties.againstUserId;
  if (againstUserId) {
    const against = await db.user.findUnique({ where: { id: againstUserId }, select: { role: true } });
    await notify({
      userId: againstUserId,
      role: against?.role ?? "customer",
      type: "COMPLAINT_OPENED",
      title: "شکایت جدید ثبت شد",
      body: `پرونده «${subject}» روی سفارش ${order.orderNumber} ثبت شد — از بخش «پشتیبانی و شکایات» پاسخ دهید.`,
      relatedOrderId: order.id,
    });
  }

  return NextResponse.json({ ok: true, complaintId: complaint.id, slaDueAt: slaDueAt.toISOString() }, { status: 201 });
}
