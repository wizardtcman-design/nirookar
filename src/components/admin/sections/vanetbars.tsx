"use client";

/**
 * بخش «وانت بارها» پنل ادمین — بیلد 027 (S9 سند مادر).
 * فهرست با فیلتر تأیید و شهر، مشاهدهٔ مشخصات نقلیه و مدارک، تأیید یا رد با
 * دلیل اجباری، تعلیق حساب — همه در AuditLog (VEHICLE_VERIFIED / VEHICLE_REJECTED).
 */

import { BadgeCheck, Ban, Loader2, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionBanner } from "@/components/admin/parts";

interface VanetbarRow {
  id: string;
  fullName: string;
  phone: string;
  city: string | null;
  status: string;
  vehicle: {
    type: string | null;
    plateNumber: string | null;
    loadCapacityKg: number | null;
    dimensions: string | null;
    helperCount: number;
    photoUrl: string | null;
    insuranceExpiryDate: string | null;
    inspectionExpiryDate: string | null;
  };
  serviceAreas: string[];
  verification: {
    verified: boolean;
    verifiedAt: string | null;
    verifiedByName: string | null;
    rejectionReason: string | null;
  };
  ratingAverage: number | null;
  ratingCount: number;
}

export function VanetbarsSection() {
  const [rows, setRows] = useState<VanetbarRow[] | null>(null);
  const [verification, setVerification] = useState("all");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setRows(null);
    const params = new URLSearchParams({ verification });
    if (city) params.set("city", city);
    const response = await fetch(`/api/admin/vanetbars?${params.toString()}`, { credentials: "same-origin" });
    const json = await response.json();
    if (json?.ok) setRows(json.vanetbars ?? []);
    else setRows([]);
  }, [verification, city]);

  useEffect(() => {
    void load();
  }, [load]);

  const post = async (url: string, body: Record<string, unknown>, successMessage: string) => {
    setBusy(true);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      const json = await response.json();
      if (json?.ok) {
        toast.success(json.message ?? successMessage);
        await load();
      } else {
        toast.error(json?.error ?? "عملیات ناموفق بود");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionBanner
        live
        extra="مشخصات نقلیه، تأیید/رد مدارک با دلیل اجباری و تعلیق حساب — همه در Audit Log ثبت می‌شود."
      />

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3">
        <Select value={verification} onValueChange={setVerification}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه</SelectItem>
            <SelectItem value="pending">در انتظار تأیید</SelectItem>
            <SelectItem value="verified">تأییدشده</SelectItem>
            <SelectItem value="rejected">ردشده</SelectItem>
          </SelectContent>
        </Select>
        <Input placeholder="شهر" value={city} onChange={(e) => setCity(e.target.value)} className="w-40" />
        <span className="text-[12px] text-slate-400">{rows ? `${toPersianDigits(rows.length)} ردیف` : ""}</span>
      </div>

      {!rows ? (
        <div className="flex justify-center py-10 text-slate-400">
          <Loader2 className="size-6 animate-spin" aria-hidden="true" />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-[13px] text-slate-500">
          وانت باری در این فیلتر نیست.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <article key={row.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[14px] font-extrabold text-brand-navy">
                    {row.fullName}
                    <span className="mr-2 text-[12px] font-bold text-slate-400">{row.phone}</span>
                  </p>
                  <p className="mt-1 text-[12.5px] text-slate-600">
                    {row.vehicle.type ?? "—"} {row.vehicle.plateNumber ? `· پلاک ${row.vehicle.plateNumber}` : ""}
                    {row.vehicle.loadCapacityKg ? ` · ظرفیت ${toPersianDigits(row.vehicle.loadCapacityKg)} کیلوگرم` : ""}
                    {row.vehicle.helperCount > 0 ? ` · ${toPersianDigits(row.vehicle.helperCount)} کمک‌کار` : ""}
                  </p>
                  <p className="mt-1 text-[12px] text-slate-500">
                    شهر: {row.city ?? "—"} · محدوده: {row.serviceAreas.join("، ") || "—"} · وضعیت حساب: {row.status}
                  </p>
                  <p className="mt-1 text-[11.5px] text-slate-400">
                    بیمه تا: {row.vehicle.insuranceExpiryDate ? new Intl.DateTimeFormat("fa-IR").format(new Date(row.vehicle.insuranceExpiryDate)) : "—"}
                    {" · "}
                    معاینه تا: {row.vehicle.inspectionExpiryDate ? new Intl.DateTimeFormat("fa-IR").format(new Date(row.vehicle.inspectionExpiryDate)) : "—"}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  {row.verification.verified ? (
                    <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11.5px] font-bold text-emerald-700">
                      <BadgeCheck className="size-3.5" aria-hidden="true" />
                      نقلیه تأییدشده
                    </span>
                  ) : row.verification.rejectionReason ? (
                    <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[11.5px] font-bold text-rose-600">ردشده</span>
                  ) : (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11.5px] font-bold text-amber-700">در انتظار تأیید</span>
                  )}
                </div>
              </div>

              {row.verification.rejectionReason ? (
                <p className="mt-2 rounded-xl bg-rose-50 p-2.5 text-[12px] text-rose-700">دلیل رد قبلی: {row.verification.rejectionReason}</p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                {!row.verification.verified ? (
                  <>
                    <Button type="button" size="sm" disabled={busy} onClick={() => void post(`/api/admin/vanetbars/${row.id}/verify`, {}, "تأیید شد")}>
                      <ShieldCheck className="ml-1 size-4" aria-hidden="true" />
                      تأیید مدارک نقلیه
                    </Button>
                    <Input
                      placeholder="دلیل رد (اجباری)"
                      value={rejectReason[row.id] ?? ""}
                      onChange={(e) => setRejectReason((prev) => ({ ...prev, [row.id]: e.target.value }))}
                      className="h-9 w-44"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || !(rejectReason[row.id] ?? "").trim()}
                      onClick={() => void post(`/api/admin/vanetbars/${row.id}/reject`, { reason: rejectReason[row.id] }, "با ثبت دلیل رد شد")}
                    >
                      رد مدارک
                    </Button>
                  </>
                ) : null}
                {row.status === "ACTIVE" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void post(`/api/admin/vanetbars/${row.id}/suspend`, { suspend: true, reason: "تعلیق از پنل ادمین" }, "حساب تعلیق شد")}
                  >
                    <Ban className="ml-1 size-4" aria-hidden="true" />
                    تعلیق حساب
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void post(`/api/admin/vanetbars/${row.id}/suspend`, { suspend: false }, "حساب فعال شد")}
                  >
                    فعال‌سازی حساب
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
