"use client";

import { useCallback, useEffect, useState } from "react";
import { EyeOff, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { toast } from "sonner";

import { RATING_CRITERIA_REGISTRY } from "@shared/rating";
import { toPersianDigits } from "@shared/installer-catalog";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LiveBadge } from "@/components/admin/parts";
import { adminModerateRating, adminRecomputeRatings, fetchAdminRatings, type AdminRatingRow } from "@/services/ratings-api";
import { cn } from "@/lib/utils";

/**
 * مدیریت امتیازها — بیلد 025 («کاربران → امتیازها»).
 * فهرست با فیلتر وضعیت/نوع هدف؛ مخفی‌سازی با دلیل الزامی و بازگردانی؛
 * بازمحاسبه تجمیعی همه اهداف (پس از تغییر وزن معیارها). حذف واقعی ممنوع —
 * فقط مخفی‌سازی با Audit (RATING_HIDDEN / RATING_RESTORED / RATINGS_RECOMPUTED).
 */

const STATUS_FILTERS = [
  { value: "", label: "همه" },
  { value: "ACTIVE", label: "فعال" },
  { value: "HIDDEN_BY_ADMIN", label: "مخفی‌شده" },
] as const;

export function AdminRatingsSection() {
  const [rows, setRows] = useState<AdminRatingRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [page, setPage] = useState(1);
  const [hideTarget, setHideTarget] = useState<AdminRatingRow | null>(null);
  const [hideReason, setHideReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [recomputing, setRecomputing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchAdminRatings({ status: statusFilter || undefined, page });
      setRows(result.ratings);
      setTotal(result.total);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در دریافت امتیازها");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleHide() {
    if (!hideTarget) return;
    if (hideReason.trim().length < 3) {
      toast.error("دلیل مخفی‌سازی الزامی است.");
      return;
    }
    setBusy(true);
    try {
      await adminModerateRating(hideTarget.id, "HIDE", hideReason.trim());
      toast.success("امتیاز مخفی شد — تجمیع هدف بازمحاسبه شد");
      setHideTarget(null);
      setHideReason("");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در مخفی‌سازی");
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(ratingId: string) {
    setBusy(true);
    try {
      await adminModerateRating(ratingId, "RESTORE", "");
      toast.success("امتیاز بازگردانی شد");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در بازگردانی");
    } finally {
      setBusy(false);
    }
  }

  async function handleRecompute() {
    setRecomputing(true);
    try {
      const result = await adminRecomputeRatings();
      toast.success(`بازمحاسبه انجام شد — ${result.recomputedCount.toLocaleString("fa-IR")} هدف به‌روزرسانی شد`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در بازمحاسبه");
    } finally {
      setRecomputing(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-black text-brand-navy">امتیازها</h2>
          <LiveBadge />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}
            aria-label="فیلتر وضعیت امتیاز"
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-brand-teal"
          >
            {STATUS_FILTERS.map((filter) => (
              <option key={filter.value} value={filter.value}>
                {filter.label}
              </option>
            ))}
          </select>
          <Button variant="outline" size="sm" disabled={recomputing} onClick={() => void handleRecompute()}>
            {recomputing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-3.5" aria-hidden="true" />}
            بازمحاسبه تجمیعی
          </Button>
        </div>
      </div>

      {loading ? (
        <div aria-busy="true" className="flex h-32 items-center justify-center rounded-2xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-slate-200/80 bg-white p-6 text-center text-xs text-slate-500">
          امتیازی با این فیلتر یافت نشد.
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.id} className={cn("rounded-2xl border p-4", row.status === "HIDDEN_BY_ADMIN" ? "border-slate-200 bg-slate-50" : "border-slate-200/80 bg-white")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-0.5" aria-label={`امتیاز ${row.overallScore.toLocaleString("fa-IR")} از ۵`}>
                    {Array.from({ length: Math.round(row.overallScore) }).map((_, index) => (
                      <span key={index} className="text-amber-400">★</span>
                    ))}
                  </span>
                  <span className="text-xs font-black text-brand-navy">{row.overallScore.toLocaleString("fa-IR")}</span>
                  <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", row.status === "ACTIVE" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-100 text-slate-500")}>
                    {row.status === "ACTIVE" ? "فعال" : "مخفی‌شده"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {row.status === "ACTIVE" ? (
                    <Button variant="outline" size="sm" onClick={() => setHideTarget(row)}>
                      <EyeOff className="size-3.5" aria-hidden="true" />
                      مخفی‌سازی
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => void handleRestore(row.id)}>
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      بازگردانی
                    </Button>
                  )}
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                سفارش {row.orderNumber} — ثبت‌کننده: {row.adminRaterDisplayName ?? "—"}
                {row.isAnonymous ? " (ناشناس در خروجی عمومی)" : ""} — {new Date(row.createdAt).toLocaleString("fa-IR")}
              </p>
              {row.comment ? <p className="mt-1.5 rounded-xl bg-slate-50 p-2.5 text-[11px] leading-5 text-slate-600">{row.comment}</p> : null}
              {row.replyBody ? (
                <p className="mt-1.5 rounded-xl bg-emerald-50 p-2.5 text-[11px] leading-5 text-emerald-800">
                  پاسخ هدف: {row.replyBody}
                </p>
              ) : null}
              {row.hiddenReason ? <p className="mt-1.5 text-[10px] text-rose-600">دلیل مخفی‌سازی: {row.hiddenReason}</p> : null}
            </li>
          ))}
        </ul>
      )}

      {total > rows.length ? (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            قبلی
          </Button>
          <span className="text-xs text-slate-500">صفحه {toPersianDigits(page)}</span>
          <Button variant="outline" size="sm" onClick={() => setPage((p) => p + 1)}>
            بعدی
          </Button>
        </div>
      ) : null}

      {/* دیالوگ مخفی‌سازی با دلیل */}
      <Dialog open={hideTarget !== null} onOpenChange={(open) => (!open ? setHideTarget(null) : undefined)}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-right text-[14.5px] font-black text-brand-navy">مخفی‌سازی امتیاز</DialogTitle>
            <DialogDescription className="text-right text-[11.5px] leading-5">
              امتیاز حذف نمی‌شود؛ فقط با ثبت دلیل مخفی می‌شود (Audit کامل) و تجمیع هدف بازمحاسبه می‌گردد.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="hide-reason" className="text-xs text-slate-500">
              دلیل مخفی‌سازی (الزامی)
            </Label>
            <Textarea
              id="hide-reason"
              value={hideReason}
              onChange={(event) => setHideReason(event.target.value.slice(0, 300))}
              rows={3}
              placeholder="مثلاً: محتوای توهین‌آمیز / ادعای نادرست"
              className="resize-none text-xs"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setHideTarget(null)}>
              انصراف
            </Button>
            <Button disabled={busy} onClick={() => void handleHide()} className="bg-rose-600 text-white hover:bg-rose-700">
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              مخفی‌سازی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <p className="rounded-xl bg-slate-50 p-3 text-[10.5px] leading-5 text-slate-400">
        معیارهای رجیستری: {RATING_CRITERIA_REGISTRY.filter((c) => c.isActive).map((c) => c.labelFa).join(" ، ")} — معیارها و وزن‌ها از «تنظیمات → امتیازدهی» تغییر می‌کنند.
      </p>
    </div>
  );
}
