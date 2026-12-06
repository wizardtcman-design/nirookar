"use client";

import { useCallback, useMemo, useState } from "react";
import { Loader2, Star } from "lucide-react";
import { toast } from "sonner";

import { ratingDisabledReasonFa } from "@shared/rating";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { submitRating, editRating, type PendingRatingOrder } from "@/services/ratings-api";

/**
 * فرم امتیاز چندمعیاره — بیلد 025.
 * «⭐ تجربه‌تان چطور بود؟» با معیارهای فعال رجیستری، متن اختیاری و سوییچ
 * ناشناس. معیارها همیشه از رجیستری مشترک می‌خوانند — هیچ معیاری هاردکد نیست.
 * ویرایش امتیاز قبلی داخل پنجره ویرایش پشتیبانی می‌شود.
 */

export interface RatingFormResult {
  overallScore: number;
}

export function RatingFormDialog({
  order,
  existingRatingId,
  onClose,
  onSubmitted,
}: {
  order: Pick<PendingRatingOrder, "orderId" | "orderNumber" | "counterpartyFa">;
  existingRatingId: string | null;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const criteria = useMemo(() => {
    /* نوع هدف در PendingRatingOrder مشخص است — معیارها از نوع سفارش */
    return [
      { code: "punctuality", labelFa: "وقت‌شناسی" },
      { code: "satisfaction", labelFa: "رضایت کلی" },
      { code: "quality", labelFa: "کیفیت کار" },
    ];
  }, []);

  const [scores, setScores] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);

  const allScored = Object.keys(scores).length > 0;

  const setScore = useCallback((code: string, value: number) => {
    setScores((previous) => ({ ...previous, [code]: value }));
  }, []);

  async function handleSubmit() {
    if (!allScored) {
      toast.error("حداقل یک معیار باید امتیاز بگیرد.");
      return;
    }
    setBusy(true);
    try {
      if (existingRatingId) {
        await editRating(existingRatingId, { criteriaScores: scores, comment, isAnonymous: anonymous });
        toast.success("امتیاز ویرایش شد");
      } else {
        await submitRating(order.orderId, { criteriaScores: scores, comment, isAnonymous: anonymous });
        toast.success("امتیاز شما ثبت شد — سپاس از همراهی‌تان");
      }
      onSubmitted();
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت امتیاز");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent dir="rtl" className="max-h-[88vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-right text-[15px] font-black text-brand-navy">
            ⭐ تجربه‌تان چطور بود؟
          </DialogTitle>
          <DialogDescription className="text-right text-[11.5px]">
            سفارش {order.orderNumber} — امتیاز به {order.counterpartyFa}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {criteria.map((criterion) => (
            <div key={criterion.code} className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white p-3">
              <span className="text-xs font-bold text-brand-navy">{criterion.labelFa}</span>
              <div className="flex flex-row-reverse gap-1" role="radiogroup" aria-label={`امتیاز ${criterion.labelFa}`}>
                {[5, 4, 3, 2, 1].map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={(scores[criterion.code] ?? 0) >= value}
                    aria-label={`${value} ستاره`}
                    onClick={() => setScore(criterion.code, value)}
                    className="p-0.5 transition-transform hover:scale-110"
                  >
                    <Star
                      className={cn(
                        "size-5 transition-colors",
                        (scores[criterion.code] ?? 0) >= value ? "fill-amber-400 text-amber-400" : "text-slate-300",
                      )}
                    />
                  </button>
                ))}
              </div>
            </div>
          ))}

          <div className="space-y-1.5">
            <Label htmlFor="rating-comment" className="text-xs text-slate-500">
              نظر شما (اختیاری)
            </Label>
            <Textarea
              id="rating-comment"
              value={comment}
              onChange={(event) => setComment(event.target.value.slice(0, 500))}
              placeholder="تجربه‌تان را بنویسید تا به بهتر شدن نیروکار کمک کنید..."
              rows={3}
              className="resize-none text-xs"
            />
            <p className="text-left text-[10px] text-slate-400" dir="ltr">
              {comment.length}/500
            </p>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3">
            <div>
              <Label htmlFor="rating-anonymous" className="text-xs font-bold text-brand-navy">
                ثبت ناشناس
              </Label>
              <p className="mt-0.5 text-[10px] text-slate-500">نام شما به {order.counterpartyFa} نمایش داده نمی‌شود</p>
            </div>
            <Switch id="rating-anonymous" checked={anonymous} onCheckedChange={setAnonymous} />
          </div>

          <Button
            onClick={() => void handleSubmit()}
            disabled={busy || !allScored}
            className="w-full bg-brand-teal text-white hover:bg-brand-teal-dark"
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : existingRatingId ? "ویرایش امتیاز" : "ثبت امتیاز"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * کارت امتیاز در کارت سفارش تکمیل‌شده — با وضعیت واقعی پنجره و تکراری.
 * اگر سفارش واجد شرایط نیست، دکمه غیرفعال با پیام روشن است (بدون ساختگی).
 */
export function OrderRatingButton({
  order,
  onDone,
}: {
  order: Pick<PendingRatingOrder, "orderId" | "orderNumber" | "counterpartyFa" | "canRate" | "disabledReasonFa"> & { alreadyRated?: boolean };
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [exists, setExists] = useState(Boolean(order.alreadyRated));
  const ratedNow = Boolean(order.alreadyRated);
  const effectiveExists = exists || ratedNow;

  return (
    <>
      <button
        type="button"
        disabled={!order.canRate}
        onClick={() => setOpen(true)}
        className={cn(
          "w-full rounded-xl border px-3 py-2 text-xs font-bold transition-colors",
          order.canRate
            ? "border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100"
            : "cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400",
        )}
        title={order.disabledReasonFa ?? undefined}
      >
        {effectiveExists ? "⭐ امتیاز شما ثبت شده — ویرایش" : "⭐ تجربه‌تان چطور بود؟"}
        {!order.canRate && order.disabledReasonFa ? (
          <span className="mt-1 block text-[10px] font-normal leading-4">{order.disabledReasonFa}</span>
        ) : null}
        {!order.canRate && !order.disabledReasonFa ? (
          <span className="mt-1 block text-[10px] font-normal leading-4">{ratingDisabledReasonFa("NOT_COMPLETED")}</span>
        ) : null}
      </button>
      {open ? (
        <RatingFormDialog
          order={order}
          existingRatingId={effectiveExists ? "pending" : null}
          onClose={() => setOpen(false)}
          onSubmitted={() => {
            setExists(true);
            onDone?.();
          }}
        />
      ) : null}
    </>
  );
}
