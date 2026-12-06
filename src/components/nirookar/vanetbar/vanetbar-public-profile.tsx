"use client";

/**
 * پروفایل عمومی وانت بار — بیلد 027 (S10 سند مادر).
 * شبیه پروفایل نصاب: نام، نوع خودرو، ظرفیت، محدودهٔ، میانگین امتیاز، تعداد
 * سفر، بج تأیید + دکمهٔ «درخواست حمل» که مستقیماً فرم سفارش حمل را باز می‌کند.
 * شماره تماس و نشانی تا قبل از escrow مخفی است — هیچ داده تماسی اینجا نیست.
 */

import { BadgeCheck, Loader2, MapPin, Star, Truck } from "lucide-react";
import { useEffect, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";

/** اعلان محلی پروفایل عمومی — همان سبک */
function Notice({ message, tone }: { message: string; tone?: "info" | "warning" | "error" }) {
  const toneClass =
    tone === "error"
      ? "border-rose-200 bg-rose-50 text-rose-700"
      : tone === "warning"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-slate-200 bg-slate-50 text-slate-600";
  return <div className={cn("rounded-2xl border p-3.5 text-[12.5px] font-bold leading-6", toneClass)}>{message}</div>;
}
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { SubPageHeader } from "@/components/nirookar/sub-page-header";
import { navigateToView } from "@/lib/navigation";
import { cn } from "@/lib/utils";

interface PublicVanetbar {
  id: string;
  fullName: string;
  vehicleType: string | null;
  loadCapacityKg: number | null;
  vehicleDimensions: string | null;
  helperCount: number;
  serviceAreas: string[];
  verified: boolean;
  ratingAverage: number | null;
  ratingCount: number;
  completedTrips: number;
  city: string | null;
}

interface PublicVanetbarRatings {
  ratings: { overallScore: number; comment: string | null; isAnonymous: boolean; createdAt: string }[];
}

export function VanetbarPublicProfileView() {
  const [vanetbar, setVanetbar] = useState<(PublicVanetbar & PublicVanetbarRatings) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const match = window.location.hash.match(/#\/vanetbar\/profile\/([^/?#]+)/);
    const id = match?.[1] ?? "";
    let cancelled = false;
    fetch(`/api/vanetbars/${id}`, { credentials: "same-origin" })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.ok) setVanetbar({ ...data.vanetbar, ratings: data.ratings ?? [] });
        else setError(data?.error ?? "وانت بار یافت نشد.");
      })
      .catch(() => {
        if (!cancelled) setError("خطای ارتباط با سرور.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="mx-auto flex w-full max-w-2xl justify-center py-10 text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }
  if (error || !vanetbar) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4">
        <SubPageHeader title="پروفایل وانت بار" />
        <Notice message={error ?? "پروفایل در دسترس نیست."} tone="error" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <SubPageHeader title="پروفایل وانت بار" />

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-amber-100">
              <Truck className="size-6 text-amber-600" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-[15px] font-extrabold text-slate-800">{vanetbar.fullName}</h1>
              <p className="text-[12px] text-slate-500">{vanetbar.vehicleType ?? "وانت"} {vanetbar.city ? `· ${vanetbar.city}` : ""}</p>
            </div>
          </div>
          {vanetbar.verified ? (
            <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">
              <BadgeCheck className="size-3.5" aria-hidden="true" />
              تأییدشده
            </span>
          ) : null}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 text-[12.5px]">
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-slate-500">ظرفیت بار</p>
            <p className="mt-1 font-extrabold text-slate-700">{vanetbar.loadCapacityKg ? `${toPersianDigits(vanetbar.loadCapacityKg)} کیلوگرم` : "—"}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-slate-500">سفرهای انجام‌شده</p>
            <p className="mt-1 font-extrabold text-slate-700">{toPersianDigits(vanetbar.completedTrips)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="flex items-center gap-1 text-slate-500">
              <Star className="size-3.5 text-amber-500" aria-hidden="true" />
              میانگین امتیاز
            </p>
            <p className="mt-1 font-extrabold text-slate-700">
              {vanetbar.ratingAverage ? vanetbar.ratingAverage.toFixed(1).replace(".", "٫") : "امتیاز کافی ثبت نشده"}
              {vanetbar.ratingCount > 0 ? ` (${toPersianDigits(vanetbar.ratingCount)} نظر)` : ""}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3">
            <p className="text-slate-500">کمک‌کار</p>
            <p className="mt-1 font-extrabold text-slate-700">{vanetbar.helperCount > 0 ? `${toPersianDigits(vanetbar.helperCount)} نفر` : "ندارد"}</p>
          </div>
        </div>

        <div className="mt-4">
          <p className="flex items-center gap-1 text-[12px] font-bold text-slate-600">
            <MapPin className="size-3.5 text-amber-500" aria-hidden="true" />
            محدودهٔ کاری
          </p>
          <p className="mt-1 text-[12.5px] text-slate-600">{vanetbar.serviceAreas.join("، ") || "—"}</p>
        </div>

        <PrimaryButton type="button" onClick={() => navigateToView("vanetbar-order")} className="mt-4 w-full">
          درخواست حمل با این وانت بار
        </PrimaryButton>
        <p className="mt-2 text-[11.5px] text-slate-400">🔒 شماره تماس و نشانی دقیق فقط پس از پرداخت امانی باز می‌شود.</p>
      </section>

      {vanetbar.ratings.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-[14px] font-extrabold text-slate-700">آخرین امتیازهای حمل</h2>
          <div className="mt-3 space-y-3">
            {vanetbar.ratings.map((rating, index) => (
              <div key={index} className="rounded-xl bg-slate-50 p-3 text-[12.5px]">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-amber-600">{rating.overallScore.toFixed(1).replace(".", "٫")} از ۵</span>
                  <span className="text-slate-400">{rating.isAnonymous ? "نظر ناشناس" : "مشتری نیروکار"}</span>
                </div>
                {rating.comment ? <p className="mt-1 text-slate-600">{rating.comment}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
