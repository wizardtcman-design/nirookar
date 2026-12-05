"use client";

import { BadgeCheck, ImageOff, Store } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { LiveBadge, SectionBanner, StatusChip } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  fetchAdminShopInventory,
  fetchAdminShopInventoryMovements,
  fetchAdminShops,
  reconcileAdminInventory,
  updateAdminShopInventorySettings,
  verifyShop,
  type AdminShopInventoryMovement,
  type AdminShopRow,
} from "@/services/admin-api";
import { cn } from "@/lib/utils";

/** مدیریت فروشگاه‌ها — پرونده واقعی فروشگاه‌ها از دیتابیس + تأیید همکاری */
export function ShopsSection() {
  const [shops, setShops] = useState<AdminShopRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminShopRow | null>(null);
  const [verifying, setVerifying] = useState(false);

  function reload() {
    fetchAdminShops()
      .then((data) => setShops(data.shops))
      .catch((loadError: Error) => setError(loadError.message));
  }

  useEffect(() => {
    reload();
  }, []);

  async function handleVerify() {
    if (!selected) return;
    setVerifying(true);
    try {
      await verifyShop(selected.id);
      toast.success(`فروشگاه «${selected.shopName}» تأیید و فعال شد.`);
      setSelected(null);
      reload();
    } catch (verifyError) {
      toast.error(verifyError instanceof Error ? verifyError.message : "خطای نامشخص");
    } finally {
      setVerifying(false);
    }
  }

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
        {error}
      </div>
    );
  }

  if (!shops) {
    return <div aria-busy="true" aria-label="در حال بارگذاری فروشگاه‌ها" className="h-48 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />;
  }

  return (
    <div className="space-y-5">
      <SectionBanner live extra="تأیید فروشگاه فقط با مجوز «مدیریت فروشگاه‌ها» سمت سرور انجام می‌شود." />

      {shops.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-8 text-center shadow-sm">
          <Store className="mx-auto size-10 text-slate-300" aria-hidden="true" />
          <p className="mt-3 text-sm font-extrabold text-brand-navy">هنوز فروشگاهی ثبت‌نام نکرده است</p>
          <p className="mt-1.5 text-[12px] leading-6 text-slate-500">
            به‌محض ثبت‌نام فروشگاه از صفحه عمومی، پرونده آن بلافاصله در همین بخش ظاهر می‌شود.
          </p>
        </div>
      ) : (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shops.map((shop) => (
            <article key={shop.id} className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {shop.logoUrl ? (
                    <img
                      src={shop.logoUrl}
                      alt={`لوگوی ${shop.shopName}`}
                      className="size-12 shrink-0 rounded-xl border border-slate-100 object-cover"
                    />
                  ) : (
                    <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-slate-100 bg-slate-50 text-slate-300">
                      <ImageOff className="size-5" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-extrabold text-brand-navy">{shop.shopName}</p>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">مالک: {shop.ownerName}</p>
                  </div>
                </div>
                <StatusChip
                  tone={shop.status === "ACTIVE" ? "green" : shop.status === "INCOMPLETE" ? "slate" : "amber"}
                >
                  {shop.status === "ACTIVE" ? "همکار فعال" : shop.status === "INCOMPLETE" ? "ناقص" : "در انتظار تأیید"}
                </StatusChip>
              </div>

              {shop.status === "ACTIVE" ? (
                <p className="mt-3 flex items-center gap-1.5 text-[11px] font-bold text-emerald-600">
                  <BadgeCheck className="size-4" aria-hidden="true" />
                  تأییدشده توسط {shop.verifiedByName ?? "مدیر"}
                </p>
              ) : null}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 w-full"
                onClick={() => setSelected(shop)}
              >
                مشاهده پرونده کامل
              </Button>
            </article>
          ))}
        </section>
      )}

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          {selected ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-right">پرونده فروشگاه: {selected.shopName}</DialogTitle>
                <DialogDescription className="text-right">
                  اطلاعات کامل فروشگاه از دیتابیس واقعی خوانده شده است.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-[13px]">
                <Row label="نام مالک" value={selected.ownerName} />
                <Row label="کد ملی مالک" value={selected.nationalId} />
                <Row label="کد پستی" value={selected.postalCode} ltr />
                <Row label="آدرس فروشگاه" value={selected.address} />
                <Row label="شماره تماس" value={selected.contactPhone} />
                <Row label="شماره شبا" value={selected.sheba} ltr />
                <div className="flex gap-3">
                  {selected.logoUrl ? (
                    <img src={selected.logoUrl} alt={`لوگوی ${selected.shopName}`} className="size-24 rounded-xl border border-slate-100 object-cover" />
                  ) : (
                    <span aria-hidden="true" className="flex size-24 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-400">بدون لوگو</span>
                  )}
                  {selected.nationalCardUrl ? (
                    <img src={selected.nationalCardUrl} alt="کارت ملی مالک" className="size-24 rounded-xl border border-slate-100 object-cover" />
                  ) : (
                    <span aria-hidden="true" className="flex size-24 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-[10px] font-bold text-slate-400">بدون کارت ملی</span>
                  )}
                </div>
              </div>

              {/* ── بیلد 024 — انبار اختیاری فروشگاه از دید ادمین ── */}
              <AdminShopInventoryPanel shopId={selected.userId} shopName={selected.shopName} />

              {selected.status === "ACTIVE" ? (
                <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3.5 text-[12px] font-bold text-emerald-700">
                  <BadgeCheck className="size-4" aria-hidden="true" />
                  این فروشگاه همکار فعال است — تأییدکننده: {selected.verifiedByName ?? "—"}
                </p>
              ) : selected.status === "INCOMPLETE" ? (
                <p className="mt-4 rounded-xl bg-slate-50 p-3.5 text-[12px] font-bold leading-6 text-slate-500">
                  این فروشگاه هنوز مدارکش را از پنل شخصی ارسال نکرده است؛ تأیید حضوری فقط پس از تکمیل مدارک معنا دارد.
                </p>
              ) : (
                <Button type="button" className="mt-4 w-full" onClick={() => void handleVerify()} disabled={verifying}>
                  {verifying ? "در حال ثبت..." : "تأیید فروشگاه و فعال‌سازی غرفه"}
                </Button>
              )}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value, ltr }: { label: string; value: string | null; ltr?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 p-3">
      <span className="shrink-0 text-[11px] font-bold text-slate-500">{label}</span>
      <span dir={ltr ? "ltr" : undefined} className="min-w-0 break-words text-left text-[12px] font-semibold text-slate-800">
        {value ?? "— هنوز ثبت نشده"}
      </span>
    </div>
  );
}

/**
 * بیلد 024 — پنل انبار یک فروشگاه در پرونده ادمین: وضعیت، اقلام، کاردکس،
 * reconcile و روشن/خاموش کردن اجباری انبار (همه در Audit).
 */
function AdminShopInventoryPanel({ shopId, shopName }: { shopId: string; shopName: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchAdminShopInventory>> | null>(null);
  const [movements, setMovements] = useState<AdminShopInventoryMovement[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showKardex, setShowKardex] = useState(false);
  const [open, setOpen] = useState(false);

  function load() {
    setLoading(true);
    fetchAdminShopInventory(shopId)
      .then((result) => setData(result))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (open) load();
  }, [open, shopId]);

  function loadKardex() {
    fetchAdminShopInventoryMovements(shopId, { pageSize: 30 })
      .then((result) => setMovements(result.movements))
      .catch(() => setMovements(null));
  }

  return (
    <div className="mt-4 rounded-2xl border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((previous) => !previous)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 p-3.5 text-right"
      >
        <span className="text-[13px] font-black text-brand-navy">📦 انبار فروشگاه (اختیاری)</span>
        <span className="text-[11px] font-bold text-slate-400">{open ? "بستن" : "باز کردن"}</span>
      </button>
      {open ? (
        loading ? (
          <p className="p-4 text-[12px] text-slate-500">در حال خواندن انبار...</p>
        ) : data ? (
          <div className="space-y-3 border-t border-slate-100 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="font-bold text-slate-600">
                وضعیت: {data.globalEnabled ? (data.shop.inventoryEnabled ? "روشن" : "خاموش (اختیاری)") : "سراسری خاموش"}
              </span>
              <span className="text-slate-500">رزرو فعال: {toPersianDigitsFa(data.activeReservations)}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await updateAdminShopInventorySettings(shopId, !data.shop.inventoryEnabled);
                    toast.success(`انبار «${shopName}» ${!data.shop.inventoryEnabled ? "روشن" : "خاموش"} شد (Audit ثبت شد).`);
                    load();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "خطا در تغییر وضعیت");
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-[38px] rounded-lg border-slate-200 text-[11px]"
              >
                {data.shop.inventoryEnabled ? "خاموش کردن اجباری انبار" : "روشن کردن اجباری انبار"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const result = await reconcileAdminInventory(shopId);
                    toast.success(
                      `Reconcile انجام شد — ${toPersianDigitsFa(result.reconcile.checked)} قلم بررسی، ${toPersianDigitsFa(result.reconcile.corrected)} مغایرت اصلاح شد.`,
                    );
                    load();
                    if (showKardex) loadKardex();
                  } catch (error) {
                    toast.error(error instanceof Error ? error.message : "خطا در reconcile");
                  } finally {
                    setBusy(false);
                  }
                }}
                className="min-h-[38px] rounded-lg border-teal-200 text-[11px] text-teal-700"
              >
                بازسازی از کاردکس (Reconcile)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setShowKardex((previous) => !previous);
                  if (!showKardex) loadKardex();
                }}
                className="min-h-[38px] rounded-lg border-slate-200 text-[11px]"
              >
                {showKardex ? "پنهان کردن کاردکس" : "نمایش کاردکس"}
              </Button>
            </div>
            <ul className="space-y-1.5" aria-label="اقلام انبار فروشگاه">
              {data.items.slice(0, 12).map((item) => (
                <li key={item.productId} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-slate-50 px-3 py-2 text-[11.5px]">
                  <span className="min-w-0 flex-1 truncate font-bold text-slate-700">{item.title}</span>
                  <span className="text-slate-500">
                    {item.status === "UNLIMITED"
                      ? "نامحدود"
                      : `موجودی ${toPersianDigitsFa(item.onHand ?? 0)} / قابل فروش ${toPersianDigitsFa(item.available ?? 0)}`}
                  </span>
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-black",
                      item.status === "OUT_OF_STOCK"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : item.status === "LOW_STOCK"
                          ? "border-amber-200 bg-amber-50 text-amber-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700",
                    )}
                  >
                    {item.label}
                  </span>
                </li>
              ))}
              {data.items.length === 0 ? (
                <li className="rounded-xl bg-slate-50 p-3 text-[11.5px] text-slate-500">قلم انبارداری ثبت نشده است.</li>
              ) : null}
            </ul>
            {showKardex ? (
              <ul className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/60 p-2 scrollbar-thin" aria-label="کاردکس فروشگاه">
                {(movements ?? []).map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="min-w-0 flex-1 truncate text-slate-600">{row.productTitle}</span>
                    <span className={cn("font-black", row.quantity > 0 ? "text-emerald-700" : "text-rose-700")} dir="ltr">
                      {row.quantity > 0 ? "+" : ""}
                      {toPersianDigitsFa(row.quantity)}
                    </span>
                    <span className="text-slate-400">{new Date(row.createdAt).toLocaleDateString("fa-IR")}</span>
                  </li>
                ))}
                {(movements?.length ?? 0) === 0 ? <li className="p-2 text-[11px] text-slate-500">حرکتی ثبت نشده است.</li> : null}
              </ul>
            ) : null}
          </div>
        ) : (
          <p className="p-4 text-[12px] text-rose-700">خطا در خواندن انبار فروشگاه.</p>
        )
      ) : null}
    </div>
  );
}

function toPersianDigitsFa(value: number): string {
  return value.toLocaleString("fa-IR");
}
