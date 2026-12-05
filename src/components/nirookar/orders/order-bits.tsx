"use client";

import { Camera, CreditCard, Lock } from "lucide-react";

import {
  CALCULATOR_UNIT_FA,
  ESCROW_PAY_PROMPT_FA,
  ORDER_ESCROW_STATUS_BADGE_CLASS,
  ORDER_ESCROW_STATUS_FA,
  ORDER_PRICING_METHOD_SHORT_FA,
  ORDER_STATUS_BADGE_CLASS,
  ORDER_STATUS_FA,
  ORDER_STATUS_TIMELINE_EMOJI,
  PAYMENT_STATUS_BADGE_CLASS,
  PAYMENT_STATUS_FA,
  type OrderEscrowStatus,
  type OrderPricingPayload,
  type OrderStatus,
  type OrderTimelineEvent,
} from "@shared/order-core";
import { toPersianDigits } from "@shared/installer-catalog";

import { cn } from "@/lib/utils";

/**
 * بلوک‌های نمایشی مشترک سفارش — بیلد 015.
 * Badge وضعیت، Badge روش، چیپ اقساط، تایم‌لاین و جزئیات payload سه روش.
 * همه UIهای وب (مشتری/نصاب/ادمین) از همین‌ها می‌خوانند تا نمایش یکنواخت بماند.
 */

/** مبلغ به تومان با ارقام فارسی */
export function formatToman(amount: number | null | undefined): string {
  if (amount == null) return "—";
  return `${amount.toLocaleString("fa-IR")} تومان`;
}

/** تاریخ و ساعت شمسی (Intl با تقویم fa-IR) */
export function formatJalaliDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return `${date.toLocaleDateString("fa-IR")} — ${date.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Badge رنگی وضعیت سفارش */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold", ORDER_STATUS_BADGE_CLASS[status])}>
      {ORDER_STATUS_FA[status]}
    </span>
  );
}

/** Badge روش قیمت‌گذاری */
export function OrderMethodBadge({ method }: { method: OrderPricingPayload["method"] }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-brand-slate-light/60 px-2.5 py-1 text-[11px] font-bold text-slate-600">
      {ORDER_PRICING_METHOD_SHORT_FA[method]}
    </span>
  );
}

/** Badge وضعیت امانی سفارش — بیلد 017 (مشترک مشتری/نصاب/ادمین) */
export function OrderEscrowBadge({ status }: { status: OrderEscrowStatus | string }) {
  const key = (status ?? "NONE") as OrderEscrowStatus;
  const label = ORDER_ESCROW_STATUS_FA[key] ?? "بدون پرداخت امانی";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold",
        ORDER_ESCROW_STATUS_BADGE_CLASS[key] ?? ORDER_ESCROW_STATUS_BADGE_CLASS.NONE,
      )}
    >
      {key === "HELD" ? "🔒" : key === "RELEASED" ? "💰" : key === "REFUNDED" ? "↩️" : "·"} {label}
    </span>
  );
}

/** Badge وضعیت رسید پرداخت سندباکس — با fallback صادقانه برای وضعیت ناشناخته */
export function PaymentStatusBadge({ status, badgeClass }: { status: string; badgeClass?: string | null }) {
  const key = status as keyof typeof PAYMENT_STATUS_FA;
  const label = PAYMENT_STATUS_FA[key] ?? status;
  const classes =
    badgeClass ??
    PAYMENT_STATUS_BADGE_CLASS[key] ??
    "border-slate-200 bg-slate-50 text-slate-600";
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-extrabold", classes)}>
      {label}
    </span>
  );
}

/** برچسب «💳 اقساطی» — روی کارت سفارش مشتری و نصاب */
export function OrderBnplChip() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700">
      <CreditCard className="size-3.5" aria-hidden="true" />
      💳 اقساطی
    </span>
  );
}

/** تایم‌لاین وضعیت — از جدول Append-Only OrderEvent */
export function OrderTimeline({ events }: { events: OrderTimelineEvent[] }) {
  if (events.length === 0) {
    return <p className="text-[12px] text-slate-500">هنوز رویدادی ثبت نشده است.</p>;
  }
  return (
    <ol className="space-y-4 border-r-2 border-slate-100 pr-5">
      {events.map((event) => (
        <li key={event.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute -right-[27px] top-1 size-3.5 rounded-full border-2 border-white bg-brand-teal shadow"
          />
          <p className="flex flex-wrap items-center gap-2 text-[12.5px] font-extrabold text-brand-navy">
            <span aria-hidden="true">{ORDER_STATUS_TIMELINE_EMOJI[event.toStatus]}</span>
            {ORDER_STATUS_FA[event.toStatus]}
          </p>
          {event.fromStatus ? (
            <p className="mt-0.5 text-[11px] text-slate-400">
              از وضعیت «{ORDER_STATUS_FA[event.fromStatus]}»
            </p>
          ) : null}
          <p className="mt-0.5 text-[11px] text-slate-500">{formatJalaliDateTime(event.createdAt)}</p>
          {event.note ? <p className="mt-1 text-[11.5px] leading-6 text-slate-500">{event.note}</p> : null}
        </li>
      ))}
    </ol>
  );
}

/**
 * جزئیات payload به‌ازای هر روش قیمت‌گذاری — در مشتری/نصاب/ادمین یکسان رندر می‌شود.
 * در نمای نصاب، آدرس قبلاً روی سرور با رشته قفل جایگزین شده است.
 * بیلد 017 — prop اختیاری escrowUnlocked برای پیام پرداخت امانی به‌روز:
 *   تا قبل از پرداخت، یادآوری پرداخت امانی؛ پس از آن قفل برداشته می‌شود.
 */
export function OrderPayloadDetails({
  payload,
  escrowUnlocked,
}: {
  payload: OrderPricingPayload;
  /** بیلد 017 — وضعیت امانی؛ undefined یعنی نمای ادمین (همیشه باز) */
  escrowUnlocked?: boolean;
}) {
  if (payload.method === "CALCULATOR") {
    const unitPrice = payload.basePrice + payload.extras.reduce((sum, extra) => sum + extra.priceDelta, 0);
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-brand-slate-light/40 p-3.5 text-[12.5px]">
          <span className="font-bold text-slate-600">مقدار</span>
          <span className="text-left font-extrabold text-brand-navy">
            {toPersianDigits(payload.quantity)} {CALCULATOR_UNIT_FA[payload.unitType]}
          </span>
          <span className="font-bold text-slate-600">قیمت پایه هر واحد</span>
          <span className="text-left font-extrabold text-brand-navy">{formatToman(payload.basePrice)}</span>
          <span className="font-bold text-slate-600">قیمت هر واحد با extras</span>
          <span className="text-left font-extrabold text-brand-navy">{formatToman(unitPrice)}</span>
        </div>
        {payload.extras.length > 0 ? (
          <ul className="space-y-1.5 rounded-2xl border border-slate-200 p-3.5">
            {payload.extras.map((extra) => (
              <li key={extra.label} className="flex items-center justify-between gap-2 text-[12.5px]">
                <span className="font-bold text-slate-600">{extra.label}</span>
                <span className="font-extrabold text-brand-teal-dark" dir="auto">
                  +{formatToman(extra.priceDelta)} <span className="text-[10px] font-normal text-slate-400">/هر واحد</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-brand-teal-light/60 px-4 py-3 text-[13.5px]">
          <span className="font-black text-brand-navy">مبلغ تخمینی سفارش</span>
          <span className="font-black text-brand-teal-dark">{formatToman(payload.total)}</span>
        </div>
      </div>
    );
  }

  if (payload.method === "PHOTO_VISIT") {
    return (
      <div className="space-y-3">
        <p className="text-[12.5px] leading-6 text-slate-600">{payload.description}</p>
        {payload.photos.length > 0 ? (
          <div className="grid grid-cols-3 gap-2">
            {payload.photos.map((photo, index) => (
              <img
                key={index}
                src={photo}
                alt={`عکس بازدید تصویری ${toPersianDigits(index + 1)}`}
                className="h-24 w-full rounded-xl border border-slate-200 object-cover"
                loading="lazy"
              />
            ))}
          </div>
        ) : null}
        {payload.videoUrl ? (
          <video controls src={payload.videoUrl} className="w-full rounded-xl border border-slate-200" aria-label="ویدئوی بازدید تصویری" />
        ) : (
          <p className="flex items-center gap-1.5 text-[11.5px] text-slate-400">
            <Camera className="size-3.5" aria-hidden="true" />
            ویدئویی ارسال نشده است.
          </p>
        )}
        <p className="rounded-xl bg-slate-50 p-3 text-[11.5px] leading-6 text-slate-500">
          مبلغ پس از انتخاب مشتری از میان پیشنهادهای دریافتی مشخص می‌شود (موتور پیشنهاد — فعال).
        </p>
      </div>
    );
  }

  // IN_PERSON_VISIT
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 bg-brand-slate-light/40 p-3.5 text-[12.5px]">
        <span className="font-bold text-slate-600">آدرس محل کار</span>
        <span className="text-left font-extrabold text-brand-navy" dir="auto">
          {payload.address}
        </span>
        <span className="font-bold text-slate-600">بازه زمانی پیشنهادی</span>
        <span className="text-left font-extrabold text-brand-navy">{payload.timeWindow}</span>
        <span className="font-bold text-slate-600">بیعانه بازدید</span>
        <span className="text-left font-extrabold text-brand-teal-dark">{formatToman(payload.depositAmount)}</span>
      </div>
      {payload.description ? (
        <p className="text-[12.5px] leading-6 text-slate-600">{payload.description}</p>
      ) : null}
      {escrowUnlocked === false ? (
        <p className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11.5px] leading-6 text-amber-800">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {ESCROW_PAY_PROMPT_FA}
        </p>
      ) : null}
    </div>
  );
}
