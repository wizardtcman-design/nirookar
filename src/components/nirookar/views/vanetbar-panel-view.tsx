"use client";

/**
 * پنل مستقل وانت بار — بیلد 027 (S1..S4 سند مادر).
 *
 * صددرصد جدا از پنل نصاب: تب‌های اصلی دقیقاً چهار مورد تعریف‌شده
 *   خانه / درخواست‌های حمل / تقویم / پروفایل
 * و تب‌های کیف پول/گفتگو/امتیازها/شکایات فقط از منوی کشویی باز می‌شوند.
 * کیف پول، چت، اعلان، شکایت و قوانین کامپوننت‌های عمومی مشترک‌اند؛
 * هیچ دادهٔ نصاب یا فروشگاه اینجا خوانده نمی‌شود.
 */

import {
  CalendarDays,
  CircleCheck,
  ClipboardList,
  House,
  Car,
  MapPin,
  Wallet,
  Star,
  Ban,
  Clock,
  Camera,
  MessagesSquare,
  Loader2,
  Truck,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { toPersianDigits } from "@shared/installer-catalog";
import { TRANSPORT_TRIP_STATUS_FA, transportPhotoHintFa, VEHICLE_VERIFICATION_FA } from "@shared/vanetbar-core";
import { compressImageTo200KB } from "@shared/image-compressor";

import { PanelHeader, ProfileStatusChip } from "@/components/nirookar/panel-header";
import { NotificationsBell } from "@/components/nirookar/notifications-bell";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { InstallerWalletTab } from "@/components/nirookar/wallet/installer-wallet-tab";
import { InstallerCalendarTab } from "@/components/nirookar/orders/installer-calendar-tab";
import { ChatThreadsTab } from "@/components/nirookar/chat/chat-threads-tab";
import { PanelRatingsSection } from "@/components/nirookar/ratings/panel-ratings-section";
import { ComplaintsSection } from "@/components/nirookar/complaints/complaints-ui";
import { vanetbarApi, type VanetbarDashboard } from "@/services/vanetbar-api";
import { usePanelTabEvent } from "@/lib/panel-tab-events";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

/** اعلان محلی پنل وانت بار — سبک مشترک وب (بدون هاردکد رنگ ممنوعه) */
function Notice({ message, tone }: { message: string; tone?: "info" | "warning" | "error" }) {
  const toneClass =
    tone === "error"
      ? "border-rose-200 bg-rose-50 text-rose-700"
      : tone === "warning"
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-slate-200 bg-slate-50 text-slate-600";
  return <div className={cn("rounded-2xl border p-3.5 text-[12.5px] font-bold leading-6", toneClass)}>{message}</div>;
}

type VanetbarPanelTab = "home" | "trips" | "calendar" | "profile" | "wallet" | "chat";

/** تب‌های نوار اصلی — دقیقاً چهار آیتم تعریف‌شدهٔ S1 */
const PRIMARY_TABS: readonly { key: VanetbarPanelTab; label: string; icon: typeof House }[] = [
  { key: "home", label: "خانه", icon: House },
  { key: "trips", label: "درخواست‌های حمل", icon: ClipboardList },
  { key: "calendar", label: "تقویم", icon: CalendarDays },
  { key: "profile", label: "پروفایل", icon: Car },
];

const MONEY_FA = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("fa-IR")} تومان`);

export function VanetbarPanelView() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<VanetbarPanelTab>("home");

  /* بیلد 027 — پیمایش منوی کشویی VANETBAR به تب پنل مستقل */
  usePanelTabEvent(
    "panel-vanetbar",
    {
      home: "home",
      revenue: "home",
      trips: "trips",
      calendar: "calendar",
      profile: "profile",
      vehicle: "profile",
      settings: "profile",
      showcase: "profile",
      wallet: "wallet",
      chats: "chat",
      notifications: "home",
      ratings: "profile",
      complaints: "profile",
      "complaint-list": "profile",
      "complaint-chat": "profile",
    },
    (tab) => setActiveTab(tab as VanetbarPanelTab),
  );

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <PanelHeader title="پنل وانت بار" />
        </div>
        <NotificationsBell className="mt-1 shrink-0" />
      </div>

      {/* نوار تب‌های اصلی — دقیقاً ۴ آیتم S1 */}
      <div role="tablist" aria-label="بخش‌های پنل وانت بار" className="grid grid-cols-4 gap-2">
        {PRIMARY_TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-[11.5px] font-extrabold transition-colors",
                active
                  ? "border-amber-500 bg-amber-500 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-500 hover:border-amber-400 hover:text-amber-600",
              )}
            >
              <tab.icon className="size-4 shrink-0" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "home" ? <VanetbarHomeTab onGoTo={(tab) => setActiveTab(tab)} /> : null}
      {activeTab === "trips" ? <VanetbarTripsTab /> : null}
      {activeTab === "calendar" ? (
        <div className="space-y-3">
          <Notice message="تقویم اسلات‌های سفر — صبح/عصر/شب با سقف اسلات روزانه از تنظیمات؛ اسلات رزروشده قابل حذف نیست." />
          <InstallerCalendarTab />
        </div>
      ) : null}
      {activeTab === "profile" ? <VanetbarProfileTab /> : null}
      {activeTab === "wallet" ? (
        <div className="space-y-3">
          <Notice message="کیف پول یکپارچهٔ نیروکار — تسویهٔ سفرها پس از تأیید مشتری به موجودی قابل برداشت می‌رسد." />
          <InstallerWalletTab />
        </div>
      ) : null}
      {activeTab === "chat" ? <ChatThreadsTab /> : null}
    </div>
  );
}

/* ═══════════ تب خانه — داشبورد مستقل (S5) ═══════════ */

function VanetbarHomeTab({ onGoTo }: { onGoTo: (tab: VanetbarPanelTab) => void }) {
  const [dashboard, setDashboard] = useState<VanetbarDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDashboard(await vanetbarApi.getDashboard());
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطا در خواندن داشبورد");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }
  if (error || !dashboard) {
    return <Notice message={error ?? "داشبورد در دسترس نیست."} tone="error" />;
  }

  const verificationNotice =
    dashboard.vehicle.verified
      ? null
      : dashboard.vehicle.rejectionReason
        ? `${VEHICLE_VERIFICATION_FA.REJECTED} (${dashboard.vehicle.rejectionReason})`
        : VEHICLE_VERIFICATION_FA.PENDING;

  return (
    <div className="space-y-4">
      <ProfileStatusChip status={dashboard.status} />

      {verificationNotice ? <Notice message={verificationNotice} tone="warning" /> : null}
      {dashboard.expiryWarning ? <Notice message={dashboard.expiryWarning} tone="warning" /> : null}

      {/* کارت‌های داشبورد — همان ترتیب و برچسب در وب و موبایل (S5) */}
      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={Truck} label="سفرهای فعال" value={toPersianDigits(dashboard.stats.activeTrips)} />
        <StatCard icon={CircleCheck} label="سفرهای انجام‌شده" value={toPersianDigits(dashboard.stats.completedTrips)} />
        <StatCard icon={Wallet} label="موجودی کیف پول" value={MONEY_FA(dashboard.stats.walletAvailable)} small />
        <StatCard icon={Clock} label="درآمد در انتظار" value={MONEY_FA(dashboard.stats.walletPending)} small />
        <StatCard icon={Star} label="میانگین امتیاز" value={dashboard.stats.ratingAverage ? dashboard.stats.ratingAverage.toFixed(1).replace(".", "٫") : "—"} />
        <StatCard icon={ClipboardList} label="درخواست‌های در انتظار" value={toPersianDigits(dashboard.stats.pendingRequests)} />
        <StatCard icon={Wallet} label="درآمد کل" value={MONEY_FA(dashboard.stats.totalEarned)} small />
        <StatCard icon={Ban} label="شکایات باز" value={toPersianDigits(dashboard.stats.openComplaints)} />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center gap-2 text-[13px] font-extrabold text-slate-700">
          <MapPin className="size-4 text-amber-500" aria-hidden="true" />
          محدودهٔ کاری
        </div>
        <p className="mt-2 text-[13px] text-slate-600">
          {dashboard.serviceAreas.length > 0 ? dashboard.serviceAreas.join("، ") : "— هنوز محدودهٔ کاری تعیین نکرده‌اید"}
        </p>
        <div className="mt-3 flex items-center gap-2 text-[12.5px] text-slate-600">
          <Car className="size-4 text-slate-400" aria-hidden="true" />
          {dashboard.vehicle.type ?? "—"} {dashboard.vehicle.loadCapacityKg ? `· ظرفیت ${toPersianDigits(dashboard.vehicle.loadCapacityKg)} کیلوگرم` : ""}
        </div>
        <button
          type="button"
          onClick={() => onGoTo("profile")}
          className="mt-3 text-[12.5px] font-extrabold text-amber-600 underline underline-offset-4"
        >
          ویرایش پروفایل نقلیه و مدارک
        </button>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  small,
}: {
  icon: typeof House;
  label: string;
  value: string;
  small?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center gap-2 text-[12px] font-bold text-slate-500">
        <Icon className="size-4 text-amber-500" aria-hidden="true" />
        {label}
      </div>
      <div className={cn("mt-2 font-extrabold text-slate-800", small ? "text-[13px]" : "text-xl")}>{value}</div>
    </div>
  );
}

/* ═══════════ تب درخواست‌های حمل — کارتابل مستقل (S3/S4) ═══════════ */

type OrdersPayload = Awaited<ReturnType<typeof vanetbarApi.getOrders>>;

function VanetbarTripsTab() {
  const [data, setData] = useState<OrdersPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await vanetbarApi.getOrders());
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطا در خواندن کارتابل");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }
  if (error || !data) {
    return <Notice message={error ?? "کارتابل در دسترس نیست."} tone="error" />;
  }
  if (!data.canWork) {
    return <Notice message={data.canWorkReasonFa ?? "فعال‌سازی حساب لازم است."} tone="warning" />;
  }

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <h2 className="text-[14px] font-extrabold text-slate-700">درخواست‌های حمل باز ({toPersianDigits(data.awaiting.length)})</h2>
        {data.awaiting.length === 0 ? (
          <Notice message="در حال حاضر درخواست حمل بازی در محدودهٔ کاری شما نیست — به‌محض ثبت درخواست جدید اعلان می‌رسد." />
        ) : (
          data.awaiting.map((order) => <AwaitingTripCard key={order.id} order={order} onDone={load} />)
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-[14px] font-extrabold text-slate-700">سفرهای در جریان ({toPersianDigits(data.ongoing.length)})</h2>
        {data.ongoing.length === 0 ? (
          <Notice message="سفری در جریان ندارید." />
        ) : (
          data.ongoing.map((order) => <OngoingTripCard key={order.id} order={order} onDone={load} />)
        )}
      </section>

      {data.history.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-[14px] font-extrabold text-slate-700">سفرهای پیشین ({toPersianDigits(data.history.length)})</h2>
          <div className="space-y-2">
            {data.history.map((order) => (
              <div key={order.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-[13px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-slate-700">{order.orderNumber}</span>
                  <span className="text-slate-500">{TRANSPORT_TRIP_STATUS_FA[order.status] ?? order.status}</span>
                </div>
                <p className="mt-1 text-slate-500">
                  {order.payload.originArea} → {order.payload.destinationArea} · {order.payload.loadTypeLabel}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function TripPayloadLine({ order }: { order: { payload: OrdersPayload["awaiting"][number]["payload"] } }) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[12.5px] text-slate-600">
      <span>مبدأ: {order.payload.originArea}</span>
      <span>مقصد: {order.payload.destinationArea}</span>
      <span>نوع بار: {order.payload.loadTypeLabel}</span>
      <span>بازهٔ ساعتی: {order.payload.timeWindowLabel}</span>
      <span>طبقهٔ مبدأ: {toPersianDigits(order.payload.originFloor)}</span>
      <span>طبقهٔ مقصد: {toPersianDigits(order.payload.destinationFloor)}</span>
      <span>آسانسور مبدأ: {order.payload.originElevator ? "دارد" : "ندارد"}</span>
      <span>آسانسور مقصد: {order.payload.destinationElevator ? "دارد" : "ندارد"}</span>
      <span>تعداد اقلام: {toPersianDigits(order.payload.itemsCount)}</span>
      <span>فاصلهٔ حدودی: {toPersianDigits(order.payload.estimatedDistanceKm)} کیلومتر</span>
      {order.payload.helperNeeded ? <span className="font-bold text-amber-600">نیاز به کمک‌کار دارد</span> : null}
      {order.payload.itemsDimensions ? <span className="col-span-2">ابعاد: {order.payload.itemsDimensions}</span> : null}
      {order.payload.loadDescription ? <span className="col-span-2">توضیح: {order.payload.loadDescription}</span> : null}
    </div>
  );
}

function AwaitingTripCard({ order, onDone }: { order: OrdersPayload["awaiting"][number]; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [proposalOpen, setProposalOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [intro, setIntro] = useState("");

  const act = async (fn: () => Promise<unknown>, successMessage: string) => {
    setBusy(true);
    try {
      const result = await fn();
      toast.success(typeof result === "string" && result ? result : successMessage);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "عملیات ناموفق بود");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-extrabold text-slate-800">{order.orderNumber}</span>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-500">
          {order.method === "CALCULATOR" ? "کرایهٔ محاسبه‌شده" : "در انتظار پیشنهاد"}
        </span>
      </div>
      <TripPayloadLine order={order} />
      {order.method === "CALCULATOR" && order.estimatedAmount != null ? (
        <p className="mt-2 text-[13px] font-extrabold text-emerald-700">کرایهٔ قطعی: {MONEY_FA(order.estimatedAmount)}</p>
      ) : null}
      {order.method === "CALCULATOR" && order.estimatedAmount != null ? (
        <div className="mt-3 flex gap-2">
          <PrimaryButton
            type="button"
            onClick={() => act(() => vanetbarApi.accept(order.id), "سفارش پذیرفته شد")}
            disabled={busy}
            className="flex-1"
          >
            پذیرش سفارش
          </PrimaryButton>
          <button
            type="button"
            onClick={() => act(() => vanetbarApi.reject(order.id), "درخواست رد شد")}
            disabled={busy}
            className="rounded-xl border border-slate-300 px-4 text-[13px] font-bold text-slate-500 hover:border-red-300 hover:text-red-600"
          >
            رد
          </button>
        </div>
      ) : order.myProposal ? (
        <p className="mt-3 text-[12.5px] font-bold text-emerald-700">
          پیشنهاد شما: {MONEY_FA(order.myProposal.amount)} — در انتظار انتخاب مشتری
        </p>
      ) : order.atCapacity ? (
        <p className="mt-3 text-[12.5px] text-slate-500">سقف پیشنهاد فعال این سفارش پر شده است.</p>
      ) : (
        <div className="mt-3">
          {proposalOpen ? (
            <div className="space-y-2">
              <input
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="مبلغ پیشنهاد (تومان)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
                aria-label="مبلغ پیشنهاد به تومان"
              />
              <textarea
                value={intro}
                onChange={(e) => setIntro(e.target.value)}
                placeholder="پیام معرفی (اختیاری — شماره و آیدی فیلتر می‌شود)"
                rows={2}
                maxLength={300}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
                aria-label="پیام معرفی"
              />
              <div className="flex gap-2">
                <PrimaryButton
                  type="button"
                  disabled={busy || !amount}
                  onClick={() =>
                    act(
                      () => vanetbarApi.propose(order.id, { amount: Number(amount), introMessage: intro }),
                      "پیشنهاد ثبت شد",
                    )
                  }
                  className="flex-1"
                >
                  ارسال پیشنهاد
                </PrimaryButton>
                <button
                  type="button"
                  onClick={() => setProposalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 text-[13px] font-bold text-slate-500"
                >
                  انصراف
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setProposalOpen(true)}
              className="w-full rounded-xl border border-amber-400 bg-amber-50 px-4 py-2 text-[13px] font-extrabold text-amber-700 hover:bg-amber-100"
            >
              ثبت پیشنهاد مبلغ و زمان
            </button>
          )}
          <button
            type="button"
            onClick={() => act(() => vanetbarApi.reject(order.id), "درخواست رد شد")}
            disabled={busy}
            className="mt-2 w-full text-center text-[12px] text-slate-400 hover:text-red-500"
          >
            رد کردن این درخواست
          </button>
        </div>
      )}
      <p className="mt-2 text-[11.5px] text-slate-400">
        شماره و نشانی مشتری پس از پرداخت امانی باز می‌شود · پیشنهادهای فعال این سفارش: {toPersianDigits(order.pendingProposalCount)}
      </p>
    </article>
  );
}

function OngoingTripCard({ order, onDone }: { order: OrdersPayload["ongoing"][number]; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [phase, setPhase] = useState<"BEFORE" | "AFTER" | null>(null);
  const startUpload = (target: "BEFORE" | "AFTER") => {
    setPhase(target);
    fileRef.current?.click();
  };

  const onFiles = async (files: FileList | null) => {
    if (!files || !phase) return;
    setBusy(true);
    try {
      const photos: string[] = [];
      for (const file of Array.from(files).slice(0, 5)) {
        const compressed = await compressImageTo200KB(file);
        photos.push(compressed.dataUrl);
      }
      await vanetbarApi.uploadPhotos(order.id, phase, photos);
      toast.success(phase === "BEFORE" ? "عکس بارگیری ثبت شد" : "عکس تخلیه ثبت شد");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "آپلود ناموفق بود");
    } finally {
      setBusy(false);
      setPhase(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const start = async () => {
    setBusy(true);
    try {
      await vanetbarApi.setStatus(order.id, "IN_PROGRESS");
      toast.success("سفر شروع شد");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "عملیات ناموفق بود");
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    try {
      await vanetbarApi.setStatus(order.id, "AWAITING_CUSTOMER_APPROVAL");
      toast.success("تخلیه ثبت شد — در انتظار تأیید مشتری");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "عملیات ناموفق بود");
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-extrabold text-slate-800">{order.orderNumber}</span>
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700">
          {TRANSPORT_TRIP_STATUS_FA[order.status] ?? order.status}
        </span>
      </div>
      <p className="mt-2 text-[12.5px] text-slate-600">
        {order.payload.originArea} → {order.payload.destinationArea} · {order.payload.loadTypeLabel}
        {order.payload.timeWindowLabel ? ` · ${order.payload.timeWindowLabel}` : ""}
      </p>
      <p className="mt-1 text-[12.5px] font-bold text-slate-700">مبلغ سفر: {MONEY_FA(order.escrowAmount ?? order.estimatedAmount)}</p>

      {order.contactLocked ? (
        <p className="mt-2 text-[12px] text-slate-500">🔒 شماره و نشانی مشتری پس از پرداخت امانی باز می‌شود</p>
      ) : (
        <div className="mt-2 rounded-xl bg-slate-50 p-3 text-[12.5px] text-slate-700">
          <p className="font-bold">{order.customerContact?.name}</p>
          <p>شماره: {order.customerContact?.phone}</p>
          {order.customerContact?.area ? <p>محله: {order.customerContact.area}</p> : null}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {order.status === "INSTALLER_ACCEPTED" || order.status === "PAID" || order.status === "SCHEDULED" ? (
          <>
            <PrimaryButton type="button" onClick={startUpload.bind(null, "BEFORE")} disabled={busy} className="flex-1">
              <Camera className="ml-1 inline size-4" aria-hidden="true" />
              عکس بارگیری ({toPersianDigits(order.photosBefore)})
            </PrimaryButton>
            <PrimaryButton type="button" onClick={start} disabled={busy} className="flex-1">
              شروع سفر
            </PrimaryButton>
          </>
        ) : null}
        {order.status === "IN_PROGRESS" ? (
          <>
            <PrimaryButton type="button" onClick={startUpload.bind(null, "AFTER")} disabled={busy} className="flex-1">
              <Camera className="ml-1 inline size-4" aria-hidden="true" />
              عکس تخلیه ({toPersianDigits(order.photosAfter)})
            </PrimaryButton>
            <PrimaryButton type="button" onClick={finish} disabled={busy} className="flex-1">
              پایان سفر و اعلام تخلیه
            </PrimaryButton>
          </>
        ) : null}
      </div>

      <p className="mt-2 text-[11.5px] text-slate-400">{transportPhotoHintFa(1, 1)}</p>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => void onFiles(e.target.files)}
        aria-hidden="true"
      />
    </article>
  );
}

/* ═══════════ تب پروفایل نقلیه (S2) ═══════════ */

interface ProfilePayload {
  profile: Awaited<ReturnType<typeof vanetbarApi.getProfile>>["profile"];
  options: Awaited<ReturnType<typeof vanetbarApi.getProfile>>["options"];
}

function VanetbarProfileTab() {
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { user } = useAuth();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await vanetbarApi.getProfile());
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطا در خواندن پروفایل نقلیه");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10 text-slate-400">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }
  if (error || !data) {
    return <Notice message={error ?? "پروفایل در دسترس نیست."} tone="error" />;
  }

  const v = data.profile.vehicle;

  return (
    <div className="space-y-4">
      <VehicleForm data={data} onSaved={load} />

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="text-[14px] font-extrabold text-slate-700">مدارک وسیلهٔ نقلیه</h3>
        <p className="mt-1 text-[12px] text-slate-500">
          گواهینامه، کارت خودرو، بیمه و معاینهٔ فنی — هر تصویر با فشرده‌ساز زیر {toPersianDigits(data.options.maxDocKb)} کیلوبایت ذخیره می‌شود.
        </p>
        <DocsUploader docs={v.docs} photoUrl={v.photoUrl} onSaved={load} maxKb={data.options.maxDocKb} />
        {data.profile.verification.verified ? (
          <p className="mt-3 text-[12.5px] font-bold text-emerald-700">✅ مدارک تأیید شده‌اند — پروفایل شما در جستجو نمایش داده می‌شود.</p>
        ) : data.profile.verification.rejectionReason ? (
          <p className="mt-3 text-[12.5px] font-bold text-red-600">
            ❌ مدارک رد شد — دلیل: {data.profile.verification.rejectionReason}
          </p>
        ) : (
          <p className="mt-3 text-[12.5px] font-bold text-amber-600">{VEHICLE_VERIFICATION_FA.PENDING}</p>
        )}
      </div>

      {user?.id ? <PanelRatingsSection role="installer" userId={user.id} /> : null}
      <ComplaintsSection />
    </div>
  );
}

const DAYS_FA: Record<string, string> = {
  sat: "شنبه",
  sun: "یکشنبه",
  mon: "دوشنبه",
  tue: "سه‌شنبه",
  wed: "چهارشنبه",
  thu: "پنجشنبه",
  fri: "جمعه",
};

function VehicleForm({ data, onSaved }: { data: ProfilePayload; onSaved: () => void }) {
  const v = data.profile.vehicle;
  const [vehicleType, setVehicleType] = useState(v.type ?? "");
  const [plateNumber, setPlateNumber] = useState(v.plateNumber ?? "");
  const [capacity, setCapacity] = useState(v.loadCapacityKg ? String(v.loadCapacityKg) : "");
  const [dimensions, setDimensions] = useState(v.dimensions ?? "");
  const [helperCount, setHelperCount] = useState(String(v.helperCount ?? 0));
  const [areas, setAreas] = useState<string[]>(data.profile.serviceAreas);
  const [insurance, setInsurance] = useState(v.insuranceExpiryDate?.slice(0, 10) ?? "");
  const [inspection, setInspection] = useState(v.inspectionExpiryDate?.slice(0, 10) ?? "");
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await vanetbarApi.updateProfile({
        vehicleType,
        plateNumber,
        loadCapacityKg: Number(capacity) || 0,
        vehicleDimensions: dimensions,
        helperCount: Number(helperCount) || 0,
        serviceAreas: areas,
        insuranceExpiryDate: insurance ? new Date(insurance).toISOString() : null,
        inspectionExpiryDate: inspection ? new Date(inspection).toISOString() : null,
      });
      toast.success("پروفایل نقلیه ذخیره شد");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ذخیره ناموفق بود");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="text-[14px] font-extrabold text-slate-700">مشخصات وسیلهٔ نقلیه</h3>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="text-[12px] font-bold text-slate-600">
          نوع خودرو
          <select
            value={vehicleType}
            onChange={(e) => setVehicleType(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
          >
            <option value="">انتخاب کنید</option>
            {data.options.vehicleTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[12px] font-bold text-slate-600">
          پلاک ایرانی — نمونه: ۱۲ ب ۳۴۵ ایران ۲۱
          <input
            value={plateNumber}
            onChange={(e) => setPlateNumber(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
            inputMode="text"
          />
        </label>
        <label className="text-[12px] font-bold text-slate-600">
          ظرفیت بار (کیلوگرم)
          <input
            value={capacity}
            onChange={(e) => setCapacity(e.target.value.replace(/[^\d]/g, ""))}
            inputMode="numeric"
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
          />
        </label>
        <label className="text-[12px] font-bold text-slate-600">
          تعداد کمک‌کار
          <input
            value={helperCount}
            onChange={(e) => setHelperCount(e.target.value.replace(/[^\d]/g, ""))}
            inputMode="numeric"
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
          />
        </label>
        <label className="text-[12px] font-bold text-slate-600 sm:col-span-2">
          ابعاد بار (طول×عرض×ارتفاع)
          <input
            value={dimensions}
            onChange={(e) => setDimensions(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
          />
        </label>
        <label className="text-[12px] font-bold text-slate-600">
          تاریخ انقضای بیمه
          <input
            type="date"
            value={insurance}
            onChange={(e) => setInsurance(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
          />
        </label>
        <label className="text-[12px] font-bold text-slate-600">
          تاریخ انقضای معاینه فنی
          <input
            type="date"
            value={inspection}
            onChange={(e) => setInspection(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]"
          />
        </label>
      </div>

      <fieldset className="mt-4">
        <legend className="text-[12px] font-bold text-slate-600">محدودهٔ کاری — حداقل یک محدوده برای فعال شدن در جستجو</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {data.options.serviceAreas.map((area) => {
            const active = areas.includes(area);
            return (
              <button
                key={area}
                type="button"
                onClick={() => setAreas((prev) => (active ? prev.filter((a) => a !== area) : [...prev, area]))}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-[12px] font-bold transition-colors",
                  active ? "border-amber-500 bg-amber-500 text-white" : "border-slate-200 bg-white text-slate-500",
                )}
                aria-pressed={active}
              >
                {area}
              </button>
            );
          })}
        </div>
      </fieldset>

      <PrimaryButton type="button" onClick={() => void save()} disabled={busy} className="mt-4 w-full">
        {busy ? "در حال ذخیره…" : "ذخیرهٔ پروفایل نقلیه"}
      </PrimaryButton>
      <p className="mt-2 text-[11.5px] text-slate-400">{data.profile.expiryWarning ?? ""}</p>
    </div>
  );
}

function DocsUploader({
  docs,
  photoUrl,
  onSaved,
  maxKb,
}: {
  docs: { license: string | null; vehicleCard: string | null; insurance: string | null; inspection: string | null };
  photoUrl: string | null;
  onSaved: () => void;
  maxKb: number;
}) {
  const [busy, setBusy] = useState(false);

  const upload = async (key: string, file: File) => {
    setBusy(true);
    try {
      const compressed = await compressImageTo200KB(file);
      const payload: Record<string, unknown> = { [key]: compressed.dataUrl };
      await vanetbarApi.submitDocs(payload);
      toast.success("مدرک ارسال شد — در انتظار تأیید مدیریت");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ارسال ناموفق بود");
    } finally {
      setBusy(false);
    }
  };

  const items: { key: string; label: string; value: string | null }[] = [
    { key: "license", label: "گواهینامه", value: docs.license },
    { key: "vehicleCard", label: "کارت خودرو", value: docs.vehicleCard },
    { key: "insurance", label: "بیمه", value: docs.insurance },
    { key: "inspection", label: "معاینه فنی", value: docs.inspection },
    { key: "vehiclePhoto", label: "عکس خودرو", value: photoUrl },
  ];

  return (
    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.key} className="rounded-xl border border-slate-200 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[12.5px] font-bold text-slate-600">{item.label}</span>
            {item.value ? <span className="text-[11px] font-bold text-emerald-600">ارسال‌شده</span> : <span className="text-[11px] text-slate-400">ارسال نشده</span>}
          </div>
          <label className="mt-2 block cursor-pointer rounded-xl border border-dashed border-slate-300 px-3 py-3 text-center text-[12px] font-bold text-slate-500 hover:border-amber-400 hover:text-amber-600">
            انتخاب تصویر — فشرده‌سازی خودکار زیر {maxKb} کیلوبایت
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void upload(item.key, file);
                e.target.value = "";
              }}
              disabled={busy}
            />
          </label>
          {item.value ? (
            <img src={item.value} alt={`پیش‌نمایش ${item.label}`} className="mt-2 h-24 w-full rounded-lg object-cover" />
          ) : null}
        </div>
      ))}
    </div>
  );
}
