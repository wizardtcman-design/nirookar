import type {
  OrderEscrowStatus,
  OrderPricingMethod,
  OrderPricingPayload,
  OrderPriorityStatus,
  OrderStatus,
  OrderTimelineEvent,
} from "@shared/order-core";

/**
 * مدل‌های سفارش سمت کلاینت وب — بیلد 015 + بیلد 016.
 * قراردادهای API واقعی: /api/orders، /api/customer/orders*، /api/installer/orders*،
 * /api/installer/availability*، /api/proposals*، /api/customer/proposals*، /api/admin/orders*.
 * ⚠️ در نمای نصاب، customerAddress/customerPhone رشته قفل صادقانه می‌آیند (سرور اعمال می‌کند).
 */

/** کارت سفارش — پایه مشترک لیست‌ها */
export interface OrderCardData {
  id: string;
  orderNumber: string;
  tradeCode: string;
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
  canCancel: boolean;
  addressLocked: boolean;
  phoneLocked: boolean;
  paymentPendingNotice: string;

  /* ── بیلد 016 — قانون ۲ ساعته + تقویم ── */
  priorityStatus: OrderPriorityStatus;
  priorityUntil: string | null;
  priorityTimeLeft: string | null;
  referredShopName: string | null;
  referringShopId: string | null;
  scheduledSlotLabel: string | null;
  scheduledSlotId: string | null;

  /* ── بیلد 017 — پرداخت امانی ── */
  escrowStatus: OrderEscrowStatus;
  escrowUnlocked: boolean;
  /** شماره تماس نصاب — برای مشتری/ادمین؛ تا قبل از پرداخت، رشته قفل صادقانه */
  installerPhone: string | null;

  /* ── بیلد 022 — نوع سفارش (پیش‌فرض SERVICE) ── */
  orderType?: "SERVICE" | "PRODUCT";

  /* ── بیلد 027 — نوع خدمت (پیش‌فرض SERVICE؛ TRANSPORT = سفر حمل وانت بار) ── */
  serviceKind?: "SERVICE" | "TRANSPORT";
}

/* ─────────── بیلد 017 — پرداخت امانی ─────────── */

/** پس‌زمینه امانی سفارش — در پاسخ جزئیات مشتری/نصاب */
export interface OrderEscrowExtras {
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
}

/** رسید پرداخت سندباکس — در جزئیات سفارش و کیف پول مشتری */
export interface PaymentRowData {
  id: string;
  amount: number;
  kind: string;
  kindLabel?: string;
  status: string;
  gateway: string;
  refId: string | null;
  cardMask: string | null;
  createdAt: string;
  capturedAt: string | null;
  orderNumber?: string;
}

/** فاکتور متمم — نمای مشتری/نصاب/ادمین */
export interface SupplementaryInvoiceData {
  id: string;
  amount: number;
  reason: string;
  status: string;
  createdAt: string;
  decidedAt: string | null;
  evidencePhotoUrl?: string | null;
  installerName?: string | null;
}

/** اعتراض مشتری به پایان کار */
export interface ObjectionData {
  id: string;
  reason: string;
  status: string;
  createdAt: string;
}

/** خلاصه بلوکه امانی — snapshot تسویه */
export interface EscrowHoldData {
  id: string;
  amountCaptured: number;
  status: string;
  platformShareAmount: number;
  shopShareAmount: number;
  installerShareAmount: number;
  amountReleased?: number | null;
  commissionPercentSnapshot?: number | null;
  shopSharePercentSnapshot?: number | null;
  forfeitPlatformAmount?: number | null;
  forfeitInstallerAmount?: number | null;
  releasedAt?: string | null;
  refundedAt?: string | null;
}

/** پیش‌نمایش شفاف لغو سفارش — GET /api/orders/[id]/cancel-preview */
export interface CancelPreviewData {
  canCancel: boolean;
  escrowStatus: string;
  refundToCustomer: number;
  platformShare: number;
  installerShare: number;
  amountCaptured: number;
  settlement: "NONE" | "FULL_REFUND" | "PARTIALLY_FORFEITED";
  message: string;
}

/** جزئیات کامل سفارش — payload + تایم‌لاین */
export interface OrderDetailData extends OrderCardData {
  payload: OrderPricingPayload | null;
  customerAddress: string | null;
  customerPhone: string | null;
  timeline: OrderTimelineEvent[];
  escrowExtras: OrderEscrowExtras;

  /* ── بیلد 022 — ارسال مرسوله (فقط سفارش PRODUCT؛ ادمین بدون قفل) ── */
  shippingAddress?: string | null;
  shippingPhone?: string | null;
  shippingNotes?: string | null;
  trackingNumber?: string | null;
}

/** قلم سفارش محصول — اسنپ‌شات قیمت لحظه ثبت (بیلد 022، نمای ادمین) */
export interface AdminProductItemData {
  id: string;
  productTitle: string;
  productPhoto: string | null;
  unitPrice: number;
  unitPriceAfterDiscount: number;
  quantity: number;
  lineTotal: number;
}

/** پیکربندی عمومی موتور سفارش از /api/platform/config */
export interface OrdersPublicConfig {
  /** روشن/خاموش سه روش قیمت‌گذاری — پویا از تنظیمات ادمین */
  pricingMethodsEnabled: Record<"SMART_CALCULATOR" | "PHOTO_VIDEO_VISIT" | "ON_SITE_DEPOSIT", boolean>;
  pricing: {
    /** بیلد ۰۱۸ — perKmPrice برای وانت بار (حالت حمل: قیمت پایه + هر کیلومتر) */
    calculator: Record<string, { unitType: "m2" | "meter" | "count" | "km"; basePrice: number; perKmPrice?: number; extras: { label: string; priceDelta: number }[] }>;
    photoVisit: { enabled: boolean; maxPhotos: number; maxVideoSeconds: number };
    inPersonVisit: { enabled: boolean; depositMin: number; depositMax: number; depositDefault: number; depositSplitOnForfeit: { platform: number; installer: number } };
  };
  bnpl: { enabled: boolean; installmentsCount: number; minAmount: number; maxAmount: number; label: string };
  /** بیلد 016 — قانون ۲ ساعته + پیشنهاد قیمت + تقویم ظرفیت */
  orderPriority: { shopPriorityMinutes: number; customerCanOverridePriority: boolean };
  proposal: { enabled: boolean; maxActivePerOrder: number; validityHours: number; minAmountSpreadPercent: number };
  availability: { maxSlotsPerDay: number; slotDurationMinutes: number; advanceBookingDays: number };
}

/* ─────────── بیلد 016 — تقویم ظرفیت ─────────── */

export interface AvailabilitySlotData {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  status: "AVAILABLE" | "BOOKED" | "BLOCKED";
  orderId: string | null;
  orderNumber: string | null;
  note: string | null;
}

export interface InstallerAvailabilityData {
  slots: AvailabilitySlotData[];
  settings: { maxSlotsPerDay: number; slotDurationMinutes: number; advanceBookingDays: number };
  today: string;
  lastBookableDay: string;
  hasFreeSlotNext7Days: boolean;
}

/* ─────────── بیلد 016 — پیشنهاد قیمت ─────────── */

/** پیشنهاد فعال خود نصاب روی کارت کارتابل */
export interface MyProposalData {
  id: string;
  amount: number;
  status: string;
}

/** کارت کارتابل نصاب — بیلد 016 */
export interface InstallerAwaitingOrderData extends OrderCardData {
  myProposal: MyProposalData | null;
  pendingProposalCount: number;
  isFromMyShop: boolean;
  hasPhotos: boolean;
}

/** جزئیات سفارش نصاب + زمینه پیشنهاد/شیفت */
export interface InstallerOrderDetailData extends OrderDetailData {
  canPropose: boolean;
  myProposal: {
    id: string;
    amount: number;
    estimatedDurationMinutes: number | null;
    slotId: string | null;
    introMessage: string | null;
    status: string;
    expiresAt: string;
  } | null;
  pendingProposalCount: number;
  proposalMaxActivePerOrder: number;
  proposalEnabled: boolean;
  freeSlots: AvailabilitySlotData[];
  referredShopName: string | null;

  /* ── بیلد 017 — وضعیت عملیاتی نصاب ── */
  canStartWork: boolean;
  canFinishWork: boolean;
  startBlockReason: string | null;
  photoRequirements: { beforeMin: number; afterMin: number };
  supplementaryInvoices: SupplementaryInvoiceData[];
  escrowHold: EscrowHoldData | null;
  walletLockedNotice: string | null;
}

/** پیشنهاد از دید مشتری — با شاخص‌های اعتبار نصاب (بدون داده تماسی) */
export interface CustomerProposalData {
  id: string;
  orderId: string;
  installerId: string;
  installerName: string | null;
  installerProfileId: string | null;
  rating: number | null;
  ratingCount: number | null;
  membershipDays: number | null;
  affiliatedShopName: string | null;
  completedJobs: number | null;
  punctualityScore: number | null;
  satisfactionScore: number | null;
  qualityScore: number | null;
  amount: number;
  estimatedDurationMinutes: number | null;
  slotLabel: string | null;
  slotId: string | null;
  introMessage: string | null;
  status: string;
  expiresAt: string | null;
  createdAt: string;
}

/** سفارش مشتری + شمار پیشنهادهای فعال (Badge 📬) */
export interface CustomerOrderCardData extends OrderCardData {
  pendingProposalCount: number;
}

/** جزئیات کامل سفارش از دید مشتری — بیلد 017: با رسیدها/فاکتورهای متمم/اعتراض‌ها/امانی */
export interface CustomerOrderDetailData extends OrderDetailData {
  proposals: CustomerProposalData[];
  proposalsActiveCount: number;
  payments: PaymentRowData[];
  supplementaryInvoices: SupplementaryInvoiceData[];
  objections: ObjectionData[];
  escrowHold: EscrowHoldData | null;
}
