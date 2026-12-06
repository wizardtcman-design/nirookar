"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Image as ImageIcon,
  Link2,
  Mail,
  Megaphone,
  Plus,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { toPersianDigits } from "@shared/installer-catalog";
import {
  BROADCAST_BODY_MAX,
  BROADCAST_TITLE_MAX,
  BROADCAST_STATUS_FA,
  type BroadcastAudienceType,
  type BroadcastStatus,
} from "@shared/broadcast-core";
import { SHOP_CATEGORIES_REGISTRY } from "@shared/shop-categories";
import { TRADES_REGISTRY } from "@shared/trades";

import { LiveBadge, StatusChip } from "@/components/admin/parts";
import { ImageUploadField } from "@/components/nirookar/image-upload-field";
import {
  cancelAdminBroadcast,
  createAdminBroadcast,
  deleteAdminBroadcast,
  estimateBroadcastAudience,
  fetchAdminBroadcasts,
  fetchPlatformCities,
  sendAdminBroadcast,
  superApproveBroadcast,
  type AdminBroadcastRow,
} from "@/services/admin-api";
import { cn } from "@/lib/utils";

/**
 * بخش «ارسال اعلان گروهی» پنل مدیریت — بیلد 021 (بخش ۴.۴ دستور مالک).
 *
 * فرم چندمرحله‌ای: محتوا → مخاطب → زمان‌بندی → پیش‌نمایش و تأیید.
 * پیش‌نمایش زنده تعداد مخاطب با estimate-audience.
 * لیست اعلان‌های ارسال‌شده با نرخ باز شدن + بنر قرمز صادقانه برای مخاطب صفر (بخش ۶).
 */

const AUDIENCE_OPTIONS: { id: BroadcastAudienceType; label: string }[] = [
  { id: "ALL", label: "همه کاربران" },
  { id: "ROLE", label: "نقش خاص" },
  { id: "CITY", label: "شهر خاص" },
  { id: "TRADE", label: "شغل خاص (نصاب‌ها)" },
  { id: "SHOP_CATEGORY", label: "دسته فروشگاه" },
  { id: "CUSTOM", label: "ترکیب دلخواه" },
];

const LINK_TYPE_OPTIONS = [
  { id: "NONE", label: "بدون لینک" },
  { id: "EXTERNAL", label: "لینک خارجی (URL)" },
  { id: "SHOP", label: "پروفایل فروشگاه" },
  { id: "INSTALLER", label: "پروفایل نصاب" },
  { id: "POST", label: "آگهی مشتری" },
  { id: "ORDER", label: "سفارش" },
];

const STATUS_TONE: Record<string, "green" | "amber" | "red" | "slate" | "teal"> = {
  DRAFT: "slate",
  SCHEDULED: "amber",
  SENDING: "teal",
  SENT: "green",
  FAILED: "red",
  CANCELLED: "slate",
};

const ROLE_MULTI_OPTIONS = [
  { id: "customer", label: "مشتری" },
  { id: "installer", label: "نصاب" },
  { id: "shop", label: "فروشگاه" },
];

/** فرمت تعداد با ارقام فارسی */
function faCount(value: number): string {
  return toPersianDigits(value.toLocaleString("fa-IR"));
}

export function BroadcastsSection({ role }: { role?: string } = {}) {
  const adminRole = role;
  const [rows, setRows] = useState<AdminBroadcastRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);

  // ── فرم مرحله ۱ — محتوا ──
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [linkType, setLinkType] = useState("NONE");
  const [linkTarget, setLinkTarget] = useState("");
  /* ── بیلد 028 — دستهٔ پوش گروهی (S12): SYSTEM یا PROMO ── */
  const [pushCategory, setPushCategory] = useState<"SYSTEM" | "PROMO">("SYSTEM");

  // ── فرم مرحله ۲ — مخاطب ──
  const [audienceType, setAudienceType] = useState<BroadcastAudienceType>("ALL");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [selectedCities, setSelectedCities] = useState<string[]>([]);
  const [selectedTrades, setSelectedTrades] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [tradeSearch, setTradeSearch] = useState("");
  const [estimateCount, setEstimateCount] = useState<number | null>(null);
  const [estimating, setEstimating] = useState(false);

  // ── فرم مرحله ۳ — زمان‌بندی ──
  const [scheduleMode, setScheduleMode] = useState<"now" | "scheduled">("now");
  const [scheduledAt, setScheduledAt] = useState("");

  // دیالوگ جزئیات
  const [detailTarget, setDetailTarget] = useState<AdminBroadcastRow | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await fetchAdminBroadcasts();
      setRows(result.broadcasts);
    } catch (loadError) {
      setError((loadError as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    fetchPlatformCities()
      .then((result) => setCities(result.cities ?? []))
      .catch(() => setCities([]));
  }, [load]);

  /** payload فعلی مخاطب از انتخاب‌ها */
  function buildPayload(): Record<string, string[]> {
    const payload: Record<string, string[]> = {};
    if (audienceType === "ROLE") payload.roles = selectedRoles;
    if (audienceType === "CITY") payload.cities = selectedCities;
    if (audienceType === "TRADE") payload.trades = selectedTrades;
    if (audienceType === "SHOP_CATEGORY") payload.shopCategories = selectedCategories;
    if (audienceType === "CUSTOM") {
      if (selectedRoles.length) payload.roles = selectedRoles;
      if (selectedCities.length) payload.cities = selectedCities;
      if (selectedTrades.length) payload.trades = selectedTrades;
      if (selectedCategories.length) payload.shopCategories = selectedCategories;
    }
    return payload;
  }

  // پیش‌نمایش زنده مخاطب
  useEffect(() => {
    if (!formOpen || step !== 2) return;
    const payload = buildPayload();
    if (audienceType !== "ALL" && Object.keys(payload).length === 0) {
      setEstimateCount(0);
      return;
    }
    setEstimating(true);
    const timer = setTimeout(() => {
      estimateBroadcastAudience(audienceType, payload)
        .then((result) => setEstimateCount(result.count))
        .catch(() => setEstimateCount(null))
        .finally(() => setEstimating(false));
    }, 300);
    return () => clearTimeout(timer);
  }, [formOpen, step, audienceType, selectedRoles, selectedCities, selectedTrades, selectedCategories]);

  function resetForm(): void {
    setTitle("");
    setBody("");
    setImageUrl(null);
    setLinkType("NONE");
    setLinkTarget("");
    setAudienceType("ALL");
    setSelectedRoles([]);
    setSelectedCities([]);
    setSelectedTrades([]);
    setSelectedCategories([]);
    setScheduleMode("now");
    setScheduledAt("");
    setStep(1);
    setEstimateCount(null);
  }

  function canGoStep2(): boolean {
    return title.trim().length > 0 && title.length <= BROADCAST_TITLE_MAX && body.trim().length > 0 && body.length <= BROADCAST_BODY_MAX;
  }

  function canGoStep3(): boolean {
    if (audienceType === "ALL") return true;
    const payload = buildPayload();
    return Object.keys(payload).length > 0;
  }

  async function submit(sendNow: boolean): Promise<void> {
    setBusy(true);
    try {
      const result = await createAdminBroadcast({
        title: title.trim(),
        body: body.trim(),
        imageUrl,
        linkType,
        linkTarget: linkType === "NONE" ? null : linkTarget.trim() || null,
        audienceType,
        audiencePayload: buildPayload(),
        pushCategory,
        scheduledAt: scheduleMode === "scheduled" && scheduledAt ? new Date(scheduledAt).toISOString() : null,
        sendNow,
      });
      if (sendNow) {
        const sent = result.sentTo ?? 0;
        if (sent === 0) {
          toast.error("⛔ این اعلان به هیچ‌کس ارسال نشد — مخاطب با فیلتر انتخابی پیدا نشد.");
        } else {
          toast.success(`اعلان به ${faCount(sent)} کاربر ارسال شد.`);
        }
      } else {
        toast.success("اعلان ذخیره شد.");
      }
      setFormOpen(false);
      resetForm();
      await load();
    } catch (submitError) {
      toast.error((submitError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doSend(row: AdminBroadcastRow): Promise<void> {
    setBusy(true);
    try {
      const result = await sendAdminBroadcast(row.id);
      if (result.sentTo === 0) toast.error("⛔ این اعلان به هیچ‌کس ارسال نشد.");
      else toast.success(result.message);
      await load();
    } catch (sendError) {
      toast.error((sendError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** بیلد 028 — ثبت تأیید دوم SUPER_ADMIN (S12/AC18) */
  async function doSuperApprove(row: AdminBroadcastRow): Promise<void> {
    setBusy(true);
    try {
      const result = await superApproveBroadcast(row.id);
      toast.success(result.message);
      await load();
    } catch (approveError) {
      toast.error((approveError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doCancel(row: AdminBroadcastRow): Promise<void> {
    setBusy(true);
    try {
      const result = await cancelAdminBroadcast(row.id);
      toast.success(result.message);
      await load();
    } catch (cancelError) {
      toast.error((cancelError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function doDelete(row: AdminBroadcastRow): Promise<void> {
    setBusy(true);
    try {
      await deleteAdminBroadcast(row.id);
      toast.success("پیش‌نویس حذف شد.");
      await load();
    } catch (deleteError) {
      toast.error((deleteError as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function exportCsv(): void {
    window.open("/api/admin/broadcasts/export", "_blank");
  }

  const filteredTrades = TRADES_REGISTRY.filter(
    (trade) => trade.available && (tradeSearch.trim() === "" || trade.label.includes(tradeSearch.trim()) || trade.key.includes(tradeSearch.trim())),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-extrabold text-brand-navy">ارسال اعلان گروهی</h2>
          <LiveBadge />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-50"
          >
            <Download className="size-3.5" aria-hidden="true" />
            گزارش اعلان‌ها (CSV)
          </button>
          <button
            type="button"
            onClick={() => {
              setFormOpen(true);
              resetForm();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-teal px-4 py-2 text-xs font-black text-white shadow-sm transition-colors hover:bg-teal-700"
          >
            <Plus className="size-4" aria-hidden="true" />
            اعلان جدید
          </button>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
          {error}
        </div>
      ) : !rows ? (
        <div aria-busy="true" aria-label="در حال بارگذاری اعلان‌ها" className="h-40 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-10 text-center">
          <Megaphone className="size-10 text-slate-300" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-500">هنوز اعلان گروهی‌ای ساخته نشده است</p>
          <p className="text-[11px] text-slate-400">با دکمه «اعلان جدید» اولین اعلان پلتفرم را بفرستید</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-[11px] text-slate-500">
              <tr>
                <th className="p-3 font-bold">عنوان</th>
                <th className="p-3 font-bold">مخاطب</th>
                <th className="p-3 font-bold">وضعیت</th>
                <th className="p-3 font-bold">مخاطب‌ها</th>
                <th className="p-3 font-bold">نرخ باز شدن</th>
                <th className="p-3 font-bold">زمان</th>
                <th className="p-3 font-bold">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => {
                const openRate = row.recipientCount > 0 ? Math.round((row.openedCount / row.recipientCount) * 100) : null;
                const emptySend = row.status === "SENT" && row.recipientCount === 0;
                return (
                  <tr key={row.id} className={cn(emptySend && "bg-rose-50/60")}>
                    <td className="max-w-48 p-3">
                      <p className="truncate font-extrabold text-brand-navy">{row.title}</p>
                      <p className="truncate text-[10px] text-slate-400">{row.body}</p>
                    </td>
                    <td className="p-3">
                      <span className="text-[11px] font-bold text-slate-600">{row.audienceSummary}</span>
                    </td>
                    <td className="p-3">
                      <StatusChip tone={STATUS_TONE[row.status] ?? "slate"}>{BROADCAST_STATUS_FA[row.status as BroadcastStatus] ?? row.status}</StatusChip>
                      {/* بیلد 028 — نشان نیازمند تأیید دوم SUPER_ADMIN (S12/AC18) */}
                      {row.needsSuperApproval && !row.superApprovedByName && row.status !== "SENT" ? (
                        <span className="mt-1 block text-[10px] font-black text-amber-700">نیازمند تأیید دوم SUPER_ADMIN</span>
                      ) : null}
                      {row.superApprovedByName ? (
                        <span className="mt-1 block text-[10px] font-bold text-emerald-700">تأیید دوم: {row.superApprovedByName}</span>
                      ) : null}
                    </td>
                    <td className="p-3 font-black text-brand-navy">{faCount(row.recipientCount)}</td>
                    <td className="p-3">
                      {openRate === null ? (
                        <span className="text-[11px] text-slate-400">—</span>
                      ) : (
                        <span className="font-black text-teal-700">{toPersianDigits(openRate)}٪</span>
                      )}
                      {row.status === "SENT" && row.recipientCount === 0 ? (
                        <span className="mt-1 flex items-center gap-1 text-[10px] font-black text-rose-600">
                          <Ban className="size-3" aria-hidden="true" />
                          به هیچ‌کس ارسال نشد
                        </span>
                      ) : null}
                    </td>
                    <td className="p-3 text-[10px] text-slate-500">
                      {row.sentAt
                        ? `ارسال: ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(row.sentAt))}`
                        : row.scheduledAt
                          ? `زمان‌دار: ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(row.scheduledAt))}`
                          : "—"}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => setDetailTarget(row)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-navy" title="جزئیات">
                          <Eye className="size-4" aria-hidden="true" />
                        </button>
                        {row.status === "DRAFT" || row.status === "SCHEDULED" ? (
                          <button
                            type="button"
                            onClick={() => void doSend(row)}
                            disabled={busy || (row.needsSuperApproval && !row.superApprovedByName)}
                            className="rounded-lg p-1.5 text-teal-600 hover:bg-teal-50 disabled:opacity-40"
                            title={row.needsSuperApproval && !row.superApprovedByName ? "ارسال تا ثبت تأیید دوم SUPER_ADMIN مسدود است" : "ارسال فوری"}
                          >
                            <Send className="size-4" aria-hidden="true" />
                          </button>
                        ) : null}
                        {row.needsSuperApproval && !row.superApprovedByName && row.status !== "SENT" && adminRole === "super_admin" ? (
                          <button
                            type="button"
                            onClick={() => void doSuperApprove(row)}
                            disabled={busy}
                            className="rounded-lg px-2 py-1.5 text-[10px] font-black text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"
                            title="ثبت تأیید دوم SUPER_ADMIN"
                          >
                            تأیید دوم
                          </button>
                        ) : null}
                        {row.status === "SCHEDULED" || row.status === "SENDING" ? (
                          <button type="button" onClick={() => void doCancel(row)} disabled={busy} className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50" title="لغو">
                            <X className="size-4" aria-hidden="true" />
                          </button>
                        ) : null}
                        {row.status === "DRAFT" ? (
                          <button type="button" onClick={() => void doDelete(row)} disabled={busy} className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50" title="حذف پیش‌نویس">
                            <Download className="size-4 rotate-180" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ═══════ فرم چندمرحله‌ای اعلان جدید ═══════ */}
      {formOpen ? (
        <div className="rounded-2xl border border-teal-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-brand-navy">اعلان جدید — مرحله {toPersianDigits(step)} از ۴</h3>
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="بستن فرم">
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {/* stepper */}
          <div className="mt-3 flex items-center gap-1.5">
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className={cn("h-1.5 flex-1 rounded-full", item <= step ? "bg-brand-teal" : "bg-slate-100")} aria-hidden="true" />
            ))}
          </div>

          {/* مرحله ۱ — محتوا */}
          {step === 1 ? (
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="broadcast-title" className="mb-1 block text-xs font-bold text-slate-600">
                  عنوان (حداکثر {toPersianDigits(BROADCAST_TITLE_MAX)} کاراکتر)
                </label>
                <input
                  id="broadcast-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value.slice(0, BROADCAST_TITLE_MAX))}
                  placeholder="مثلاً: تخفیف ویژه نصب کناف در بم"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-brand-teal"
                />
                <p className="mt-1 text-left text-[10px] text-slate-400">
                  {toPersianDigits(title.length)} / {toPersianDigits(BROADCAST_TITLE_MAX)}
                </p>
              </div>
              <div>
                <label htmlFor="broadcast-body" className="mb-1 block text-xs font-bold text-slate-600">
                  متن اعلان (حداکثر {toPersianDigits(BROADCAST_BODY_MAX)} کاراکتر)
                </label>
                <textarea
                  id="broadcast-body"
                  value={body}
                  onChange={(event) => setBody(event.target.value.slice(0, BROADCAST_BODY_MAX))}
                  rows={3}
                  placeholder="متن کامل اعلان..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-brand-teal"
                />
                <p className="mt-1 text-left text-[10px] text-slate-400">
                  {toPersianDigits(body.length)} / {toPersianDigits(BROADCAST_BODY_MAX)}
                </p>
              </div>
              {/* ── بیلد 028 — دستهٔ پوش گروهی (S12) ── */}
              <div>
                <label htmlFor="broadcast-push-category" className="mb-1 block text-xs font-bold text-slate-600">
                  دستهٔ پوش نوتیفیکیشن
                </label>
                <select
                  id="broadcast-push-category"
                  value={pushCategory}
                  onChange={(event) => setPushCategory(event.target.value === "PROMO" ? "PROMO" : "SYSTEM")}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-bold outline-none focus:border-brand-teal"
                >
                  <option value="SYSTEM">سیستم — برای همه ارسال می‌شود</option>
                  <option value="PROMO">تبلیغات — فقط برای کاربرانی که اجازهٔ PROMO دارند</option>
                </select>
                <p className="mt-1 text-[10px] font-bold text-slate-400">
                  پوش و اعلان درون‌برنامه‌ای همیشه با هم ارسال می‌شوند؛ گیرندگان پوش PROMO فقط کسانی‌اند که ترجیح آن را روشن دارند.
                </p>
              </div>
              <ImageUploadField
                id="broadcast-image"
                label="عکس اعلان (اختیاری — فشرده‌سازی خودکار تا ۲۰۰KB)"
                value={imageUrl}
                onChange={setImageUrl}
              />
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="broadcast-link" className="mb-1 block text-xs font-bold text-slate-600">
                    لینک اعلان (اختیاری)
                  </label>
                  <select
                    id="broadcast-link"
                    value={linkType}
                    onChange={(event) => setLinkType(event.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-brand-teal"
                  >
                    {LINK_TYPE_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                {linkType !== "NONE" ? (
                  <div>
                    <label htmlFor="broadcast-link-target" className="mb-1 block text-xs font-bold text-slate-600">
                      {linkType === "EXTERNAL" ? "URL مقصد" : "شناسه مقصد"}
                    </label>
                    <input
                      id="broadcast-link-target"
                      value={linkTarget}
                      onChange={(event) => setLinkTarget(event.target.value)}
                      dir={linkType === "EXTERNAL" ? "ltr" : "rtl"}
                      placeholder={linkType === "EXTERNAL" ? "https://..." : "شناسه فروشگاه / نصاب / آگهی / سفارش"}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-brand-teal"
                    />
                  </div>
                ) : null}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={!canGoStep2()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-teal px-5 py-2.5 text-xs font-black text-white disabled:opacity-40"
                >
                  ادامه — مخاطب
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          {/* مرحله ۲ — مخاطب */}
          {step === 2 ? (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {AUDIENCE_OPTIONS.map((option) => (
                  <label
                    key={option.id}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-xs font-bold transition-colors",
                      audienceType === option.id ? "border-brand-teal bg-teal-50 text-teal-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                    )}
                  >
                    <input type="radio" name="audience" checked={audienceType === option.id} onChange={() => setAudienceType(option.id)} className="accent-teal-600" />
                    {option.label}
                  </label>
                ))}
              </div>

              {audienceType === "ROLE" || audienceType === "CUSTOM" ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <p className="mb-2 text-[11px] font-bold text-slate-600">نقش‌ها</p>
                  <div className="flex flex-wrap gap-2">
                    {ROLE_MULTI_OPTIONS.map((role) => (
                      <label key={role.id} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
                        <input
                          type="checkbox"
                          checked={selectedRoles.includes(role.id)}
                          onChange={(event) => setSelectedRoles((prev) => (event.target.checked ? [...prev, role.id] : prev.filter((item) => item !== role.id)))}
                          className="accent-teal-600"
                        />
                        {role.label}
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}

              {audienceType === "CITY" || audienceType === "CUSTOM" ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <p className="mb-2 text-[11px] font-bold text-slate-600">شهرها (از تنظیمات پلتفرم)</p>
                  <div className="flex flex-wrap gap-2">
                    {cities.map((city) => (
                      <label key={city} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
                        <input
                          type="checkbox"
                          checked={selectedCities.includes(city)}
                          onChange={(event) => setSelectedCities((prev) => (event.target.checked ? [...prev, city] : prev.filter((item) => item !== city)))}
                          className="accent-teal-600"
                        />
                        {city}
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}

              {audienceType === "TRADE" || audienceType === "CUSTOM" ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <p className="mb-2 text-[11px] font-bold text-slate-600">شغل‌ها (نصاب‌ها) — جستجو</p>
                  <input
                    type="search"
                    value={tradeSearch}
                    onChange={(event) => setTradeSearch(event.target.value)}
                    placeholder="جستجوی شغل..."
                    className="mb-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-[11px] outline-none focus:border-brand-teal"
                  />
                  <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
                    {filteredTrades.map((trade) => (
                      <label key={trade.key} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
                        <input
                          type="checkbox"
                          checked={selectedTrades.includes(trade.key)}
                          onChange={(event) => setSelectedTrades((prev) => (event.target.checked ? [...prev, trade.key] : prev.filter((item) => item !== trade.key)))}
                          className="accent-teal-600"
                        />
                        {trade.emoji} {trade.label}
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}

              {audienceType === "SHOP_CATEGORY" || audienceType === "CUSTOM" ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                  <p className="mb-2 text-[11px] font-bold text-slate-600">دسته‌های فروشگاه</p>
                  <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto">
                    {SHOP_CATEGORIES_REGISTRY.map((category) => (
                      <label key={category.code} className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
                        <input
                          type="checkbox"
                          checked={selectedCategories.includes(category.code)}
                          onChange={(event) => setSelectedCategories((prev) => (event.target.checked ? [...prev, category.code] : prev.filter((item) => item !== category.code)))}
                          className="accent-teal-600"
                        />
                        {category.icon} {category.title}
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* پیش‌نمایش زنده مخاطب */}
              <div className="flex items-center justify-between rounded-xl border border-teal-200 bg-teal-50 p-3.5">
                <span className="text-xs font-extrabold text-teal-900">
                  {estimating ? "در حال محاسبه مخاطبین..." : estimateCount === null ? "مخاطب نامشخص" : `این اعلان برای ${faCount(estimateCount)} کاربر ارسال می‌شود`}
                </span>
                <span className="text-[10px] text-teal-700">پیش‌نمایش زنده (فقط کاربران فعال)</span>
              </div>

              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(1)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600">
                  <ChevronRight className="size-4" aria-hidden="true" />
                  بازگشت
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  disabled={!canGoStep3()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-teal px-5 py-2.5 text-xs font-black text-white disabled:opacity-40"
                >
                  ادامه — زمان‌بندی
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          {/* مرحله ۳ — زمان‌بندی */}
          {step === 3 ? (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <label className={cn("flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs font-bold", scheduleMode === "now" ? "border-brand-teal bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600")}>
                  <input type="radio" name="schedule" checked={scheduleMode === "now"} onChange={() => setScheduleMode("now")} className="accent-teal-600" />
                  ارسال فوری
                </label>
                <label className={cn("flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs font-bold", scheduleMode === "scheduled" ? "border-brand-teal bg-teal-50 text-teal-800" : "border-slate-200 text-slate-600")}>
                  <input type="radio" name="schedule" checked={scheduleMode === "scheduled"} onChange={() => setScheduleMode("scheduled")} className="accent-teal-600" />
                  زمان‌دار (lazy cron)
                </label>
              </div>
              {scheduleMode === "scheduled" ? (
                <div>
                  <label htmlFor="broadcast-schedule" className="mb-1 block text-xs font-bold text-slate-600">
                    زمان ارسال
                  </label>
                  <input
                    id="broadcast-schedule"
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(event) => setScheduledAt(event.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-brand-teal"
                  />
                  <p className="mt-1 text-[10px] text-slate-400">اعلان زمان‌دار با اولین فراخوانی اعلان‌ها (lazy cron) ارسال می‌شود.</p>
                </div>
              ) : null}
              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(2)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600">
                  <ChevronRight className="size-4" aria-hidden="true" />
                  بازگشت
                </button>
                <button
                  type="button"
                  onClick={() => setStep(4)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-teal px-5 py-2.5 text-xs font-black text-white"
                >
                  ادامه — پیش‌نمایش
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : null}

          {/* مرحله ۴ — پیش‌نمایش و تأیید */}
          {step === 4 ? (
            <div className="mt-4 space-y-3">
              <p className="text-xs font-bold text-slate-600">پیش‌نمایش اعلان به شکل واقعی:</p>
              <div className="mx-auto max-w-sm overflow-hidden rounded-2xl border border-slate-200 shadow-sm">
                {imageUrl ? (
                   
                  <img src={imageUrl} alt="عکس اعلان" className="h-36 w-full object-cover" />
                ) : null}
                <div className="p-4">
                  <div className="flex items-center gap-2">
                    <span className="flex size-9 items-center justify-center rounded-xl bg-brand-navy text-base text-white" aria-hidden="true">
                      📨
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-black text-brand-navy">{title || "(بدون عنوان)"}</p>
                      <p className="text-[10px] text-slate-400">نیروکار — اعلان پلتفرم</p>
                    </div>
                  </div>
                  <p className="mt-2.5 text-[11px] leading-5 text-slate-600">{body || "(بدون متن)"}</p>
                  {linkType !== "NONE" && linkTarget ? (
                    <p className="mt-2 flex items-center gap-1 text-[10px] font-bold text-teal-700">
                      <Link2 className="size-3" aria-hidden="true" />
                      {LINK_TYPE_OPTIONS.find((option) => option.id === linkType)?.label}: {linkTarget}
                    </p>
                  ) : null}
                </div>
              </div>

              <ul className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs text-slate-600">
                <li>
                  <span className="font-bold">مخاطب:</span>{" "}
                  {estimateCount === null ? "در حال محاسبه..." : `${faCount(estimateCount)} کاربر`}
                </li>
                <li>
                  <span className="font-bold">زمان:</span> {scheduleMode === "now" ? "فوری" : scheduledAt ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(scheduledAt)) : "—"}
                </li>
                <li>
                  <span className="font-bold">لینک:</span> {LINK_TYPE_OPTIONS.find((option) => option.id === linkType)?.label ?? "—"}
                </li>
              </ul>

              {estimateCount !== null && estimateCount === 0 ? (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-black text-rose-700">
                  ⛔ مخاطبی با این فیلتر پیدا نشد — اعلان به هیچ‌کس ارسال نمی‌شود.
                </div>
              ) : null}

              <div className="flex justify-between pt-2">
                <button type="button" onClick={() => setStep(3)} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600">
                  <ChevronRight className="size-4" aria-hidden="true" />
                  بازگشت
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void submit(false)}
                    disabled={busy}
                    className="rounded-xl border border-brand-navy px-4 py-2.5 text-xs font-bold text-brand-navy disabled:opacity-40"
                  >
                    ذخیره {scheduleMode === "scheduled" ? "زمان‌دار" : "پیش‌نویس"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void submit(true)}
                    disabled={busy || estimateCount === 0 || (scheduleMode === "scheduled" && Boolean(scheduledAt))}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-teal px-5 py-2.5 text-xs font-black text-white disabled:opacity-40"
                  >
                    <Send className="size-4" aria-hidden="true" />
                    {scheduleMode === "scheduled" && scheduledAt ? "زمان‌بندی کن" : "تأیید و ارسال"}
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* ═══════ دیالوگ جزئیات اعلان ═══════ */}
      {detailTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="جزئیات اعلان" onClick={() => setDetailTarget(null)}>
          <div className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-brand-navy">{detailTarget.title}</h3>
              <button type="button" onClick={() => setDetailTarget(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="بستن">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-3 space-y-2 text-xs text-slate-600">
              <p className="leading-6">{detailTarget.body}</p>
              {detailTarget.imageUrl ? (
                 
                <img src={detailTarget.imageUrl} alt="عکس اعلان" className="max-h-56 w-full rounded-xl object-cover" />
              ) : null}
              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <p>
                  <span className="font-bold">وضعیت:</span> {BROADCAST_STATUS_FA[detailTarget.status as BroadcastStatus] ?? detailTarget.status}
                </p>
                <p>
                  <span className="font-bold">مخاطب:</span> {detailTarget.audienceSummary}
                </p>
                <p>
                  <span className="font-bold">تعداد مخاطب:</span> {faCount(detailTarget.recipientCount)}
                </p>
                <p>
                  <span className="font-bold">باز شده:</span> {faCount(detailTarget.openedCount)}
                </p>
                <p>
                  <span className="font-bold">کلیک:</span> {faCount(detailTarget.clickedCount)}
                </p>
                <p>
                  <span className="font-bold">سازنده:</span> {detailTarget.creatorName}
                </p>
              </div>
              {detailTarget.status === "SENT" && detailTarget.recipientCount === 0 ? (
                <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-black text-rose-700">
                  ⛔ این اعلان به هیچ‌کس ارسال نشد — مخاطب با فیلتر انتخابی پیدا نشد.
                </div>
              ) : null}
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-[11px] text-slate-500">
                <p className="flex items-center gap-1.5 font-bold text-slate-600">
                  <Mail className="size-3.5" aria-hidden="true" />
                  امکان «ارسال دوباره به افرادی که باز نکردند» در بیلد آینده اضافه می‌شود 🚧
                </p>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
