"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { fetchMyPendingRatings, type PendingRatingOrder } from "@/services/ratings-api";
import { OrderRatingButton } from "@/components/nirookar/ratings/rating-form";
import { ComplaintButton } from "@/components/nirookar/complaints/complaints-ui";

/**
 * اکشن‌های پس از تکمیل سفارش — بیلد 025.
 * «⭐ تجربه‌تان چطور بود؟» + «ثبت شکایت» — وضعیت واقعی از سرور (پنجره،
 * تکراری، غیرفعال)؛ اگر سفارش تکمیل نیست هیچ‌کدام نمایش داده نمی‌شود.
 * در هر دو پلتفرم (وب و موبایل) رفتار یکسان است.
 */
export function PostCompletionActions({
  orderId,
  orderNumber,
  orderType,
  onChanged,
  className,
}: {
  orderId: string;
  orderNumber: string;
  orderType: "SERVICE" | "PRODUCT";
  onChanged?: () => void;
  className?: string;
}) {
  const [pending, setPending] = useState<PendingRatingOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [isCompleted, setIsCompleted] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchMyPendingRatings();
      const match = result.pending.find((item) => item.orderId === orderId) ?? null;
      setPending(match);
      /* سفارش تکمیل‌شده ولی امتیاز داده‌شده در لیست نیست — دکمه ویرایش نشان می‌دهیم فقط اگر می‌دانیم */
      setIsCompleted(result.pending.some((p) => p.orderId === orderId) || match !== null);
    } catch {
      setPending(null);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className={cn("flex h-10 items-center justify-center rounded-xl border border-slate-100 bg-white", className)} aria-busy="true">
        <Loader2 className="size-4 animate-spin text-slate-300" aria-hidden="true" />
      </div>
    );
  }

  /* سفارش تکمیل و تسویه‌شده نیست — بخش امتیاز/شکایت نمایش داده نمی‌شود */
  if (!pending) return null;

  return (
    <div className={cn("grid gap-2 sm:grid-cols-2", className)}>
      <OrderRatingButton
        order={{
          orderId: pending.orderId,
          orderNumber: pending.orderNumber,
          counterpartyFa: pending.counterpartyFa,
          canRate: pending.canRate,
          disabledReasonFa: pending.disabledReasonFa,
        }}
        onDone={() => void load()}
      />
      <ComplaintButton
        orderId={orderId}
        orderNumber={orderNumber}
        orderType={orderType}
        onDone={onChanged}
      />
    </div>
  );
}
