import type { OrderPricingMethod, OrderPricingPayload, OrderStatus, OrderTimelineEvent } from "@shared/order-core";

/**
 * مدل‌های سفارش سمت کلاینت وب — بیلد 015 (گام ۵).
 * قراردادهای API واقعی: /api/orders، /api/customer/orders*، /api/installer/orders*، /api/admin/orders*.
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
}

/** جزئیات کامل سفارش — payload + تایم‌لاین */
export interface OrderDetailData extends OrderCardData {
  payload: OrderPricingPayload | null;
  customerAddress: string | null;
  customerPhone: string | null;
  timeline: OrderTimelineEvent[];
}

/** پیکربندی عمومی موتور سفارش از /api/platform/config */
export interface OrdersPublicConfig {
  /** روشن/خاموش سه روش قیمت‌گذاری — پویا از تنظیمات ادمین */
  pricingMethodsEnabled: Record<"SMART_CALCULATOR" | "PHOTO_VIDEO_VISIT" | "ON_SITE_DEPOSIT", boolean>;
  pricing: {
    calculator: Record<string, { unitType: "m2" | "meter" | "count"; basePrice: number; extras: { label: string; priceDelta: number }[] }>;
    photoVisit: { enabled: boolean; maxPhotos: number; maxVideoSeconds: number };
    inPersonVisit: { enabled: boolean; depositMin: number; depositMax: number; depositDefault: number; depositSplitOnForfeit: { platform: number; installer: number } };
  };
  bnpl: { enabled: boolean; installmentsCount: number; minAmount: number; maxAmount: number; label: string };
}
