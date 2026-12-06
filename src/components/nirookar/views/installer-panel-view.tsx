"use client";

import {
  BadgeCheck,
  CalendarDays,
  CircleCheck,
  ClipboardList,
  FileCheck2,
  Handshake,
  HardHat,
  House,
  ImagePlus,
  ImageUp,
  Loader2,
  MapPin,
  MessagesSquare,
  Pencil,
  ScrollText,
  ShieldCheck,
  Smartphone,
  Star,
  Store,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { SPECIALTIES } from "@shared/specialties";
import { PanelRatingsSection } from "@/components/nirookar/ratings/panel-ratings-section";
import { ComplaintsSection } from "@/components/nirookar/complaints/complaints-ui";
import { getTradeOptions, getTradeLabel, MAX_SECONDARY_TRADES } from "@shared/trades";
import { TRUST_SCORE_FA, type TrustScoreKey } from "@shared/rating";
import { toPersianDigits } from "@shared/installer-catalog";
import { compressImageTo200KB } from "@shared/image-compressor";
import {
  normalizeDigits,
  validatePostalCode,
  validateRequiredText,
  validateSheba,
  type FieldValidation,
} from "@shared/validation";

import { PanelHeader, ProfileStatusChip } from "@/components/nirookar/panel-header";
import { AccountResetCard } from "@/components/nirookar/account-reset-card";
import { AppTextField } from "@/components/nirookar/app-text-field";
import { HonestNotice } from "@/components/nirookar/honest-notice";
import { ImageUploadField } from "@/components/nirookar/image-upload-field";
import { NotificationsBell } from "@/components/nirookar/notifications-bell";
import { PrimaryButton } from "@/components/nirookar/primary-button";
import { InstallerWalletTab } from "@/components/nirookar/wallet/installer-wallet-tab";
import { useAuth } from "@/hooks/use-auth";
import { navigateToView } from "@/lib/navigation";
import { usePanelTabEvent } from "@/lib/panel-tab-events";
import { installerApi, type PortfolioItemData } from "@/services/installer-api";
import { InstallerOrdersTab } from "@/components/nirookar/orders/installer-orders-tab";
import { InstallerCalendarTab } from "@/components/nirookar/orders/installer-calendar-tab";
import { ChatThreadsTab } from "@/components/nirookar/chat/chat-threads-tab";
import { authRepository } from "@/services";
import type { InstallerOwnProfile } from "@/types/auth";
import { cn } from "@/lib/utils";

/**
 * پنل شخصی نصاب — بیلد 013 (دستور مالک): بازطراحی کامل با تب‌بندی.
 *
 * تب‌ها:
 *  ۱) پروفایل من — نام، موبایل، روزشمار عضویت، وضعیت احراز هویت، انتخاب شغل
 *     اصلی و تا ۲ شغل فرعی از رجیستری مشاغل، سه شاخص اعتبار و ستاره موتور رتبه‌بندی
 *  ۲) نمونه‌کارهای من — افزودن/حذف با فشرده‌ساز تضمینی ۲۰۰KB
 *  ۳) فروشگاه وابسته — لیست فروشگاه‌ها و درخواست اتصال (تأیید این بیلد فقط با ادمین)
 *  ۴) درخواست‌های مشتری (کارتابل) — بیلد 015: لیست AWAITING_INSTALLER + قبول/رد + قفل آدرس/شماره
 *  ۵) کیف پول و تسویه — بیلد 017: سه کارت موجودی + دفتر تراکنش واقعی (Append-Only)؛ تسویه شبا رزرو بیلد 019
 *
 * کارت «تکمیل احراز هویت و مدارک» تا ACTIVE بالای تب پروفایل می‌ماند.
 */

interface FormErrors {
  [key: string]: string | undefined;
}

type InstallerPanelTab = "profile" | "portfolio" | "shop" | "calendar" | "orders" | "chat" | "wallet";

const PANEL_TABS: readonly { key: InstallerPanelTab; label: string; icon: LucideIcon }[] = [
  { key: "profile", label: "پروفایل من", icon: HardHat },
  { key: "portfolio", label: "نمونه‌کارهای من", icon: ImageUp },
  { key: "shop", label: "فروشگاه وابسته", icon: Store },
  { key: "calendar", label: "تقویم ظرفیت", icon: CalendarDays },
  { key: "orders", label: "درخواست‌های مشتری", icon: ClipboardList },
  { key: "chat", label: "گفتگوهای من", icon: MessagesSquare },
  { key: "wallet", label: "کیف پول و تسویه", icon: ScrollText },
];

export function InstallerPanelView() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<InstallerPanelTab>("profile");

  /* بیلد 026 — پیمایش منوی کشویی به تب پنل */
  usePanelTabEvent(
    "panel-installer",
    {
      profile: "profile",
      portfolio: "portfolio",
      calendar: "calendar",
      orders: "orders",
      proposals: "orders",
      trips: "orders",
      wallet: "wallet",
      chats: "chat",
      notifications: "orders",
      showcase: "portfolio",
      ratings: "profile",
      complaints: "profile",
      "complaint-list": "profile",
      "complaint-chat": "profile",
    },
    (tab) => setActiveTab(tab as InstallerPanelTab),
  );
  const [profile, setProfile] = useState<InstallerOwnProfile | null>(null);
  const [status, setStatus] = useState<string>("INCOMPLETE");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await authRepository.getMyProfile();
      if (result.ok && result.role === "installer") {
        setProfile(result.profile);
        setStatus(result.status);
      } else {
        setLoadError("پرونده نصاب برای این حساب یافت نشد.");
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در خواندن پروفایل");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <PanelHeader title="پنل نصاب" />
        </div>
        {/* بیلد 017 — زنگ اعلان‌های درون‌برنامه‌ای (هر ۴۵ ثانیه) */}
        <NotificationsBell className="mt-1 shrink-0" />
      </div>

      {/* ── نوار تب‌های پنل نصاب (بیلد 013) ── */}
      <div
        role="tablist"
        aria-label="بخش‌های پنل نصاب"
        className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        {PANEL_TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-[12.5px] font-extrabold transition-colors",
                active
                  ? "border-brand-teal bg-brand-teal text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-500 hover:border-brand-teal/40 hover:text-brand-teal-dark",
              )}
            >
              <tab.icon className="size-4 shrink-0" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "profile" ? (
        <div className="space-y-4">
          <ProfileTab
            profile={profile}
            status={status}
            loading={loading}
            loadError={loadError}
            displayName={user?.displayName ?? null}
            onReload={loadProfile}
          />
          {/* بیلد 025 — بخش امتیازها (پاسخ‌دادن + روند) */}
          {user?.id ? <PanelRatingsSection role="installer" userId={user.id} /> : null}
          {/* بیلد 025 — پشتیبانی و شکایات */}
          <ComplaintsSection />
        </div>
      ) : null}

      {activeTab === "portfolio" ? <PortfolioTab /> : null}

      {activeTab === "shop" ? <ShopTab /> : null}

      {activeTab === "calendar" ? <InstallerCalendarTab /> : null}

      {activeTab === "orders" ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <InstallerOrdersTab />
        </div>
      ) : null}

      {/* ── بیلد ۰۱۸ — تب گفتگوهای من (چت امن) ── */}
      {activeTab === "chat" ? (
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
          <ChatThreadsTab roleLabel="نصاب" />
        </div>
      ) : null}

      {activeTab === "wallet" ? <InstallerWalletTab /> : null}

      {/* بیلد 011 — حذف حساب من و ثبت‌نام مجدد (محیط آزمایشی مالک) */}
      <AccountResetCard />

      <PrimaryButton type="button" className="bg-slate-100 text-brand-navy hover:bg-slate-200" onClick={() => navigateToView("home")}>
        <span className="flex items-center gap-2">
          <House className="size-5" aria-hidden="true" />
          بازگشت به صفحه اصلی
        </span>
      </PrimaryButton>
    </div>
  );
}

/* ── تب ۱: پروفایل من ── */
function ProfileTab({
  profile,
  status,
  loading,
  loadError,
  displayName,
  onReload,
}: {
  profile: InstallerOwnProfile | null;
  status: string;
  loading: boolean;
  loadError: string | null;
  displayName: string | null;
  onReload: () => Promise<void>;
}) {
  return (
    <div className="space-y-5">
      {/* هویت کوتاه — روزشمار عضویت + چیپ وضعیت */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-brand-teal-light text-brand-teal">
              {profile?.photoUrl ? (
                <img src={profile.photoUrl} alt={`عکس ${profile.fullName}`} className="size-14 rounded-2xl object-cover" />
              ) : (
                <HardHat className="size-7" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-black text-brand-navy">
                {profile?.fullName ?? displayName ?? "—"}
              </p>
              <p dir="ltr" className="mt-0.5 flex items-center gap-1 text-right text-[12px] text-slate-500">
                <Smartphone className="size-3.5 shrink-0" aria-hidden="true" />
                {profile?.phone ?? "—"}
              </p>
              {profile ? (
                <>
                  <p className="mt-0.5 flex items-center gap-1 text-[12px] text-slate-500">
                    <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                    {profile.city}
                  </p>
                  {/* بیلد 013 — روزشمار عضویت */}
                  <p className="mt-0.5 text-[11.5px] font-semibold text-slate-400">
                    {profile.memberSince.durationText} ({profile.memberSince.jalaliDate})
                  </p>
                </>
              ) : null}
            </div>
          </div>
          <div className="shrink-0 self-start sm:self-center">
            <ProfileStatusChip status={status} />
          {/* بیلد 026 — نوع سرویس ارائه‌دهنده */}
          <ProviderKindChip />
          </div>
        </div>
      </section>

      {loading ? (
        <div aria-busy="true" aria-label="در حال بارگذاری پرونده" className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
          {loadError}
        </div>
      ) : profile ? (
        <>
          {/* کارت مرحله‌ای تکمیل احراز هویت — تا ACTIVE بالای داشبورد می‌ماند */}
          {status !== "ACTIVE" ? (
            <VerificationCard profile={profile} status={status} onSubmitted={onReload} />
          ) : (
            <section className="rounded-3xl border border-emerald-200 bg-emerald-50 p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
                  <BadgeCheck className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-black text-emerald-900">پرونده شما فعال است</p>
                  <p className="mt-1 text-[12px] leading-6 text-emerald-800">
                    احراز هویت کامل شد و نشان تایید شما فعال است. امکانات عملیاتی سفارش‌ها در گام‌های بعدی اضافه می‌شود.
                  </p>
                </div>
              </div>
            </section>
          )}

          {/* بیلد 013 — انتخاب شغل اصلی و شغل‌های فرعی از رجیستری مشاغل */}
          <TradesCard profile={profile} onSaved={onReload} />
          {hasVanetbarTrade(profile) ? <VanetbarCard profile={profile} onSaved={onReload} /> : null}

          {/* بیلد 013 — شاخص‌های اعتبار و ستاره موتور رتبه‌بندی */}
          <TrustCard profile={profile} />

          {/* خلاصه پرونده */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-[13px] font-black text-brand-navy">
              <ClipboardList className="size-4 text-brand-teal" aria-hidden="true" />
              خلاصه پرونده
            </h2>
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-[11px] font-bold text-slate-500">شغل و تخصص‌ها</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {profile.mainTrade ? (
                    <span className="rounded-full border border-brand-teal/30 bg-brand-teal-light px-2.5 py-0.5 text-[11px] font-bold text-brand-teal-dark">
                      {getTradeLabel(profile.mainTrade)}
                    </span>
                  ) : null}
                  {profile.specialties.map((key) => (
                    <span key={key} className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-500">
                      {SPECIALTIES.find((s) => s.key === key)?.label ?? key}
                    </span>
                  ))}
                  {!profile.mainTrade && profile.specialties.length === 0 ? (
                    <span className="text-[12px] text-slate-400">—</span>
                  ) : null}
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-[11px] font-bold text-slate-500">سابقه کار و فروشگاه‌های قبلی</dt>
                <dd className="mt-1 text-[12px] leading-6 text-slate-700">{profile.workHistory}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-[11px] font-bold text-slate-500">کد ملی</dt>
                <dd dir="ltr" className="mt-1 text-right text-[12px] font-bold text-slate-700">{profile.nationalId}</dd>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <dt className="text-[11px] font-bold text-slate-500">وضعیت مدارک</dt>
                <dd className="mt-1 text-[12px] font-bold text-slate-700">
                  {status === "INCOMPLETE" ? "هنوز ارسال نشده" : status === "ACTIVE" ? "تأیید شده" : "ارسال شده — در انتظار تأیید حضوری"}
                </dd>
              </div>
            </dl>
          </section>

          <HonestNotice
            title="قدم بعدی چیست؟"
            body="پس از تأیید مدارک، برای فعال شدن نهایی پرونده باید حضوری به انبار/دفتر مرکزی نیروکار مراجعه کنید، قرارداد را امضا و سفته ضمانت تحویل دهید. امکانات سفارش‌ها بلافاصله پس از فعال شدن پرونده در دسترس قرار می‌گیرد."
          />
        </>
      ) : null}
    </div>
  );
}

/* ── بیلد 013 — انتخاب شغل اصلی + تا ۲ شغل فرعی از رجیستری ── */
function TradesCard({ profile, onSaved }: { profile: InstallerOwnProfile; onSaved: () => Promise<void> }) {
  const options = getTradeOptions();
  const available = options.filter((option) => option.available);

  const [mainTrade, setMainTrade] = useState(profile.mainTrade ?? "");
  const [secondary1, setSecondary1] = useState(profile.secondaryTrades[0] ?? "");
  const [secondary2, setSecondary2] = useState(profile.secondaryTrades[1] ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    mainTrade !== (profile.mainTrade ?? "") ||
    secondary1 !== (profile.secondaryTrades[0] ?? "") ||
    secondary2 !== (profile.secondaryTrades[1] ?? "");

  async function handleSave() {
    if (!mainTrade) {
      setError("انتخاب شغل اصلی الزامی است");
      return;
    }
    const secondary = [secondary1, secondary2].filter(Boolean);
    if (secondary.includes(mainTrade)) {
      setError("شغل فرعی نمی‌تواند با شغل اصلی یکسان باشد");
      return;
    }
    if (new Set(secondary).size !== secondary.length) {
      setError("شغل فرعی تکراری انتخاب نشود");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await installerApi.updateTrades({ mainTrade, secondaryTrades: secondary });
      toast.success("شغل‌های شما به‌روزرسانی شد و در Audit Log ثبت گردید");
      await onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "خطا در ذخیره شغل‌ها");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-brand-navy">شغل‌های من (رجیستری مشاغل ساختمانی)</h2>
          <p className="mt-1 text-[12px] leading-6 text-slate-500">
            شغل اصلی الزامی است و تا {toPersianDigits(MAX_SECONDARY_TRADES)} شغل فرعی می‌توانید اضافه کنید. شغل‌های
            «🔒 به‌زودی» هنوز فعال نیستند؛ وقتی ادمین فعال‌شان کند بدون تغییر اپ در همین لیست ظاهر می‌شوند.
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="tr-main" className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">
            شغل اصلی <span className="text-rose-500">*</span>
          </label>
          <select
            id="tr-main"
            value={mainTrade}
            onChange={(event) => {
              setMainTrade(event.target.value);
              setError(null);
            }}
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
          >
            <option value="">— انتخاب کنید —</option>
            {options.map((option) => (
              <option key={option.key} value={option.available ? option.key : ""} disabled={!option.available}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        {[0, 1].map((index) => {
          const value = index === 0 ? secondary1 : secondary2;
          const setValue = index === 0 ? setSecondary1 : setSecondary2;
          const label = index === 0 ? "شغل فرعی ۱ (اختیاری)" : "شغل فرعی ۲ (اختیاری)";
          const id = index === 0 ? "tr-sec1" : "tr-sec2";
          return (
            <div key={id}>
              <label htmlFor={id} className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">
                {label}
              </label>
              <select
                id={id}
                value={value}
                onChange={(event) => {
                  setValue(event.target.value);
                  setError(null);
                }}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
              >
                <option value="">— بدون شغل فرعی —</option>
                {available.map((option) => (
                  <option key={option.key} value={option.key} disabled={option.key === mainTrade}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          );
        })}
      </div>

      {error ? (
        <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800">
          {error}
        </p>
      ) : null}

      <div className="mt-4">
        <PrimaryButton type="button" disabled={saving || !dirty} onClick={() => void handleSave()}>
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-5" aria-hidden="true" />
            {saving ? "در حال ذخیره..." : "ذخیره شغل‌ها"}
          </span>
        </PrimaryButton>
      </div>
    </section>
  );
}

/* ── بیلد ۰۱۸ — کارت تخصصی وانت بار (فقط وقتی شغل وانت بار فعال است) ── */

const VANETBAR_TRADE_KEY_LOCAL = "pickup_truck_driver";
const VANETBAR_VEHICLE_TYPES = ["وانت", "کامیونت", "نیسان"] as const;

function hasVanetbarTrade(profile: InstallerOwnProfile): boolean {
  return profile.mainTrade === VANETBAR_TRADE_KEY_LOCAL || profile.secondaryTrades.includes(VANETBAR_TRADE_KEY_LOCAL);
}

function VanetbarCard({ profile, onSaved }: { profile: InstallerOwnProfile; onSaved: () => Promise<void> }) {
  const [vehicleType, setVehicleType] = useState(profile.vanetbar.vehicleType ?? "");
  const [loadCapacityKg, setLoadCapacityKg] = useState(profile.vanetbar.loadCapacityKg ? String(profile.vanetbar.loadCapacityKg) : "");
  const [hasHelper, setHasHelper] = useState(profile.vanetbar.hasHelper ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty =
    vehicleType !== (profile.vanetbar.vehicleType ?? "") ||
    loadCapacityKg !== (profile.vanetbar.loadCapacityKg ? String(profile.vanetbar.loadCapacityKg) : "") ||
    hasHelper !== (profile.vanetbar.hasHelper ?? false);

  async function handleSave() {
    const capacity = Number(normalizeDigits(loadCapacityKg).replace(/\D/g, ""));
    if (!VANETBAR_VEHICLE_TYPES.includes(vehicleType as (typeof VANETBAR_VEHICLE_TYPES)[number])) {
      setError("نوع خودرو را انتخاب کنید");
      return;
    }
    if (!capacity || capacity < 100 || capacity > 50000) {
      setError("ظرفیت بار باید بین ۱۰۰ تا ۵۰٬۰۰۰ کیلوگرم باشد");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          vanetbarVehicleType: vehicleType,
          vanetbarLoadCapacityKg: capacity,
          vanetbarHasHelper: hasHelper,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !data?.ok) {
        throw new Error(data?.error ?? "خطا در ذخیره اطلاعات وانت بار");
      }
      toast.success("اطلاعات وانت بار شما ذخیره شد و در ویترین حمل بار نمایش داده می‌شود");
      await onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "خطا در ذخیره اطلاعات وانت بار");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-3xl border border-orange-200 bg-orange-50/40 p-5 shadow-sm" aria-label="اطلاعات وانت بار">
      <h2 className="text-sm font-black text-brand-navy">🚚 اطلاعات تخصصی وانت بار</h2>
      <p className="mt-1 text-[12px] leading-6 text-slate-500">
        این مشخصات در سفارش‌های حمل بار نمایش داده می‌شود؛ قیمت‌گذاری (پایه + هر کیلومتر + extras) از تنظیمات پلتفرم خوانده می‌شود و شعاع پوشش هم از همان‌جا تعیین می‌گردد.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="vb-type" className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">
            نوع خودرو <span className="text-rose-500">*</span>
          </label>
          <select
            id="vb-type"
            value={vehicleType}
            onChange={(event) => {
              setVehicleType(event.target.value);
              setError(null);
            }}
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
          >
            <option value="">— انتخاب کنید —</option>
            {VANETBAR_VEHICLE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="vb-capacity" className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">
            ظرفیت بار (کیلوگرم) <span className="text-rose-500">*</span>
          </label>
          <input
            id="vb-capacity"
            type="number"
            min={100}
            max={50000}
            inputMode="numeric"
            value={loadCapacityKg}
            onChange={(event) => {
              setLoadCapacityKg(event.target.value);
              setError(null);
            }}
            placeholder="مثلاً ۱۲۰۰"
            className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
          />
        </div>
        <div>
          <span className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">کمک‌کار دارید؟</span>
          <button
            type="button"
            role="switch"
            aria-checked={hasHelper}
            onClick={() => setHasHelper((previous) => !previous)}
            className={cn(
              "flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3.5 text-[12.5px] font-extrabold transition-colors",
              hasHelper ? "border-brand-teal bg-brand-teal-light/60 text-brand-teal-dark" : "border-slate-200 bg-white text-slate-500",
            )}
          >
            {hasHelper ? "بله — حمل با کمک‌کار" : "خیر — تک‌نفره"}
            <span aria-hidden="true">{hasHelper ? "✓" : "—"}</span>
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800">
          {error}
        </p>
      ) : null}

      <div className="mt-4">
        <PrimaryButton type="button" disabled={saving || !dirty} onClick={() => void handleSave()}>
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-5" aria-hidden="true" />
            {saving ? "در حال ذخیره..." : "ذخیره اطلاعات وانت بار"}
          </span>
        </PrimaryButton>
      </div>
    </section>
  );
}

/* ── بیلد 013 — شاخص‌های اعتبار و ستاره (موتور رتبه‌بندی مشترک) ── */
function TrustCard({ profile }: { profile: InstallerOwnProfile }) {
  const items: { key: TrustScoreKey; value: number | null }[] = [
    { key: "punctuality", value: profile.punctualityScore },
    { key: "satisfaction", value: profile.satisfactionScore },
    { key: "quality", value: profile.qualityScore },
  ];

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-[13px] font-black text-brand-navy">
          <Star className="size-4 text-amber-400" aria-hidden="true" />
          شاخص‌های اعتبار من
        </h2>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-[12px] font-extrabold",
            profile.trustScore >= 85
              ? "bg-emerald-50 text-emerald-700"
              : profile.trustScore >= 70
                ? "bg-brand-teal-light text-brand-teal-dark"
                : "bg-amber-50 text-amber-700",
          )}
        >
          ستاره: {toPersianDigits(profile.trustStars.toFixed(1).replace(".", "٫"))} از ۵ — {profile.trustLabel} ({toPersianDigits(profile.trustScore)})
        </span>
      </div>
      <p className="mt-1.5 text-[11.5px] leading-6 text-slate-500">
        ستاره شما با موتور رتبه‌بندی نیروکار از میانگین وزن‌دار سه شاخص زیر محاسبه می‌شود؛ وزن‌ها در تنظیمات پنل مدیریت تعیین می‌شود (بدون هاردکد).
      </p>
      <div className="mt-3 space-y-3">
        {items.map((item) => {
          const value = item.value ?? 0;
          return (
            <div key={item.key} className="flex items-center gap-3">
              <span className="w-24 shrink-0 text-[12px] font-bold text-slate-600">{TRUST_SCORE_FA[item.key]}</span>
              <div
                role="progressbar"
                aria-valuenow={item.value ?? 0}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${TRUST_SCORE_FA[item.key]}: ${item.value ?? "ثبت‌نشده"} از ۱۰۰`}
                className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    item.value === null
                      ? "bg-slate-300"
                      : value >= 85
                        ? "bg-emerald-500"
                        : value >= 70
                          ? "bg-brand-teal"
                          : value >= 50
                            ? "bg-amber-400"
                            : "bg-rose-400",
                  )}
                  style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
                />
              </div>
              <span className="w-14 shrink-0 text-left text-[12px] font-black text-brand-navy">
                {item.value === null ? "—" : `${toPersianDigits(value)}٪`}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ── تب ۲: نمونه‌کارهای من (فشرده‌ساز تضمینی ۲۰۰KB) ── */
function PortfolioTab() {
  const [items, setItems] = useState<PortfolioItemData[]>([]);
  const [maxItems, setMaxItems] = useState(12);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadPortfolio = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await installerApi.listPortfolio();
      setItems(result.items);
      setMaxItems(result.maxItems);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "خطا در دریافت نمونه‌کارها");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio]);

  async function handleDelete(item: PortfolioItemData) {
    try {
      await installerApi.deletePortfolioItem(item.id);
      setItems((previous) => previous.filter((entry) => entry.id !== item.id));
      toast.info(`نمونه‌کار «${item.title}» حذف شد`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در حذف نمونه‌کار");
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black text-brand-navy">📸 نمونه‌کارهای من</h2>
          <span className="rounded-full border border-slate-200 bg-brand-slate-light/60 px-2.5 py-1 text-[11px] font-bold text-slate-500">
            {toPersianDigits(items.length)} از {toPersianDigits(maxItems)} (حداکثر از تنظیمات پلتفرم)
          </span>
        </div>
        <p className="mt-1.5 text-[12px] leading-6 text-slate-500">
          نمونه‌کارهای این بخش در پروفایل عمومی شما (ویترین مشتری) نمایش داده می‌شوند. تصویر هر نمونه‌کار به‌صورت خودکار
          به زیر ۲۰۰ کیلوبایت فشرده می‌شود.
        </p>
      </section>

      {loading ? (
        <div aria-busy="true" aria-label="در حال بارگذاری نمونه‌کارها" className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
          <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
        </div>
      ) : loadError ? (
        <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
          {loadError}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-200 bg-brand-slate-light/50 p-6 text-center">
          <p className="text-sm font-black text-brand-navy">هنوز نمونه‌کاری ثبت نکرده‌اید</p>
          <p className="mt-1.5 text-[12px] text-slate-500">اولین نمونه‌کار را با فرم زیر اضافه کنید.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <article key={item.id} className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
              {item.imageUrl ? (
                <img src={item.imageUrl} alt={`نمونه‌کار ${item.title}`} className="h-44 w-full object-cover" />
              ) : (
                <div aria-hidden="true" className="flex h-24 w-full items-center justify-center bg-gradient-to-l from-brand-teal-light via-brand-slate-light to-slate-200 text-3xl">
                  📸
                </div>
              )}
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-black text-brand-navy">{item.title}</p>
                    {item.tradeId ? (
                      <span className="mt-1 inline-block rounded-full border border-brand-teal/25 bg-brand-teal-light/70 px-2 py-0.5 text-[10px] font-bold text-brand-teal-dark">
                        {getTradeLabel(item.tradeId)}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    aria-label={`حذف نمونه‌کار ${item.title}`}
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg text-rose-500 transition-colors hover:bg-rose-50"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </div>
                <p className="text-[12px] leading-6 text-slate-600">{item.description}</p>
                {item.imageKb ? (
                  <p className="text-[10.5px] font-semibold text-emerald-600">فشرده‌شده: {toPersianDigits(item.imageKb)}KB ✅</p>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}

      <AddPortfolioForm onAdded={(item) => setItems((previous) => [...previous, item])} disabled={items.length >= maxItems} />
    </div>
  );
}

/* ── فرم افزودن نمونه‌کار با فشرده‌ساز شفاف ── */
function AddPortfolioForm({ onAdded, disabled }: { onAdded: (item: PortfolioItemData) => void; disabled: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const options = getTradeOptions().filter((option) => option.available);

  const [title, setTitle] = useState("");
  const [tradeId, setTradeId] = useState("");
  const [description, setDescription] = useState("");
  const [image, setImage] = useState<{ dataUrl: string; originalKb: number; compressedKb: number } | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleFile(file: File) {
    if (!file.type.startsWith("image/")) return;
    setCompressing(true);
    try {
      const result = await compressImageTo200KB(file);
      setImage({
        dataUrl: result.dataUrl,
        originalKb: result.originalKb,
        compressedKb: result.compressedKb,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "پردازش تصویر ناموفق بود");
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const nextErrors: FormErrors = {
      title: check(validateRequiredText(title, 3)),
      tradeId: tradeId ? undefined : "شغل مرتبط نمونه‌کار را انتخاب کنید",
      description: check(validateRequiredText(description, 5)),
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const item = await installerApi.addPortfolioItem({
        title: title.trim(),
        description: description.trim(),
        tradeId,
        imageUrl: image?.dataUrl ?? null,
        imageKb: image?.compressedKb ?? null,
      });
      toast.success("نمونه‌کار ثبت شد و در پروفایل عمومی شما نمایش داده می‌شود");
      setTitle("");
      setTradeId("");
      setDescription("");
      setImage(null);
      onAdded(item);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ثبت نمونه‌کار");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-sm font-black text-brand-navy">
        <ImagePlus className="size-4 text-brand-teal" aria-hidden="true" />
        افزودن نمونه‌کار جدید
      </h2>

      <form className="mt-4 space-y-4" noValidate onSubmit={handleSubmit}>
        <AppTextField
          id="pf-title"
          name="title"
          label="عنوان نمونه‌کار"
          placeholder="مثلاً دیوار تی‌وی پذیرایی ۲۰ متری"
          value={title}
          onChange={(v) => {
            setTitle(v);
            setErrors((p) => ({ ...p, title: undefined }));
          }}
          error={errors.title}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pf-trade" className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">
              شغل مرتبط (از رجیستری) <span className="text-rose-500">*</span>
            </label>
            <select
              id="pf-trade"
              value={tradeId}
              onChange={(event) => {
                setTradeId(event.target.value);
                setErrors((p) => ({ ...p, tradeId: undefined }));
              }}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              <option value="">— انتخاب شغل —</option>
              {options.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
            {errors.tradeId ? <p role="alert" className="mt-1 text-xs font-medium text-red-600">{errors.tradeId}</p> : null}
          </div>

          {/* آپلود تصویر با فشرده‌ساز تضمینی ۲۰۰KB + نشانگر شفاف */}
          <div>
            <label className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">
              عکس نمونه‌کار <span className="mr-1 text-[10px] font-normal text-slate-400">(اختیاری — خودکار فشرده می‌شود)</span>
            </label>
            {image ? (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5">
                <img src={image.dataUrl} alt="پیش‌نمایش تصویر نمونه‌کار" className="size-16 rounded-lg border border-slate-100 object-cover" />
                <div className="min-w-0 flex-1 text-[11px] font-bold text-emerald-600">
                  حجم اصلی: {toPersianDigits(image.originalKb)}KB ← فشرده‌شده: {toPersianDigits(image.compressedKb)}KB ✅
                </div>
                <button
                  type="button"
                  aria-label="حذف تصویر انتخابی"
                  onClick={() => setImage(null)}
                  className="flex size-9 items-center justify-center rounded-lg text-rose-500 transition-colors hover:bg-rose-50"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={compressing || disabled}
                className="flex min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 bg-white p-4 text-center transition-colors hover:border-brand-teal hover:bg-brand-teal-light/20"
              >
                <ImagePlus className="size-5 text-slate-400" aria-hidden="true" />
                <span className="text-[12px] font-semibold text-slate-500">
                  {compressing ? "در حال فشرده‌سازی زیر ۲۰۰KB..." : "انتخاب تصویر از دستگاه"}
                </span>
                <span className="text-[10px] text-slate-400">JPG یا PNG — تضمینی زیر ۲۰۰ کیلوبایت</span>
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="sr-only"
              aria-label="انتخاب فایل تصویر نمونه‌کار"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleFile(file);
                event.target.value = "";
              }}
            />
          </div>
        </div>

        <div className="w-full">
          <label htmlFor="pf-desc" className="mb-1.5 block text-[12.5px] font-bold text-brand-navy">
            توضیح کوتاه <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="pf-desc"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              setErrors((p) => ({ ...p, description: undefined }));
            }}
            rows={3}
            placeholder="مثلاً اجرا با پانل ام‌دی‌اف و نور خطی، ترازبندی لیزری"
            className={cn(
              "w-full rounded-xl border bg-white p-3.5 text-[14px] text-slate-900 outline-none transition-shadow placeholder:text-slate-400",
              errors.description ? "border-red-400 focus:ring-2 focus:ring-red-100" : "border-slate-200 focus:border-brand-teal focus:ring-2 focus:ring-brand-teal/15",
            )}
          />
          {errors.description ? <p role="alert" className="mt-1 text-xs font-medium text-red-600">{errors.description}</p> : null}
        </div>

        {disabled ? (
          <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900">
            سقف نمونه‌کارها پر شده است؛ برای افزودن نمونه‌کار جدید ابتدا یکی را حذف کنید.
          </p>
        ) : null}

        <PrimaryButton type="submit" disabled={submitting || disabled}>
          <span className="flex items-center gap-2">
            <ImagePlus className="size-5" aria-hidden="true" />
            {submitting ? "در حال ثبت..." : "ثبت نمونه‌کار"}
          </span>
        </PrimaryButton>
      </form>
    </section>
  );
}

/* ── تب ۳: فروشگاه وابسته — درخواست اتصال (تأیید این بیلد فقط با ادمین) ── */
function ShopTab() {
  const [shops, setShops] = useState<{ id: string; shopName: string }[]>([]);
  const [requests, setRequests] = useState<{ id: string; shopName: string; status: string }[]>([]);
  const [currentShopName, setCurrentShopName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyShopId, setBusyShopId] = useState<string | null>(null);

  const loadAffiliations = useCallback(async () => {
    setLoading(true);
    try {
      const result = await installerApi.listAffiliations();
      setShops(result.shops);
      setRequests(result.requests);
      setCurrentShopName(result.currentAffiliatedShopName);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در دریافت فروشگاه‌ها");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAffiliations();
  }, [loadAffiliations]);

  const hasPending = requests.some((request) => request.status === "PENDING");
  const hasApproved = requests.some((request) => request.status === "APPROVED");

  async function handleRequest(shopId: string, shopName: string) {
    setBusyShopId(shopId);
    try {
      await installerApi.requestAffiliation(shopId);
      toast.success(`درخواست اتصال به «${shopName}» ثبت شد — پس از تأیید ادمین، برچسب فروشگاه در پروفایل شما می‌نشیند`);
      await loadAffiliations();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در ارسال درخواست");
    } finally {
      setBusyShopId(null);
    }
  }

  if (loading) {
    return (
      <div aria-busy="true" aria-label="در حال بارگذاری فروشگاه‌ها" className="flex h-40 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
        <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <HonestNotice
        title="چطور کار می‌کند؟"
        body="فروشگاه مورد نظر خود را انتخاب و درخواست اتصال بفرستید. در این نسخه تأیید فقط با ادمین است؛ پس از تأیید، برچسب «🏪 نصاب منتخب [نام فروشگاه]» در ویترین و پروفایل عمومی شما نمایش داده می‌شود. تا وقتی تأیید نشده، پروفایل شما برچسب فروشگاه ندارد."
      />

      {currentShopName ? (
        <section className="rounded-3xl border border-emerald-200 bg-emerald-50 p-5">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
              <Store className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-black text-emerald-900">🏪 نصاب منتخب {currentShopName}</p>
              <p className="mt-1 text-[12px] leading-6 text-emerald-800">
                اتصال شما تأیید شده است و برچسب فروشگاه در ویترین عمومی نمایش داده می‌شود.
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {hasPending ? (
        <section className="rounded-3xl border border-amber-200 bg-amber-50 p-5">
          <p className="text-sm font-black text-amber-900">درخواست اتصال شما در انتظار تأیید ادمین است</p>
          <p className="mt-1 text-[12px] leading-6 text-amber-800">
            فروشگاه‌های درخواست‌شده: {requests.filter((request) => request.status === "PENDING").map((request) => request.shopName).join("، ")}
          </p>
        </section>
      ) : null}

      {!hasApproved && !hasPending && shops.length > 0 ? (
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-black text-brand-navy">فروشگاه‌های همکار نیروکار</h2>
          <div className="mt-3 space-y-2.5">
            {shops.map((shop) => (
              <div key={shop.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3.5">
                <p className="min-w-0 truncate text-[13px] font-extrabold text-brand-navy">🏪 {shop.shopName}</p>
                <button
                  type="button"
                  disabled={busyShopId === shop.id}
                  onClick={() => void handleRequest(shop.id, shop.shopName)}
                  className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-brand-teal/40 bg-white px-3.5 text-[12px] font-extrabold text-brand-teal transition-colors hover:bg-brand-teal-light/60 disabled:opacity-60"
                >
                  {busyShopId === shop.id ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Handshake className="size-4" aria-hidden="true" />}
                  درخواست اتصال
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {requests.length > 0 ? (
        <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-black text-brand-navy">تاریخچه درخواست‌های اتصال من</h2>
          <ul className="mt-3 space-y-2">
            {requests.map((request) => (
              <li key={request.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-[12px]">
                <span className="min-w-0 truncate font-bold text-brand-navy">🏪 {request.shopName}</span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold",
                    request.status === "APPROVED"
                      ? "bg-emerald-100 text-emerald-700"
                      : request.status === "PENDING"
                        ? "bg-amber-100 text-amber-700"
                        : "bg-rose-100 text-rose-700",
                  )}
                >
                  {request.status === "APPROVED" ? "تأیید شده" : request.status === "PENDING" ? "در انتظار بررسی" : "رد شده"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/* ── کارت مرحله‌ای «تکمیل احراز هویت و مدارک» (بدون تغییر نسبت به بیلدهای قبل) ── */
function VerificationCard({
  profile,
  status,
  onSubmitted,
}: {
  profile: InstallerOwnProfile;
  status: string;
  onSubmitted: () => Promise<void>;
}) {
  const { user, setUser } = useAuth();
  const [editing, setEditing] = useState(status === "INCOMPLETE");
  const [postalCode, setPostalCode] = useState(profile.postalCode ?? "");
  const [address, setAddress] = useState(profile.residenceAddress ?? "");
  const [sheba, setSheba] = useState(profile.sheba ?? "");
  const [photo, setPhoto] = useState<string | null>(profile.photoUrl);
  const [card, setCard] = useState<string | null>(profile.nationalCardUrl);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const nextErrors: FormErrors = {
      postalCode: check(validatePostalCode(postalCode)),
      address: address.trim().length >= 10 ? undefined : "آدرس دقیق محل سکونت را کامل وارد کنید (محرمانه — فقط برای ادمین)",
      sheba: check(validateSheba(sheba)),
      photo: photo ? undefined : "عکس پروفایل واقعی الزامی است",
      card: card ? undefined : "تصویر کارت ملی الزامی است",
    };
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) return;

    setSubmitting(true);
    try {
      const result = await authRepository.submitInstallerDocuments({
        postalCode: normalizeDigits(postalCode).replace(/\D/g, ""),
        residenceAddress: address.trim(),
        sheba: normalizeDigits(sheba).replace(/\s/g, "").toUpperCase(),
        photoUrl: photo as string,
        nationalCardUrl: card as string,
      });
      if (result.status === "PENDING_VERIFICATION") {
        if (user) setUser({ ...user, profileStatus: "PENDING_VERIFICATION" });
        toast.success("مدارک ثبت شد — پرونده در انتظار تأیید حضوری است");
      }
      setEditing(false);
      await onSubmitted();
    } catch (error) {
      setErrors({ form: error instanceof Error ? error.message : "خطای نامشخص" });
    } finally {
      setSubmitting(false);
    }
  }

  if (!editing) {
    return (
      <section className="rounded-3xl border border-amber-200 bg-amber-50 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600">
              <FileCheck2 className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-black text-amber-900">مدارک شما ثبت شده است</p>
              <p className="mt-1 text-[12px] leading-6 text-amber-800">
                وضعیت: در انتظار تأیید حضوری. پس از مراجعه حضوری، امضای قرارداد و تحویل سفته، ادمین پرونده شما را فعال می‌کند.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 text-[12px] font-bold text-amber-800 transition-colors hover:bg-amber-100"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            ویرایش مدارک
          </button>
        </div>

        <ol className="mt-4 space-y-2.5">
          {[
            { label: "ارسال مدارک از پنل شخصی", done: true },
            { label: "مراجعه حضوری و امضای قرارداد در دفتر نیروکار", done: false },
            { label: "تحویل سفته ضمانت و تأیید مدیر (فعال شدن پرونده)", done: false },
          ].map((step) => (
            <li key={step.label} className="flex items-center gap-2.5 text-[12px] font-bold text-amber-900">
              <CircleCheck className={cn("size-4 shrink-0", step.done ? "text-emerald-600" : "text-amber-400")} aria-hidden="true" />
              {step.label}
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-teal-light text-brand-teal">
          <ImageUp className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-sm font-black text-brand-navy">تکمیل احراز هویت و مدارک</h2>
          <p className="mt-1 text-[12px] leading-6 text-slate-500">
            برای فعال شدن پرونده، موارد زیر را کامل کنید. آدرس سکونت محرمانه است و فقط در پنل مدیریت نگهداری می‌شود.
          </p>
        </div>
      </div>

      <form className="mt-4 space-y-4" noValidate onSubmit={handleSubmit}>
        {errors.form ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3.5">
            <p className="text-xs font-bold leading-6 text-rose-800">{errors.form}</p>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <AppTextField
            id="ip-postal"
            name="postalCode"
            label="کد پستی ۱۰ رقمی"
            placeholder="مثلاً 1454773111"
            value={postalCode}
            onChange={(v) => {
              setPostalCode(v);
              setErrors((p) => ({ ...p, postalCode: undefined }));
            }}
            error={errors.postalCode}
            inputMode="numeric"
            hint="طبق استاندارد پستی ایران؛ پنج رقم اول بدون ۰ و ۲"
          />
          <AppTextField
            id="ip-sheba"
            name="sheba"
            label="شماره شبا (IBAN)"
            placeholder="IR______________________"
            value={sheba}
            onChange={(v) => {
              setSheba(v);
              setErrors((p) => ({ ...p, sheba: undefined }));
            }}
            error={errors.sheba}
            dir="ltr"
            hint="برای تسویه‌حساب سفارش‌ها استفاده می‌شود"
          />
        </div>

        <div className="w-full">
          <label htmlFor="ip-address" className="mb-1.5 block text-[13px] font-bold text-brand-navy">
            آدرس دقیق محل سکونت <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="ip-address"
            name="residenceAddress"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            rows={3}
            placeholder="خیابان، کوچه، پلاک، واحد"
            className={cn(
              "w-full rounded-xl border bg-white p-3.5 text-[14px] text-slate-900 outline-none transition-shadow placeholder:text-slate-400",
              errors.address ? "border-red-400 focus:ring-2 focus:ring-red-100" : "border-slate-200 focus:border-brand-teal focus:ring-2 focus:ring-brand-teal/15",
            )}
          />
          {errors.address ? <p role="alert" className="mt-1 text-xs font-medium text-red-600">{errors.address}</p> : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <ImageUploadField id="ip-photo" label="عکس پروفایل واقعی" required value={photo} onChange={(v) => { setPhoto(v); setErrors((p) => ({ ...p, photo: undefined })); }} error={errors.photo} />
          <ImageUploadField id="ip-card" label="تصویر کارت ملی" required value={card} onChange={(v) => { setCard(v); setErrors((p) => ({ ...p, card: undefined })); }} error={errors.card} />
        </div>

        <PrimaryButton type="submit" disabled={submitting}>
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-5" aria-hidden="true" />
            {submitting ? "در حال ارسال..." : "ثبت و ارسال مدارک"}
          </span>
        </PrimaryButton>

        <p className="flex items-start gap-1.5 text-[11px] leading-5 text-slate-400">
          <Handshake className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          پس از ارسال، وضعیت پرونده به «در انتظار تأیید حضوری» تغییر می‌کند؛ فعال شدن نهایی پس از امضای قرارداد و تحویل سفته در دفتر انجام می‌شود.
        </p>
      </form>
    </section>
  );
}

/* ── ابزار مشترک ── */
function check(validation: FieldValidation): string | undefined {
  return validation.ok ? undefined : validation.message;
}


/** بیلد 026 — نشان نوع سرویس ارائه‌دهنده (نصاب خدمات / وانت بار) */
function ProviderKindChip() {
  const [providerKind, setProviderKind] = useState<string>("SERVICE");
  useEffect(() => {
    fetch("/api/me/panel-context")
      .then((response) => response.json())
      .then((data: { ok: boolean; context?: { providerKind?: string } }) => {
        if (data.ok && data.context?.providerKind) setProviderKind(data.context.providerKind);
      })
      .catch(() => undefined);
  }, []);
  if (providerKind !== "TRANSPORT") {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700">
        نصاب خدمات
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-700">
      🚚 وانت بار — پنل مستقل حمل بار (بیلد ۰۲۷)
    </span>
  );
}
