import { db } from "@/lib/db";
import {
  ESCROW_CONTACT_LOCK_CUSTOMER_FA,
  ORDER_PAYMENT_PENDING_FA,
  canCustomerCancel,
  computePriorityStatus,
  isEscrowUnlocked,
  parseOrderPayload,
  priorityTimeLeftFA,
  slotLabelFA,
  type OrderEscrowStatus,
  type OrderPricingMethod,
  type OrderPricingPayload,
  type OrderPriorityStatus,
  type OrderStatus,
  type OrderTimelineEvent,
} from "@shared/order-core";
import { getTradeLabel } from "@shared/trades";
import { loadPlatformSettings } from "./installer-view";

/**
 * کمک‌تابع‌های مشترک سرور برای موتور سفارش — بیلد 015 (گام ۵).
 *
 * همه مسیرهای /api/orders*، /api/customer/orders*، /api/installer/orders* و
 * /api/admin/orders* از اینجا شماره سفارش، تایم‌لاین Append-Only و سریال‌سازی
 * ایمن (قفل آدرس/شماره برای نصاب) می‌گیرند تا قانون ضد تبانی یک‌جا اعمال شود.
 */

/* ─────────── شماره سفارش ─────────── */

function candidateOrderNumber(): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `NR-${y}${m}${d}-${rand}`;
}

/** شماره یکتای سفارش — با تلاش مجدد در صورت تصادم (۸ بار) */
export async function createUniqueOrderNumber(): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = candidateOrderNumber();
    const exists = await db.order.findUnique({
      where: { orderNumber: candidate },
      select: { id: true },
    });
    if (!exists) return candidate;
  }
  return `NR-${Date.now().toString(36).toUpperCase()}`;
}

/* ─────────── تایم‌لاین Append-Only ─────────── */

export interface AppendOrderEventInput {
  orderId: string;
  fromStatus: string | null;
  toStatus: string;
  actorId?: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  note?: string | null;
  /** بیلد 016 — نوع رویداد صریح (CREATED / PROPOSAL_SUBMITTED / PRIORITY_EXPIRED / ...) */
  eventType?: string | null;
  /** بیلد 016 — متادیتا JSON (مثلاً مبلغ پیشنهاد) */
  metadata?: string | null;
}

/** ثبت رویداد تایم‌لاین — فقط افزودنی؛ ویرایش/حذف وجود ندارد */
export async function appendOrderEvent(input: AppendOrderEventInput): Promise<void> {
  await db.orderEvent.create({
    data: {
      orderId: input.orderId,
      fromStatus: input.fromStatus ?? null,
      toStatus: input.toStatus,
      actorId: input.actorId ?? null,
      actorName: input.actorName ?? null,
      actorRole: input.actorRole ?? null,
      note: input.note ?? null,
      eventType: input.eventType ?? "STATUS_CHANGED",
      metadata: input.metadata ?? null,
    },
  });
}

/** خواندن تایم‌لاین سفارش مرتب بر اساس زمان */
export function readOrderTimeline(
  events: { id: string; fromStatus: string | null; toStatus: string; actorName: string | null; actorRole: string | null; note: string | null; createdAt: Date }[],
): OrderTimelineEvent[] {
  return [...events]
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((event) => ({
      id: event.id,
      fromStatus: (event.fromStatus as OrderStatus | null) ?? null,
      toStatus: event.toStatus as OrderStatus,
      actorName: event.actorName,
      actorRole: event.actorRole,
      note: event.note,
      createdAt: event.createdAt.toISOString(),
    }));
}

/* ─────────── سریال‌سازی ایمن ─────────── */

/**
 * ⚠️ قانون ضد تبانی بیلد 015: تا فعال شدن پرداخت امانی (بیلد 017)، آدرس و
 * شماره تماس مشتری در پاسخِ مسیرهای نصاب هرگز خارج نمی‌شود — رشته‌های قفل
 * صادقانه جایگزین می‌شوند. ادمین و خودِ مشتری محدود نیستند.
 */
export const ORDER_ADDRESS_LOCK_FA = "🔒 آدرس پس از پرداخت امانی باز می‌شود (بیلد 017)";
export const ORDER_PHONE_LOCK_FA = "🔒 شماره تماس پس از پرداخت امانی باز می‌شود (بیلد 017)";

/** نمای کارت سفارش — پایه مشترک مشتری/نصاب/ادمین */
export interface OrderCardView {
  id: string;
  orderNumber: string;
  /** بیلد 022: سفارش محصول شغل ندارد */
  tradeCode: string | null;
  tradeLabel: string;
  pricingMethod: OrderPricingMethod;
  status: OrderStatus;
  estimatedAmount: number | null;
  depositAmount: number | null;
  bnplRequested: boolean;
  customerName: string | null;
  installerName: string | null;
  createdAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
  /** لغو تا قبل از پذیرش نصاب ممکن است */
  canCancel: boolean;
  /** true فقط در نمای نصاب — پرداخت امانی هنوز در بیلد 017 است */
  addressLocked: boolean;
  phoneLocked: boolean;
  /** یادداشت صادقانه پرداخت — همه نماها */
  paymentPendingNotice: string;

  /* ── بیلد 017 — پرداخت امانی ── */
  /** وضعیت امانی سفارش — NONE / HELD / RELEASED / REFUNDED */
  escrowStatus: OrderEscrowStatus;
  /** آیا آدرس و شماره تماس طرفین باز است (HELD | RELEASED) */
  escrowUnlocked: boolean;
  /** شماره تماس نصاب — فقط برای مشتری/ادمین و پس از پرداخت امانی */
  installerPhone: string | null;

  /* ── بیلد 016 — قانون ۲ ساعته + تقویم + پیشنهاد ── */
  /** وضعیت اولویت لحظه‌ای (ALL / SHOP_EXCLUSIVE / CITY_WIDE) */
  priorityStatus: OrderPriorityStatus;
  /** پایان پنجره اولویت فروشگاه (ISO) — null اگر بدون فروشگاه معرف */
  priorityUntil: string | null;
  /** برچسب باقیمانده پنجره — «تا ۴۵ دقیقه دیگر» */
  priorityTimeLeft: string | null;
  /** نام فروشگاه معرف — برای Badge «نصاب منتخب» و خط راهنمای مشتری */
  referredShopName: string | null;
  /** شناسه User فروشگاه معرف */
  referringShopId: string | null;
  /** شیفت رزروشده سفارش — برچسب کامل فارسی */
  scheduledSlotLabel: string | null;
  scheduledSlotId: string | null;

  /* ── بیلد 022 — نوع سفارش ── */
  /** SERVICE (خدمت نصاب) | PRODUCT (سفارش محصول فروشگاه) */
  orderType: "SERVICE" | "PRODUCT";

  /* ── بیلد 027 — نوع خدمت ── */
  /** SERVICE (خدمت نصاب) | TRANSPORT (سفر حمل وانت بار) */
  serviceKind: "SERVICE" | "TRANSPORT";
}

interface OrderRowInput {
  id: string;
  orderNumber: string;
  /** بیلد 022: در سفارش محصول خالی است */
  tradeCode: string | null;
  pricingMethod: string;
  status: string;
  estimatedAmount: number | null;
  depositAmount: number | null;
  bnplRequested: boolean;
  createdAt: Date;
  acceptedAt: Date | null;
  completedAt: Date | null;
  /* ── بیلد 016 — اولویت فروشگاه و شیفت ── */
  referringShopId?: string | null;
  shopPriorityUntil?: Date | null;
  priorityStatus?: string | null;
  scheduledSlotId?: string | null;
  scheduledSlot?: { date: string; startTime: string; endTime: string } | null;
  referringShop?: { shopProfile?: { shopName: string } | null } | null;
  customer?: { displayName: string | null } | null;
  installer?: { displayName: string | null; fullName?: string | null; phone?: string | null } | null;
  /* ── بیلد 017 — امانی ── */
  escrowStatus?: string | null;
  /* ── بیلد 022 — نوع سفارش و ارسال مرسوله (همه اختیاری تا مسیرهای قدیمی نشکنند) ── */
  orderType?: string | null;
  /* ── بیلد 027 — نوع خدمت (اختیاری تا مسیرهای قدیمی نشکنند) ── */
  serviceKind?: string | null;
  shippingAddress?: string | null;
  shippingPhone?: string | null;
  shippingNotes?: string | null;
  trackingNumber?: string | null;
}

/** سریال‌سازی کارت — نقش بیننده قفل‌ها را تعیین می‌کند */
export function serializeOrderCard(
  order: OrderRowInput,
  viewer: "customer" | "installer" | "admin",
): OrderCardView {
  const method = (order.pricingMethod as OrderPricingMethod) ?? "CALCULATOR";
  const priority = computePriorityStatus(order.referringShopId ?? null, order.shopPriorityUntil ?? null);
  const escrowUnlocked = isEscrowUnlocked(order.escrowStatus);
  const escrowStatus = ((order.escrowStatus as OrderEscrowStatus) ?? "NONE") satisfies OrderEscrowStatus;
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    tradeCode: order.tradeCode,
    tradeLabel: getTradeLabel(order.tradeCode ?? ""),
    pricingMethod: ORDER_PRICING_METHODS_SAFE.has(method) ? method : "CALCULATOR",
    status: (order.status as OrderStatus) ?? "AWAITING_INSTALLER",
    estimatedAmount: order.estimatedAmount,
    depositAmount: order.depositAmount,
    bnplRequested: order.bnplRequested,
    customerName: order.customer?.displayName ?? null,
    installerName: order.installer?.fullName ?? order.installer?.displayName ?? null,
    createdAt: order.createdAt.toISOString(),
    acceptedAt: order.acceptedAt?.toISOString() ?? null,
    completedAt: order.completedAt?.toISOString() ?? null,
    canCancel: viewer === "customer" && canCustomerCancel(order.status),
    addressLocked: viewer === "installer" && !escrowUnlocked,
    phoneLocked: viewer === "installer" && !escrowUnlocked,
    paymentPendingNotice: ORDER_PAYMENT_PENDING_FA,

    escrowStatus,
    escrowUnlocked,
    installerPhone:
      escrowUnlocked && viewer !== "installer"
        ? (order.installer?.phone ?? null)
        : viewer === "customer" && order.installer
          ? ESCROW_CONTACT_LOCK_CUSTOMER_FA
          : null,

    priorityStatus: priority,
    priorityUntil: order.shopPriorityUntil?.toISOString() ?? null,
    priorityTimeLeft: priority === "SHOP_EXCLUSIVE" ? priorityTimeLeftFA(order.shopPriorityUntil ?? null) : null,
    referredShopName: order.referringShop?.shopProfile?.shopName ?? null,
    referringShopId: order.referringShopId ?? null,
    scheduledSlotLabel: order.scheduledSlot ? slotLabelFA(order.scheduledSlot.date, order.scheduledSlot.startTime, order.scheduledSlot.endTime) : null,
    scheduledSlotId: order.scheduledSlotId ?? null,

    /* ── بیلد 022 — نوع سفارش (پیش‌فرض SERVICE برای ردیف‌های قدیمی) ── */
    orderType: order.orderType === "PRODUCT" ? "PRODUCT" : "SERVICE",

    /* ── بیلد 027 — نوع خدمت (پیش‌فرض SERVICE برای ردیف‌های قدیمی) ── */
    serviceKind: order.serviceKind === "TRANSPORT" ? "TRANSPORT" : "SERVICE",
  };
}

const ORDER_PRICING_METHODS_SAFE = new Set<string>(["CALCULATOR", "PHOTO_VISIT", "IN_PERSON_VISIT"]);

/**
 * نمای پیشنهاد قیمتی برای مشتری — شامل اطلاعات اعتبار نصاب (بیلد 013) بدون
 * هیچ داده تماسی (قانون ضد تبانی).
 */
export interface ProposalCustomerView {
  id: string;
  orderId: string;
  installerId: string;
  installerName: string | null;
  /** شناسه پروفایل عمومی نصاب برای «مشاهده پروفایل کامل» */
  installerProfileId: string | null;
  rating: number | null;
  ratingCount: number | null;
  /** روزشمار عضویت — از createdAt پروفایل */
  membershipDays: number | null;
  affiliatedShopName: string | null;
  completedJobs: number | null;
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  amount: number;
  estimatedDurationMinutes: number | null;
  /** برچسب کامل شیفت پیشنهادی — «شنبه ۱۲ آبان — ساعت ۰۸:۰۰ تا ۱۲:۰۰» */
  slotLabel: string | null;
  slotId: string | null;
  introMessage: string | null;
  status: string;
  expiresAt: string | null;
  createdAt: string;
}

/** سریال‌سازی پیشنهاد برای نمای مشتری — از ردیف join-شده دیتابیس */
export function serializeProposalForCustomer(proposal: {
  id: string;
  orderId: string;
  installerId: string;
  amount: number;
  estimatedDurationMinutes: number | null;
  slotId: string | null;
  slot?: { date: string; startTime: string; endTime: string } | null;
  introMessage: string | null;
  status: string;
  expiresAt: Date | null;
  createdAt: Date;
  installer: {
    installerProfile: {
      id: string;
      fullName: string;
      rating: number | null;
      ratingCount: number | null;
      createdAt: Date;
      affiliatedShopName: string | null;
      completedJobs: number | null;
      punctualityScore: number | null;
      satisfactionScore: number | null;
      qualityScore: number | null;
    } | null;
  } | null;
}): ProposalCustomerView {
  const profile = proposal.installer?.installerProfile ?? null;
  return {
    id: proposal.id,
    orderId: proposal.orderId,
    installerId: proposal.installerId,
    installerName: profile?.fullName ?? null,
    installerProfileId: profile?.id ?? null,
    rating: profile?.rating ?? null,
    ratingCount: profile?.ratingCount ?? null,
    membershipDays: profile ? Math.max(0, Math.floor((Date.now() - profile.createdAt.getTime()) / 86_400_000)) : null,
    affiliatedShopName: profile?.affiliatedShopName ?? null,
    completedJobs: profile?.completedJobs ?? null,
    punctualityScore: profile?.punctualityScore ?? null,
    satisfactionScore: profile?.satisfactionScore ?? null,
    qualityScore: profile?.qualityScore ?? null,
    amount: proposal.amount,
    estimatedDurationMinutes: proposal.estimatedDurationMinutes,
    slotLabel: proposal.slot ? slotLabelFA(proposal.slot.date, proposal.slot.startTime, proposal.slot.endTime) : null,
    slotId: proposal.slotId ?? null,
    introMessage: proposal.introMessage ?? null,
    status: proposal.status,
    expiresAt: proposal.expiresAt?.toISOString() ?? null,
    createdAt: proposal.createdAt.toISOString(),
  };
}

/** نمای کامل سفارش — payload + تایم‌لاین + قفل‌های نقش‌محور */
export function serializeOrderDetail(
  order: OrderRowInput & {
    pricingPayload: string;
    events: Parameters<typeof readOrderTimeline>[0];
    customer?: { phone: string | null } | null;
    /* ── بیلد 017 — امانی/عکس/گارانتی (همه اختیاری تا مسیرهای قدیمی نشکنند) ── */
    photosBeforeJson?: string | null;
    photosAfterJson?: string | null;
    photosBeforeUploadedAt?: Date | null;
    photosAfterUploadedAt?: Date | null;
    customerApprovalDeadline?: Date | null;
    customerApprovedAt?: Date | null;
    autoApprovedAt?: Date | null;
    warrantyMonths?: number | null;
    warrantyIssuedAt?: Date | null;
    warrantySerial?: string | null;
  },
  viewer: "customer" | "installer" | "admin",
): OrderCardView & {
  payload: OrderPricingPayload | null;
  /** فقط نمای مشتری و ادمین؛ در نمای نصاب رشته قفل می‌شود */
  customerAddress: string | null;
  customerPhone: string | null;
  timeline: OrderTimelineEvent[];
  /** بیلد 017 — وضعیت امانی، عکس قبل/بعد، گارانتی و مهلت تأیید */
  escrowExtras: {
    status: OrderEscrowStatus;
    unlocked: boolean;
    customerApprovalDeadline: string | null;
    customerApprovedAt: string | null;
    autoApprovedAt: string | null;
    photosBefore: string[];
    photosAfter: string[];
    photosBeforeUploadedAt: string | null;
    photosAfterUploadedAt: string | null;
    warranty: { months: number; issuedAt: string; serial: string } | null;
  };
  /* ── بیلد 022 — ارسال مرسوله (فقط سفارش PRODUCT) ── */
  /** آدرس ارسال — ادمین/مشتری بدون قفل؛ نصاب تا پرداخت رشته قفل صادقانه */
  shippingAddress: string | null;
  shippingPhone: string | null;
  shippingNotes: string | null;
  /** شماره پیگیری مرسوله — در انتقال PREPARING→SHIPPED اجباری می‌شود */
  trackingNumber: string | null;
} {
  const card = serializeOrderCard(order, viewer);
  const parsed = parseOrderPayload(order.pricingPayload);
  const unlocked = card.escrowUnlocked;

  // ⚠️ قفل ضد تبانی در payload روش حضوری برای نمای نصاب — اعمال سمت سرور؛
  // پس از پرداخت امانی (HELD | RELEASED) آدرس واقعی باز می‌شود (بیلد 017).
  let payload: OrderPricingPayload | null = parsed;
  if (parsed?.method === "IN_PERSON_VISIT" && viewer === "installer" && !unlocked) {
    payload = { ...parsed, address: ORDER_ADDRESS_LOCK_FA };
  }

  // آدرس نمایشی — برای نصاب تا پرداخت رشته قفل
  const customerAddress =
    payload?.method === "IN_PERSON_VISIT" ? payload.address : null;

  const customerPhone =
    viewer === "installer" ? (unlocked ? (order.customer?.phone ?? null) : ORDER_PHONE_LOCK_FA) : (order.customer?.phone ?? null);

  function parsePhotos(raw: string | null | undefined): string[] {
    if (!raw) return [];
    try {
      const parsedPhotos: unknown = JSON.parse(raw);
      return Array.isArray(parsedPhotos) ? parsedPhotos.map(String) : [];
    } catch {
      return [];
    }
  }

  const warranty =
    order.warrantySerial && order.warrantyIssuedAt && order.warrantyMonths
      ? { months: order.warrantyMonths, issuedAt: order.warrantyIssuedAt.toISOString(), serial: order.warrantySerial }
      : null;

  return {
    ...card,
    payload,
    customerAddress,
    customerPhone,
    timeline: readOrderTimeline(order.events),
    /* ── بیلد 022 — ارسال مرسوله: ادمین/مشتری بدون قفل؛ نصاب تا پرداخت امانی رشته قفل ── */
    shippingAddress:
      card.orderType === "PRODUCT"
        ? viewer === "installer" && !unlocked
          ? ORDER_ADDRESS_LOCK_FA
          : (order.shippingAddress ?? null)
        : null,
    shippingPhone:
      card.orderType === "PRODUCT"
        ? viewer === "installer" && !unlocked
          ? ORDER_PHONE_LOCK_FA
          : (order.shippingPhone ?? null)
        : null,
    shippingNotes: card.orderType === "PRODUCT" ? (order.shippingNotes ?? null) : null,
    trackingNumber: card.orderType === "PRODUCT" ? (order.trackingNumber ?? null) : null,
    escrowExtras: {
      status: card.escrowStatus,
      unlocked,
      customerApprovalDeadline: order.customerApprovalDeadline?.toISOString() ?? null,
      customerApprovedAt: order.customerApprovedAt?.toISOString() ?? null,
      autoApprovedAt: order.autoApprovedAt?.toISOString() ?? null,
      photosBefore: parsePhotos(order.photosBeforeJson),
      photosAfter: parsePhotos(order.photosAfterJson),
      photosBeforeUploadedAt: order.photosBeforeUploadedAt?.toISOString() ?? null,
      photosAfterUploadedAt: order.photosAfterUploadedAt?.toISOString() ?? null,
      warranty,
    },
  };
}

/* ─────────── شغل‌های نصاب ─────────── */

/** شغل‌های یک پرونده نصاب (شغل اصلی + حداکثر ۲ شغل فرعی) */
export function installerTrades(mainTrade: string | null, secondaryRaw: string | null): string[] {
  const secondary = (() => {
    if (!secondaryRaw) return [];
    try {
      const parsed: unknown = JSON.parse(secondaryRaw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  })();
  const trades = [mainTrade, ...secondary].filter((key): key is string => Boolean(key));
  return [...new Set(trades)];
}

/** خواندن تنظیمات با helper مشترک — برای snapshot کمیسیون و اعتبارسنجی روش‌ها */
export { loadPlatformSettings };
