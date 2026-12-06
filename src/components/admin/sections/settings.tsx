"use client";

import { Check, Database, Eye, EyeOff, Loader2, Minus, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import type { AdminPermission, AdminRole } from "@shared/admin-rbac";
import { ADMIN_PERMISSION_FA, ADMIN_ROLE_FA, ADMIN_ROLE_PERMISSIONS, roleHasPermission } from "@shared/admin-rbac";
import {
  clampToRange,
  PLATFORM_SETTINGS_LIMITS,
  type PlatformSettings,
  type ShopBoothModel,
  type InstallerRevenueModel,
  type ShopRevenueModelMode,
  type WarrantyCategoryConfig,
  type CalculatorUnitType,
  type BannerItem,
  type BannerLinkType,
  INSTALLER_REVENUE_MODEL_FA,
  SHOP_BOOTH_MODEL_FA,
} from "@shared/platform-settings";
import { AVAILABLE_TRADES, getTradeLabel } from "@shared/trades";
import { SPECIALTIES } from "@shared/specialties";
import { compressImageTo200KB } from "@shared/image-compressor";

import { DemoBadge, LiveBadge, SectionBanner } from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { fetchAdminSettings, updateAdminSettings } from "@/services/admin-api";
import { testZarinpalConnection } from "@/services/wallet-api";
import { runAdminPaymentTest, type PaymentTestResult } from "@/services/escrow-api";
import { cn } from "@/lib/utils";

const ROLE_IDS = Object.keys(ADMIN_ROLE_FA) as AdminRole[];

const PERMISSION_GROUPS: readonly { title: string; permissions: AdminPermission[] }[] = [
  { title: "داشبورد", permissions: ["dashboard.view"] },
  { title: "کاربران", permissions: ["users.view", "users.manage"] },
  { title: "فروشگاه‌ها", permissions: ["shops.view", "shops.manage"] },
  { title: "نصاب‌ها", permissions: ["installers.view", "installers.manage"] },
  { title: "سفارش‌ها", permissions: ["orders.view", "orders.manage"] },
  { title: "مالی", permissions: ["finance.view", "finance.manage"] },
  { title: "تخلفات", permissions: ["violations.view", "violations.manage"] },
  { title: "گزارش‌ها", permissions: ["reports.view"] },
  { title: "تنظیمات", permissions: ["settings.view", "settings.manage"] },
  { title: "سوابق حساس", permissions: ["audit.view"] },
];

/** تنظیمات پویا — ۱۰۰٪ عملیاتی؛ هر تغییر اینجا در Audit Log ثبت و زنده اعمال می‌شود */
export function SettingsSection({ role }: { role: AdminRole }) {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newCity, setNewCity] = useState("");

  useEffect(() => {
    fetchAdminSettings()
      .then((data) => setSettings(data.settings))
      .catch((loadError: Error) => setError(loadError.message));
  }, []);

  function patch(update: Partial<PlatformSettings>) {
    setSettings((prev) => (prev ? { ...prev, ...update } : prev));
  }

  /* بیلد ۰۱۸ — patch تودرتوی چت امن و وانت بار */
  function patchChat(update: Partial<PlatformSettings["chat"]>) {
    setSettings((prev) => (prev ? { ...prev, chat: { ...prev.chat, ...update } } : prev));
  }
  function patchVanetbar(update: Partial<PlatformSettings["vanetbar"]>) {
    setSettings((prev) => (prev ? { ...prev, vanetbar: { ...prev.vanetbar, ...update } } : prev));
  }

  /* بیلد ۰۱۹ — patch تودرتوی جستجو و کشف */
  function patchSearch(update: Partial<PlatformSettings["search"]>) {
    setSettings((prev) => (prev ? { ...prev, search: { ...prev.search, ...update } } : prev));
  }

  /* بیلد ۰۲۰ — patch تودرتوی خانه مشتری / آگهی / وزن‌های سرچ یکپارچه */
  function patchCustomerHome(update: Partial<PlatformSettings["customerHome"]>) {
    setSettings((prev) => (prev ? { ...prev, customerHome: { ...prev.customerHome, ...update } } : prev));
  }
  function patchCustomerPosts(update: Partial<PlatformSettings["customerPosts"]>) {
    setSettings((prev) => (prev ? { ...prev, customerPosts: { ...prev.customerPosts, ...update } } : prev));
  }

  /* بیلد ۰۲۱ — patch تودرتوی آمار خودکار و اعلان گروهی */
  function patchAnalytics(update: Partial<PlatformSettings["analytics"]>) {
    setSettings((prev) => (prev ? { ...prev, analytics: { ...prev.analytics, ...update } } : prev));
  }
  function patchBroadcast(update: Partial<PlatformSettings["broadcast"]>) {
    setSettings((prev) => (prev ? { ...prev, broadcast: { ...prev.broadcast, ...update } } : prev));
  }

  /* بیلد ۰۲۲ — patch تودرتوی بازار محصولات (محصول / سبد / ارسال / مدل درآمد فروشگاه) */
  function patchProduct(update: Partial<PlatformSettings["product"]>) {
    setSettings((prev) => (prev ? { ...prev, product: { ...prev.product, ...update } } : prev));
  }
  function patchCart(update: Partial<PlatformSettings["cart"]>) {
    setSettings((prev) => (prev ? { ...prev, cart: { ...prev.cart, ...update } } : prev));
  }
  function patchShipping(update: Partial<PlatformSettings["shipping"]>) {
    setSettings((prev) => (prev ? { ...prev, shipping: { ...prev.shipping, ...update } } : prev));
  }

  /* بیلد ۰۲۶ — patch تودرتوی احراز هویت OTP و پیامک + درخواست پذیرش مجدد قوانین */
  function patchAuth(update: Partial<PlatformSettings["auth"]>) {
    setSettings((prev) => (prev ? { ...prev, auth: { ...prev.auth, ...update } } : prev));
  }
  function patchSms(update: Partial<PlatformSettings["sms"]>) {
    setSettings((prev) => (prev ? { ...prev, sms: { ...prev.sms, ...update } } : prev));
  }
  function patchShopRevenueModel(update: Partial<PlatformSettings["shopRevenueModel"]>) {
    setSettings((prev) => (prev ? { ...prev, shopRevenueModel: { ...prev.shopRevenueModel, ...update } } : prev));
  }
  /* بیلد 024 — patch تودرتوی انبار اختیاری فروشگاه */
  function patchShopInventory(update: Partial<PlatformSettings["shopInventory"]>) {
    setSettings((prev) => (prev ? { ...prev, shopInventory: { ...prev.shopInventory, ...update } } : prev));
  }
  /* بیلد 025 — patch امتیازدهی چندمعیاره */
  function patchRating(update: Partial<PlatformSettings["rating"]>) {
    setSettings((prev) => (prev ? { ...prev, rating: { ...prev.rating, ...update } } : prev));
  }
  /* بیلد 025 — patch شکایات و داوری */
  function patchComplaints(update: Partial<PlatformSettings["complaints"]>) {
    setSettings((prev) => (prev ? { ...prev, complaints: { ...prev.complaints, ...update } } : prev));
  }
  /* بیلد 025 — patch گزارش‌ها */
  function patchReports(update: Partial<PlatformSettings["reports"]>) {
    setSettings((prev) => (prev ? { ...prev, reports: { ...prev.reports, ...update } } : prev));
  }
  function patchBlendingWeights(update: Partial<PlatformSettings["search"]["blendingWeights"]>) {
    setSettings((prev) =>
      prev ? { ...prev, search: { ...prev.search, blendingWeights: { ...prev.search.blendingWeights, ...update } } } : prev,
    );
  }

  async function handleSave() {
    if (!settings) return;
    setSaving(true);
    try {
      const result = await updateAdminSettings(settings);
      setSettings(result.settings);
      toast.success(
        result.changedCount > 0
          ? `تنظیمات ذخیره شد (${result.changedCount} فیلد تغییر کرد) و در Audit Log ثبت گردید.`
          : "تنظیمات ذخیره شد (تغییری نداشت).",
      );
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "خطای ذخیره تنظیمات");
    } finally {
      setSaving(false);
    }
  }

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm font-bold text-rose-800">
        {error}
      </div>
    );
  }

  if (!settings) {
    return <div aria-busy="true" aria-label="در حال بارگذاری تنظیمات" className="h-64 animate-pulse rounded-2xl border border-slate-200/80 bg-white" />;
  }

  const canManage = roleHasPermission(role, "settings.manage");

  return (
    <div className="space-y-5">
      <SectionBanner live extra="تمام اعداد تجاری پلتفرم فقط از همین بخش مدیریت می‌شوند (قانون صفر درصد هاردکد) و هر تغییر در Audit Log ثبت می‌شود." />

      {/* ── احراز هویت و ورود ── */}
      {/* ── بیلد 026 — احراز هویت OTP کامل ── */}
      <AuthOtpSettingsCard
        settings={settings}
        canManage={canManage}
        patchAuth={patchAuth}
        patch={patch}
      />

      {/* ── بیلد 026 — سرویس پیامک ── */}
      <SmsSettingsCard settings={settings} canManage={canManage} patchSms={patchSms} />

      {/* ── بیلد 026 — صفحات قانونی (CMS) ── */}
      <LegalPagesCard canManage={canManage} />

      {/* ── درآمد از نصاب ── */}
      <SettingsCard title="درآمد پلتفرم از نصاب‌ها" live>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="revenue-model">مدل درآمد</Label>
            <select
              id="revenue-model"
              value={settings.installerRevenueModel}
              disabled={!canManage}
              onChange={(event) => patch({ installerRevenueModel: event.target.value as InstallerRevenueModel })}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              {(Object.keys(INSTALLER_REVENUE_MODEL_FA) as InstallerRevenueModel[]).map((model) => (
                <option key={model} value={model}>{INSTALLER_REVENUE_MODEL_FA[model]}</option>
              ))}
            </select>
          </div>
          {settings.installerRevenueModel === "PERCENTAGE" ? (
            <NumberField
              id="revenue-percent"
              label="درصد کارمزد"
              value={settings.installerRevenuePercentage}
              range={PLATFORM_SETTINGS_LIMITS.percentage}
              disabled={!canManage}
              onChange={(value) => patch({ installerRevenuePercentage: value })}
              suffix="٪"
            />
          ) : null}
          {settings.installerRevenueModel === "FIXED" ? (
            <NumberField
              id="revenue-fixed"
              label="مبلغ ثابت هر سفارش (تومان)"
              value={settings.installerRevenueFixedAmount}
              range={PLATFORM_SETTINGS_LIMITS.fixedAmount}
              disabled={!canManage}
              onChange={(value) => patch({ installerRevenueFixedAmount: value })}
            />
          ) : null}
          {settings.installerRevenueModel === "SUBSCRIPTION" ? (
            <NumberField
              id="revenue-subscription"
              label="اشتراک ماهانه نصاب (تومان)"
              value={settings.installerSubscriptionMonthly}
              range={PLATFORM_SETTINGS_LIMITS.fixedAmount}
              disabled={!canManage}
              onChange={(value) => patch({ installerSubscriptionMonthly: value })}
            />
          ) : null}
          <NumberField
            id="referrer-share"
            label="سهم فروشگاه معرف (٪ — از کارمزد پلتفرم، نه سهم نصاب)"
            value={settings.referrerShopSharePercentage}
            range={PLATFORM_SETTINGS_LIMITS.percentage}
            disabled={!canManage}
            onChange={(value) => patch({ referrerShopSharePercentage: value })}
            suffix="٪"
          />
        </div>
      </SettingsCard>

      {/* ── غرفه فروشگاه ── */}
      <SettingsCard title="مدل درآمد غرفه فروشگاه‌ها" live>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="booth-model">مدل غرفه</Label>
            <select
              id="booth-model"
              value={settings.shopBoothModel}
              disabled={!canManage}
              onChange={(event) => patch({ shopBoothModel: event.target.value as ShopBoothModel })}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              {(Object.keys(SHOP_BOOTH_MODEL_FA) as ShopBoothModel[]).map((model) => (
                <option key={model} value={model}>{SHOP_BOOTH_MODEL_FA[model]}</option>
              ))}
            </select>
          </div>
          {settings.shopBoothModel === "SUBSCRIPTION" ? (
            <NumberField
              id="booth-subscription"
              label="اشتراک ماهانه غرفه (تومان)"
              value={settings.shopBoothSubscriptionMonthly}
              range={PLATFORM_SETTINGS_LIMITS.fixedAmount}
              disabled={!canManage}
              onChange={(value) => patch({ shopBoothSubscriptionMonthly: value })}
            />
          ) : null}
          {settings.shopBoothModel === "SALES_PERCENTAGE" ? (
            <NumberField
              id="booth-percent"
              label="درصد از فروش"
              value={settings.shopBoothSalesPercentage}
              range={PLATFORM_SETTINGS_LIMITS.percentage}
              disabled={!canManage}
              onChange={(value) => patch({ shopBoothSalesPercentage: value })}
              suffix="٪"
            />
          ) : null}
        </div>
      </SettingsCard>

      {/* ── بیعانه بازدید حضوری (ضد تبانی) ── */}
      <SettingsCard title="بیعانه بازدید حضوری (قانون ضد تبانی)" live>
        <p className="mb-4 rounded-xl bg-amber-50 p-3 text-[11px] leading-5 text-amber-900">
          بازدید حضوری رایگان ممنوع است. اگر پس از بازدید سفارش اصلی ثبت شود، بیعانه از فاکتور نهایی کسر می‌شود؛
          در صورت لغو برای کار خارج از اپ، بیعانه سوخته و بین پلتفرم و نصاب تقسیم می‌شود.
        </p>
        <div className="grid gap-4 sm:grid-cols-4">
          <NumberField
            id="deposit-min"
            label="حداقل بیعانه (تومان)"
            value={settings.visitDepositMin}
            range={PLATFORM_SETTINGS_LIMITS.deposit}
            disabled={!canManage}
            onChange={(value) => patch({ visitDepositMin: value })}
          />
          <NumberField
            id="deposit-max"
            label="حداکثر بیعانه (تومان)"
            value={settings.visitDepositMax}
            range={PLATFORM_SETTINGS_LIMITS.deposit}
            disabled={!canManage}
            onChange={(value) => patch({ visitDepositMax: value })}
          />
          <NumberField
            id="deposit-default"
            label="مبلغ پیش‌فرض (تومان)"
            value={settings.visitDepositDefault}
            range={PLATFORM_SETTINGS_LIMITS.deposit}
            disabled={!canManage}
            onChange={(value) => patch({ visitDepositDefault: value })}
          />
          <NumberField
            id="deposit-platform"
            label="سهم پلتفرم از بیعانه سوخته (٪)"
            value={settings.visitDepositBurnPlatformShare}
            range={PLATFORM_SETTINGS_LIMITS.percentage}
            disabled={!canManage}
            onChange={(value) => patch({ visitDepositBurnPlatformShare: value })}
            suffix="٪"
          />
        </div>
      </SettingsCard>

      {/* ── مدل رتبه‌بندی نصاب (Trust Score Engine) — بیلد 013 ── */}
      <SettingsCard title="مدل رتبه‌بندی نصاب (شاخص‌های اعتبار و ستاره)" live>
        <p className="mb-4 rounded-xl bg-brand-teal-light/60 p-3 text-[11px] leading-6 text-brand-teal-dark">
          ستاره هر نصاب با موتور مشترک از میانگین وزن‌دار سه شاخص زیر محاسبه می‌شود؛
          وزن‌ها و آستانه‌ها ۱۰۰٪ از همین بخش مدیریت می‌شود (بدون هیچ عدد هاردکد) و تغییر وزن‌ها بلافاصله روی ستاره همه نصاب‌ها اعمال می‌گردد.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField
            id="rating-punctuality"
            label="وزن خوش‌قولی (۰ تا ۱)"
            value={settings.ratingWeights.punctuality}
            range={PLATFORM_SETTINGS_LIMITS.ratingWeight}
            disabled={!canManage}
            onChange={(value) => patch({ ratingWeights: { ...settings.ratingWeights, punctuality: value } })}
          />
          <NumberField
            id="rating-satisfaction"
            label="وزن رضایت مشتری (۰ تا ۱)"
            value={settings.ratingWeights.satisfaction}
            range={PLATFORM_SETTINGS_LIMITS.ratingWeight}
            disabled={!canManage}
            onChange={(value) => patch({ ratingWeights: { ...settings.ratingWeights, satisfaction: value } })}
          />
          <NumberField
            id="rating-quality"
            label="وزن کیفیت کار (۰ تا ۱)"
            value={settings.ratingWeights.quality}
            range={PLATFORM_SETTINGS_LIMITS.ratingWeight}
            disabled={!canManage}
            onChange={(value) => patch({ ratingWeights: { ...settings.ratingWeights, quality: value } })}
          />
          <NumberField
            id="rating-threshold-excellent"
            label="آستانه «عالی» (از ۱۰۰)"
            value={settings.ratingStarThresholds.excellent}
            range={PLATFORM_SETTINGS_LIMITS.ratingThreshold}
            disabled={!canManage}
            onChange={(value) => patch({ ratingStarThresholds: { ...settings.ratingStarThresholds, excellent: value } })}
          />
          <NumberField
            id="rating-threshold-good"
            label="آستانه «خوب» (از ۱۰۰)"
            value={settings.ratingStarThresholds.good}
            range={PLATFORM_SETTINGS_LIMITS.ratingThreshold}
            disabled={!canManage}
            onChange={(value) => patch({ ratingStarThresholds: { ...settings.ratingStarThresholds, good: value } })}
          />
          <NumberField
            id="rating-threshold-fair"
            label="آستانه «قابل قبول» (از ۱۰۰)"
            value={settings.ratingStarThresholds.fair}
            range={PLATFORM_SETTINGS_LIMITS.ratingThreshold}
            disabled={!canManage}
            onChange={(value) => patch({ ratingStarThresholds: { ...settings.ratingStarThresholds, fair: value } })}
          />
          <NumberField
            id="rating-stars-max"
            label="ستاره بیشینه نمایشی"
            value={settings.ratingStarsMax}
            range={PLATFORM_SETTINGS_LIMITS.ratingStarsMax}
            disabled={!canManage}
            onChange={(value) => patch({ ratingStarsMax: value })}
          />
          <NumberField
            id="max-portfolio-items"
            label="حداکثر نمونه‌کار هر نصاب"
            value={settings.maxPortfolioItems}
            range={PLATFORM_SETTINGS_LIMITS.maxPortfolioItems}
            disabled={!canManage}
            onChange={(value) => patch({ maxPortfolioItems: value })}
            hint="سقف «نمونه‌کارهای من» در پنل نصاب از همین عدد خوانده می‌شود"
          />
        </div>
      </SettingsCard>

      {/* ── گارانتی نصب ── */}
      <SettingsCard title="گارانتی نصب (برای هر دسته شغلی)" live>
        <ToggleRow
          id="warranty-enabled"
          label="گارانتی نصب فعال باشد"
          checked={settings.warrantyEnabled}
          disabled={!canManage}
          onCheckedChange={(checked) => patch({ warrantyEnabled: checked })}
        />
        {settings.warrantyEnabled ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SPECIALTIES.map((specialty) => {
              const existing = settings.warrantyCategories.find((entry) => entry.categoryKey === specialty.key);
              return (
                <div key={specialty.key} className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
                  <p className="text-[12px] font-extrabold text-brand-navy">{specialty.label}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <Input
                      type="number"
                      inputMode="numeric"
                      dir="ltr"
                      aria-label={`گارانتی ${specialty.label} به ماه`}
                      className="h-9 w-20 text-[13px]"
                      disabled={!canManage}
                      value={existing?.months ?? 1}
                      onChange={(event) => {
                        const months = clampToRange(Number(event.target.value), PLATFORM_SETTINGS_LIMITS.warrantyMonths);
                        const next: WarrantyCategoryConfig[] = settings.warrantyCategories.filter(
                          (entry) => entry.categoryKey !== specialty.key,
                        );
                        next.push({ categoryKey: specialty.key, months, extraDays: existing?.extraDays ?? 0 });
                        patch({ warrantyCategories: next });
                      }}
                    />
                    <span className="text-[11px] text-slate-500">ماه</span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      dir="ltr"
                      aria-label={`گارانتی ${specialty.label} به روز`}
                      className="h-9 w-16 text-[13px]"
                      disabled={!canManage}
                      value={existing?.extraDays ?? 0}
                      onChange={(event) => {
                        const extraDays = clampToRange(Number(event.target.value), PLATFORM_SETTINGS_LIMITS.warrantyExtraDays);
                        const next: WarrantyCategoryConfig[] = settings.warrantyCategories.filter(
                          (entry) => entry.categoryKey !== specialty.key,
                        );
                        next.push({
                          categoryKey: specialty.key,
                          months: existing?.months ?? 1,
                          extraDays,
                        });
                        patch({ warrantyCategories: next });
                      }}
                    />
                    <span className="text-[11px] text-slate-500">روز</span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </SettingsCard>

      {/* ── زمان‌بندی‌ها ── */}
      <SettingsCard title="زمان‌بندی‌های عملیاتی" live>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <NumberField
            id="affiliated-hours"
            label="اولویت نصاب وابسته به فروشگاه (ساعت)"
            value={settings.affiliatedInstallerPriorityHours}
            range={PLATFORM_SETTINGS_LIMITS.hours}
            disabled={!canManage}
            onChange={(value) => patch({ affiliatedInstallerPriorityHours: value })}
            hint="اگر نصاب فروشگاه در این مهلت قبول نکند، سفارش برای نصاب‌های آزاد باز می‌شود"
          />
          <NumberField
            id="approval-hours"
            label="مهلت تأیید کار توسط مشتری (ساعت)"
            value={settings.customerApprovalDeadlineHours}
            range={PLATFORM_SETTINGS_LIMITS.hours}
            disabled={!canManage}
            onChange={(value) => patch({ customerApprovalDeadlineHours: value })}
            hint="پس از آپلود عکس پایان کار"
          />
          <NumberField
            id="settlement-hours"
            label="مهلت تسویه با نصاب (ساعت)"
            value={settings.settlementDeadlineHours}
            range={PLATFORM_SETTINGS_LIMITS.hours}
            disabled={!canManage}
            onChange={(value) => patch({ settlementDeadlineHours: value })}
          />
          <NumberField
            id="video-seconds"
            label="حداکثر ویدئوی بازدید تصویری (ثانیه)"
            value={settings.videoMaxSeconds}
            range={PLATFORM_SETTINGS_LIMITS.videoSeconds}
            disabled={!canManage}
            onChange={(value) => patch({ videoMaxSeconds: value })}
          />
        </div>
      </SettingsCard>

      {/* ── روش‌های قیمت‌گذاری ── */}
      {/* ── بیلد 015 — مدل قیمت‌گذاری و BNPL (موتور سفارش) ── */}
      <PricingEngineCard settings={settings} patch={patch} canManage={canManage} />

      {/* ── بیلد ۰۱۸ — چت امن با پلیس سانسور ── */}
      <SettingsCard title="چت امن — پلیس سانسور (بیلد ۰۱۸)" live>
        <div className="grid gap-4 sm:grid-cols-2">
          <ToggleRow
            id="chat-enabled"
            label="چت پلتفرم فعال باشد (خاموش کردن = بستن همه گفتگوها)"
            checked={settings.chat.chatEnabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patchChat({ chatEnabled: checked })}
          />
          <ToggleRow
            id="censor-enabled"
            label="پلیس سانسور: حذف شماره موبایل و آیدی شبکه‌های اجتماعی در پیام‌ها"
            checked={settings.chat.censorEnabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patchChat({ censorEnabled: checked })}
          />
          <ToggleRow
            id="unlock-on-escrow"
            label="با پرداخت امانی، سانسور گفتگو برداشته شود (چت آزاد)"
            checked={settings.chat.unlockOnEscrow}
            disabled={!canManage}
            onCheckedChange={(checked) => patchChat({ unlockOnEscrow: checked })}
          />
          <NumberField
            id="censor-warning-threshold"
            label="آستانه هشدار به کاربر (تعداد پیام سانسورشده)"
            value={settings.chat.censorWarningThreshold}
            range={PLATFORM_SETTINGS_LIMITS.censorWarningThreshold}
            disabled={!canManage}
            onChange={(value) => patchChat({ censorWarningThreshold: value })}
          />
          <NumberField
            id="chat-max-length"
            label="حداکثر طول هر پیام (کاراکتر)"
            value={settings.chat.maxMessageLength}
            range={PLATFORM_SETTINGS_LIMITS.chatMaxMessageLength}
            disabled={!canManage}
            onChange={(value) => patchChat({ maxMessageLength: value })}
          />
          <NumberField
            id="chat-max-attachment"
            label="حداکثر حجم پیوست عکس (کیلوبایت — فشرده‌ساز ۲۰۰KB)"
            value={settings.chat.maxAttachmentKb}
            range={PLATFORM_SETTINGS_LIMITS.chatMaxAttachmentKb}
            disabled={!canManage}
            onChange={(value) => patchChat({ maxAttachmentKb: value })}
          />
          <NumberField
            id="chat-poll-seconds"
            label="فاصله به‌روزرسانی زنده گفتگو (ثانیه)"
            value={settings.chat.pollIntervalSeconds}
            range={PLATFORM_SETTINGS_LIMITS.chatPollIntervalSeconds}
            disabled={!canManage}
            onChange={(value) => patchChat({ pollIntervalSeconds: value })}
          />
          <NumberField
            id="vanetbar-radius"
            label="شعاع پوشش خدمت وانت بار (کیلومتر)"
            value={settings.vanetbar.coverageRadiusKm}
            range={PLATFORM_SETTINGS_LIMITS.vanetbarCoverageRadiusKm}
            disabled={!canManage}
            onChange={(value) => patchVanetbar({ coverageRadiusKm: value })}
          />
        </div>
        <p className="mt-2 text-[11px] leading-5 text-slate-400">
          متن پس از سانسور ذخیره می‌شود — متن اصلی هرگز برای طرف مقابل قابل‌خواندن نیست؛ فقط پیش‌نمایش محدود در بخش «شکایات و تخلفات → پیام‌های سانسور شده» برای پایش تخلف می‌آید.
        </p>
      </SettingsCard>

      {/* ── بیلد ۰۱۹ — جستجو و کشف (FTS5) ── */}
      <SettingsCard title="جستجو و کشف (بیلد ۰۱۹)" live>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="search-max-page-size"
            label="سقف نتایج هر صفحه جستجو"
            value={settings.search.maxPageSize}
            range={PLATFORM_SETTINGS_LIMITS.searchMaxPageSize}
            disabled={!canManage}
            onChange={(value) => patchSearch({ maxPageSize: value })}
          />
          <NumberField
            id="search-featured-count"
            label="تعداد برگزیده‌های صفحه کشف (بدون کوئری)"
            value={settings.search.featuredCount}
            range={PLATFORM_SETTINGS_LIMITS.searchFeaturedCount}
            disabled={!canManage}
            onChange={(value) => patchSearch({ featuredCount: value })}
          />
          <NumberField
            id="search-log-retention"
            label="مدت نگهداری لاگ جستجو (روز)"
            value={settings.search.logRetentionDays}
            range={PLATFORM_SETTINGS_LIMITS.searchLogRetentionDays}
            disabled={!canManage}
            onChange={(value) => patchSearch({ logRetentionDays: value })}
          />
          <ToggleRow
            id="search-vanetbar-card"
            label="کارت ویژه «وانت بار دارم» در صفحه کشف نمایش داده شود"
            checked={settings.search.showVanetbarCard}
            disabled={!canManage}
            onCheckedChange={(checked) => patchSearch({ showVanetbarCard: checked })}
          />
          <ToggleRow
            id="search-empty-suggestion"
            label="پیشنهاد «شاید منظورتان این بود؟» در حالت بدون نتیجه (تطابق نرم FTS5)"
            checked={settings.search.emptyQuerySuggestion}
            disabled={!canManage}
            onCheckedChange={(checked) => patchSearch({ emptyQuerySuggestion: checked })}
          />
        </div>
        <p className="mt-2 text-[11px] leading-5 text-slate-400">
          موتور جستجو از سه جدول مجازی FTS5 (installer_search / shop_search / customer_post_search) با نرمال‌سازی فارسی استفاده می‌کند؛ رتبه‌بندی با bm25 و تطابق پیشوندی است.
        </p>

        {/* ── بیلد ۰۲۰ — وزن‌های سرچ یکپارچه (blending) ── */}
        <div className="mt-4 border-t border-slate-100 pt-4">
          <p className="mb-3 text-[12.5px] font-black text-brand-navy">
            وزن گروه‌ها در سرچ یکپارچه (بیلد ۰۲۰ — blending)
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberField
              id="blending-posts"
              label="وزن آگهی‌ها"
              value={settings.search.blendingWeights.posts}
              range={PLATFORM_SETTINGS_LIMITS.blendingWeight}
              step={0.1}
              disabled={!canManage}
              onChange={(value) => patchBlendingWeights({ posts: value })}
            />
            <NumberField
              id="blending-installers"
              label="وزن نصاب‌ها"
              value={settings.search.blendingWeights.installers}
              range={PLATFORM_SETTINGS_LIMITS.blendingWeight}
              step={0.1}
              disabled={!canManage}
              onChange={(value) => patchBlendingWeights({ installers: value })}
            />
            <NumberField
              id="blending-shops"
              label="وزن فروشگاه‌ها"
              value={settings.search.blendingWeights.shops}
              range={PLATFORM_SETTINGS_LIMITS.blendingWeight}
              step={0.1}
              disabled={!canManage}
              onChange={(value) => patchBlendingWeights({ shops: value })}
            />
          </div>
          <p className="mt-2 text-[11px] leading-5 text-slate-400">
            هر رتبه bm25 گروه به بازه ۰..۱ نرمال می‌شود (بهترین = ۱) و در وزن همان گروه ضرب می‌شود؛ ترتیب سکشن‌های «همه گروه‌ها» با نمره نهایی است.
          </p>
        </div>
      </SettingsCard>

      {/* ── بیلد ۰۲۰ — خانه مشتری و آگهی‌ها ── */}
      <SettingsCard title="خانه مشتری و آگهی‌ها (بیلد ۰۲۰)" live>
        <div className="grid gap-4 sm:grid-cols-2">
          <ToggleRow
            id="home-show-banners"
            label="اسلایدشو تبلیغات در خانه مشتری نمایش داده شود"
            checked={settings.customerHome.showBanners}
            disabled={!canManage}
            onCheckedChange={(checked) => patchCustomerHome({ showBanners: checked })}
          />
          <ToggleRow
            id="home-show-vanetbar"
            label="کارت نارنجی «🚚 وانت بار دارم» در خانه نمایش داده شود"
            checked={settings.customerHome.showVanetbar}
            disabled={!canManage}
            onCheckedChange={(checked) => patchCustomerHome({ showVanetbar: checked })}
          />
          <ToggleRow
            id="home-show-installers"
            label="سکشن «🏆 برترین نصاب‌ها» نمایش داده شود"
            checked={settings.customerHome.showFeaturedInstallers}
            disabled={!canManage}
            onCheckedChange={(checked) => patchCustomerHome({ showFeaturedInstallers: checked })}
          />
          <ToggleRow
            id="home-show-shops"
            label="سکشن «🏪 فروشگاه‌های منتخب» نمایش داده شود"
            checked={settings.customerHome.showFeaturedShops}
            disabled={!canManage}
            onCheckedChange={(checked) => patchCustomerHome({ showFeaturedShops: checked })}
          />
          <ToggleRow
            id="home-show-posts"
            label="سکشن «📢 آگهی‌های مشتریان» در خانه نمایش داده شود"
            checked={settings.customerHome.showRecentPosts}
            disabled={!canManage}
            onCheckedChange={(checked) => patchCustomerHome({ showRecentPosts: checked })}
          />
          <NumberField
            id="home-featured-count"
            label="تعداد آیتم هر سکشن خانه"
            value={settings.customerHome.featuredCount}
            range={PLATFORM_SETTINGS_LIMITS.customerHomeFeaturedCount}
            disabled={!canManage}
            onChange={(value) => patchCustomerHome({ featuredCount: value })}
          />
          <NumberField
            id="posts-max-active"
            label="حداکثر آگهی فعال همزمان هر مشتری"
            value={settings.customerPosts.maxActivePerCustomer}
            range={PLATFORM_SETTINGS_LIMITS.customerPostsMaxActive}
            disabled={!canManage}
            onChange={(value) => patchCustomerPosts({ maxActivePerCustomer: value })}
          />
          <NumberField
            id="posts-max-photos"
            label="حداکثر عکس هر آگهی"
            value={settings.customerPosts.maxPhotosPerPost}
            range={PLATFORM_SETTINGS_LIMITS.customerPostsMaxPhotos}
            disabled={!canManage}
            onChange={(value) => patchCustomerPosts({ maxPhotosPerPost: value })}
          />
          <ToggleRow
            id="posts-require-budget"
            label="ثبت بودجه در آگهی الزامی باشد"
            checked={settings.customerPosts.requireBudget}
            disabled={!canManage}
            onCheckedChange={(checked) => patchCustomerPosts({ requireBudget: checked })}
          />
        </div>
        <p className="mt-2 text-[11px] leading-5 text-slate-400">
          آگهی‌ها با تگ‌های رجیستری (شغل/دسته فروشگاه) ایندکس می‌شوند و پس از ثبت، اعلان NEW_CUSTOMER_POST به نصاب‌ها و فروشگاه‌های هم‌تگ می‌رود.
        </p>
      </SettingsCard>

      {/* ── بیلد ۰۲۰ — CRUD بنرهای اسلایدشو ── */}
      <BannerCrudCard disabled={!canManage} />

      {/* ── بیلد ۰۲۱ — آمار خودکار و اعلان‌ها ── */}
      <SettingsCard title="آمار و اعلان‌ها (بیلد ۰۲۱)" live>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="analytics-retention-days"
            label="مدت نگهداری رویدادهای Telemetry (روز)"
            value={settings.analytics.retentionDays}
            range={PLATFORM_SETTINGS_LIMITS.analyticsRetentionDays}
            disabled={!canManage}
            onChange={(value) => patchAnalytics({ retentionDays: value })}
          />
          <NumberField
            id="analytics-auto-refresh"
            label="فاصله به‌روزرسانی خودکار داشبورد (ثانیه)"
            value={settings.analytics.autoRefreshSeconds}
            range={PLATFORM_SETTINGS_LIMITS.analyticsAutoRefreshSeconds}
            disabled={!canManage}
            onChange={(value) => patchAnalytics({ autoRefreshSeconds: value })}
          />
          <NumberField
            id="broadcast-max-recipients"
            label="حداکثر مخاطب هر ارسال اعلان گروهی"
            value={settings.broadcast.maxRecipientsPerSend}
            range={PLATFORM_SETTINGS_LIMITS.broadcastMaxRecipients}
            disabled={!canManage}
            onChange={(value) => patchBroadcast({ maxRecipientsPerSend: value })}
          />
          <NumberField
            id="broadcast-max-image-kb"
            label="حداکثر حجم عکس اعلان (KB)"
            value={settings.broadcast.maxImageSizeKb}
            range={PLATFORM_SETTINGS_LIMITS.broadcastMaxImageSizeKb}
            disabled={!canManage}
            onChange={(value) => patchBroadcast({ maxImageSizeKb: value })}
          />
          <NumberField
            id="broadcast-confirm-over"
            label="تأیید دوگانه بالای این تعداد مخاطب"
            value={settings.broadcast.requireConfirmationOver}
            range={PLATFORM_SETTINGS_LIMITS.broadcastRequireConfirmationOver}
            disabled={!canManage}
            onChange={(value) => patchBroadcast({ requireConfirmationOver: value })}
          />
        </div>
        <p className="mt-2 text-[11px] leading-5 text-slate-400">
          پاک‌سازی خودکار رویدادهای قدیمی‌تر از «مدت نگهداری» هر ۲۴ ساعت (lazy) انجام می‌شود؛ DeviceInstallها برای آمار بلندمدت نگه داشته می‌شوند. اعلان گروهی با lazy cron ارسال می‌شود — بدون cron خارجی.
        </p>
      </SettingsCard>

      {/* ── بیلد ۰۲۲ — محصولات و بازار (بازار باسلامی) ── */}
      <SettingsCard title="🛍️ محصولات و بازار (بیلد ۰۲۲)" live>
        <p className="mb-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          همه سقف‌ها و قوانین بازار محصولات — هیچ عددی در کد هاردکد نیست و هر تغییر در Audit Log ثبت می‌شود.
          ورود عدد خارج از بازه مجاز خودکار به نزدیک‌ترین مرز clamp می‌شود.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <NumberField
            id="product-max-photos"
            label="حداکثر تعداد عکس هر محصول (۱ تا ۱۰)"
            value={settings.product.maxPhotosPerProduct}
            range={PLATFORM_SETTINGS_LIMITS.productMaxPhotosPerProduct}
            disabled={!canManage}
            onChange={(value) => patchProduct({ maxPhotosPerProduct: value })}
          />
          <NumberField
            id="product-photo-size"
            label="حداکثر حجم هر عکس (KB — ۵۰ تا ۵۰۰)"
            value={settings.product.maxPhotoSizeKb}
            range={PLATFORM_SETTINGS_LIMITS.productMaxPhotoSizeKb}
            disabled={!canManage}
            onChange={(value) => patchProduct({ maxPhotoSizeKb: value })}
          />
          <NumberField
            id="product-featured-max"
            label="سقف محصول ویژه هر فروشگاه (۰ تا ۵۰)"
            value={settings.product.featuredMaxPerShop}
            range={PLATFORM_SETTINGS_LIMITS.productFeaturedMaxPerShop}
            disabled={!canManage}
            onChange={(value) => patchProduct({ featuredMaxPerShop: value })}
          />
          <NumberField
            id="product-active-max"
            label="سقف محصول فعال هر فروشگاه (۱ تا ۵۰۰۰)"
            value={settings.product.maxActivePerShop}
            range={PLATFORM_SETTINGS_LIMITS.productMaxActivePerShop}
            disabled={!canManage}
            onChange={(value) => patchProduct({ maxActivePerShop: value })}
          />
          <NumberField
            id="product-low-stock"
            label="آستانه هشدار «موجودی کم» (۱ تا ۱۰۰)"
            value={settings.product.lowStockThreshold}
            range={PLATFORM_SETTINGS_LIMITS.productLowStockThreshold}
            disabled={!canManage}
            onChange={(value) => patchProduct({ lowStockThreshold: value })}
          />
          <NumberField
            id="product-max-discount"
            label="بیشترین درصد تخفیف مجاز (۱۰ تا ۱۰۰٪)"
            value={settings.product.maxDiscountPercent}
            range={PLATFORM_SETTINGS_LIMITS.productMaxDiscountPercent}
            disabled={!canManage}
            onChange={(value) => patchProduct({ maxDiscountPercent: value })}
            suffix="٪"
          />
          <NumberField
            id="product-delivery-window"
            label="مهلت ارسال فروشگاه (ساعت — ۱ تا ۷۲۰)"
            value={settings.product.deliveryWindowHours}
            range={PLATFORM_SETTINGS_LIMITS.productDeliveryWindowHours}
            disabled={!canManage}
            onChange={(value) => patchProduct({ deliveryWindowHours: value })}
          />
          <NumberField
            id="product-return-window"
            label="مهلت مرجوعی پس از تحویل (ساعت — ۱ تا ۷۲۰)"
            value={settings.product.returnWindowHours}
            range={PLATFORM_SETTINGS_LIMITS.productReturnWindowHours}
            disabled={!canManage}
            onChange={(value) => patchProduct({ returnWindowHours: value })}
          />
        </div>

        <h3 className="mb-2 mt-5 text-[12.5px] font-black text-brand-navy">🛒 سبد خرید</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField
            id="cart-max-quantity"
            label="حداکثر تعداد هر قلم (۱ تا ۱۰۰)"
            value={settings.cart.maxQuantityPerItem}
            range={PLATFORM_SETTINGS_LIMITS.cartMaxQuantityPerItem}
            disabled={!canManage}
            onChange={(value) => patchCart({ maxQuantityPerItem: value })}
          />
          <NumberField
            id="cart-max-items"
            label="حداکثر تعداد اقلام سبد (۱ تا ۲۰۰)"
            value={settings.cart.maxItems}
            range={PLATFORM_SETTINGS_LIMITS.cartMaxItems}
            disabled={!canManage}
            onChange={(value) => patchCart({ maxItems: value })}
          />
          <NumberField
            id="cart-expiry-days"
            label="انقضای اقلام سبد (روز — ۱ تا ۱۸۰)"
            value={settings.cart.expiryDays}
            range={PLATFORM_SETTINGS_LIMITS.cartExpiryDays}
            disabled={!canManage}
            onChange={(value) => patchCart({ expiryDays: value })}
          />
        </div>

        <h3 className="mb-2 mt-5 text-[12.5px] font-black text-brand-navy">🚚 ارسال مرسوله</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="shipping-default-cost"
            label="هزینه پیش‌فرض ارسال هر سفارش (تومان)"
            value={settings.shipping.defaultCost}
            range={PLATFORM_SETTINGS_LIMITS.shippingDefaultCost}
            disabled={!canManage}
            onChange={(value) => patchShipping({ defaultCost: value })}
            suffix="تومان"
          />
          <NumberField
            id="shipping-free-min-spend"
            label="حد ارسال رایگان — بالای این مبلغ سبد (تومان)"
            value={settings.shipping.freeMinSpend}
            range={PLATFORM_SETTINGS_LIMITS.shippingFreeMinSpend}
            disabled={!canManage}
            onChange={(value) => patchShipping({ freeMinSpend: value })}
            suffix="تومان"
          />
        </div>

        <h3 className="mb-2 mt-5 text-[12.5px] font-black text-brand-navy">💰 مدل درآمد پلتفرم از فروشگاه‌ها</h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="shop-revenue-mode">مدل درآمد</Label>
            <select
              id="shop-revenue-mode"
              value={settings.shopRevenueModel.mode}
              disabled={!canManage}
              onChange={(event) => patchShopRevenueModel({ mode: event.target.value as ShopRevenueModelMode })}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              <option value="PRODUCT_COMMISSION">درصدی از فروش محصولات</option>
              <option value="FREE">رایگان (بدون کارمزد)</option>
              <option value="SUBSCRIPTION">اشتراک ماهانه</option>
            </select>
            <p className="mt-1 text-[10px] leading-4 text-slate-400">
              پیش‌فرض: درصدی از فروش — snapshot درصد در لحظه تسویه هر سفارش محصول ثبت می‌شود.
            </p>
          </div>
          {settings.shopRevenueModel.mode === "PRODUCT_COMMISSION" ? (
            <NumberField
              id="shop-revenue-percent"
              label="درصد کارمزد از هر فروش (۰ تا ۵۰٪)"
              value={settings.shopRevenueModel.percent}
              range={PLATFORM_SETTINGS_LIMITS.shopRevenuePercent}
              disabled={!canManage}
              onChange={(value) => patchShopRevenueModel({ percent: value })}
              suffix="٪"
            />
          ) : null}
          {settings.shopRevenueModel.mode === "SUBSCRIPTION" ? (
            <NumberField
              id="shop-revenue-fixed"
              label="کارمزد ثابت هر سفارش محصول (تومان)"
              value={settings.shopRevenueModel.fixedAmount}
              range={PLATFORM_SETTINGS_LIMITS.fixedAmount}
              disabled={!canManage}
              onChange={(value) => patchShopRevenueModel({ fixedAmount: value })}
              suffix="تومان"
            />
          ) : null}
        </div>
      </SettingsCard>

      {/* ── بیلد 024 — فروشگاه و انبار (انبار اختیاری) ── */}
      <SettingsCard title="🏪 فروشگاه و انبار (بیلد ۰۲۴)" live>
        <p className="mb-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          قانون طلایی: ویترین، سبد خرید و فروش آنلاین برای همهٔ فروشگاه‌ها یکسان است — انبار ابزار اختیاری پشت‌صحنه است.
          خاموش‌کردن کلید سراسری داده‌های انبار را پاک نمی‌کند؛ فقط انبار را پنهان و خرید را بدون محدودیت می‌کند.
        </p>
        <div className="space-y-2">
          <ToggleRow
            id="shop-inventory-enabled"
            label="انبار فروشگاه‌ها فعال باشد (کلید سراسری)"
            checked={settings.shopInventory.enabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patchShopInventory({ enabled: checked })}
          />
          <ToggleRow
            id="shop-inventory-default-shop"
            label="انبار فروشگاه‌های جدید به‌صورت پیش‌فرض روشن باشد"
            checked={settings.shopInventory.defaultShopInventoryEnabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patchShopInventory({ defaultShopInventoryEnabled: checked })}
          />
          <ToggleRow
            id="shop-inventory-default-track"
            label="محصولات جدید فروشگاه انباردار به‌صورت پیش‌فرض ردیابی شوند"
            checked={settings.shopInventory.defaultTrackStock}
            disabled={!canManage}
            onCheckedChange={(checked) => patchShopInventory({ defaultTrackStock: checked })}
          />
          <ToggleRow
            id="shop-inventory-low-count"
            label="نمایش «تنها X عدد باقی مانده» به مشتری"
            checked={settings.shopInventory.showLowStockCount}
            disabled={!canManage}
            onCheckedChange={(checked) => patchShopInventory({ showLowStockCount: checked })}
          />
          <ToggleRow
            id="shop-inventory-reservation"
            label="رزرو موجودی هنگام چک‌اوت (ضد فروش بیش از موجودی)"
            checked={settings.shopInventory.reservationEnabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patchShopInventory({ reservationEnabled: checked })}
          />
          <ToggleRow
            id="shop-inventory-restock-cancel"
            label="بازگشت موجودی هنگام لغو سفارش پرداخت‌شده"
            checked={settings.shopInventory.restockOnCancel}
            disabled={!canManage}
            onCheckedChange={(checked) => patchShopInventory({ restockOnCancel: checked })}
          />
          <ToggleRow
            id="shop-inventory-restock-return"
            label="بازگشت موجودی هنگام تأیید مرجوعی توسط ادمین"
            checked={settings.shopInventory.restockOnApprovedReturn}
            disabled={!canManage}
            onCheckedChange={(checked) => patchShopInventory({ restockOnApprovedReturn: checked })}
          />
          <ToggleRow
            id="shop-inventory-negative"
            label="اجازه موجودی منفی در اصلاح دستی (پیش‌فرض خاموش)"
            checked={settings.shopInventory.allowNegativeStock}
            disabled={!canManage}
            onCheckedChange={(checked) => patchShopInventory({ allowNegativeStock: checked })}
          />
        </div>
        <h3 className="mb-2 mt-5 text-[12.5px] font-black text-brand-navy">⚙️ آستانه‌ها و زمان‌ها</h3>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <NumberField
            id="shop-inventory-default-threshold"
            label="آستانه پیش‌فرض هشدار کم‌موجودی (۱ تا ۵۰۰)"
            value={settings.shopInventory.defaultLowStockThreshold}
            range={PLATFORM_SETTINGS_LIMITS.shopInventoryDefaultLowStockThreshold}
            disabled={!canManage}
            onChange={(value) => patchShopInventory({ defaultLowStockThreshold: value })}
          />
          <NumberField
            id="shop-inventory-reservation-expiry"
            label="عمر رزرو تا انقضا (دقیقه — ۵ تا ۱۴۴۰)"
            value={settings.shopInventory.reservationExpiryMinutes}
            range={PLATFORM_SETTINGS_LIMITS.shopInventoryReservationExpiryMinutes}
            disabled={!canManage}
            onChange={(value) => patchShopInventory({ reservationExpiryMinutes: value })}
          />
          <NumberField
            id="shop-inventory-alert-throttle"
            label="فاصله حداقلی هشدار LOW_STOCK (ساعت — ۱ تا ۱۶۸)"
            value={settings.shopInventory.lowStockAlertThrottleHours}
            range={PLATFORM_SETTINGS_LIMITS.shopInventoryLowStockAlertThrottleHours}
            disabled={!canManage}
            onChange={(value) => patchShopInventory({ lowStockAlertThrottleHours: value })}
          />
          <NumberField
            id="shop-inventory-bulk-max"
            label="سقف اقلام ورود گروهی (۱ تا ۲۰۰۰)"
            value={settings.shopInventory.bulkAdjustMaxItems}
            range={PLATFORM_SETTINGS_LIMITS.shopInventoryBulkAdjustMaxItems}
            disabled={!canManage}
            onChange={(value) => patchShopInventory({ bulkAdjustMaxItems: value })}
          />
          <NumberField
            id="shop-inventory-retention"
            label="نگه‌داری حرکات کاردکس (روز — ۰ = نامحدود)"
            value={settings.shopInventory.movementRetentionDays}
            range={PLATFORM_SETTINGS_LIMITS.shopInventoryMovementRetentionDays}
            disabled={!canManage}
            onChange={(value) => patchShopInventory({ movementRetentionDays: value })}
          />
          <div>
            <Label htmlFor="shop-inventory-oob">رفتار کالای ناموجود در ویترین</Label>
            <select
              id="shop-inventory-oob"
              value={settings.shopInventory.outOfStockBehavior}
              disabled={!canManage}
              onChange={(event) => patchShopInventory({ outOfStockBehavior: event.target.value as "SHOW_BADGE" | "HIDE_FROM_SHOWCASE" })}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              <option value="SHOW_BADGE">نمایش بج «ناموجود» (پیش‌فرض)</option>
              <option value="HIDE_FROM_SHOWCASE">حذف از ویترین/جستجو (لینک مستقیم باز می‌ماند)</option>
            </select>
            <p className="mt-1 text-[10px] leading-4 text-slate-400">حذف از لیست عمومی — لینک مستقیم با پیام «ناموجود» باز می‌شود (نه ۴۰۴).</p>
          </div>
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          وضعیت مهاجرت انبار از فیلد قدیمی بیلد ۰۲۲: {settings.shopInventory.inventoryMigrationDone ? "✅ انجام شده (idempotent)" : "⏳ در اولین اجرای reconcile انجام می‌شود"}
        </p>
      </SettingsCard>

      {/* ── بیلد 025 — امتیازدهی چندمعیاره ── */}
      <SettingsCard title="⭐ امتیازدهی چندمعیاره (بیلد ۰۲۵)" live>
        <p className="mb-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          فقط مشتری و فقط برای سفارش تکمیل‌شده با تسویه امانی؛ یک امتیاز به‌ازای هر سفارش.
          معیارها از رجیستری مشترک خوانده می‌شوند؛ وزن هر معیار در میانگین وزنی (نرمال‌سازی خودکار) اثر می‌کند.
        </p>
        <div className="space-y-2">
          <ToggleRow
            id="rating-enabled"
            label="امتیازدهی فعال باشد (کلید سراسری)"
            checked={settings.rating.enabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patchRating({ enabled: checked })}
          />
          <ToggleRow
            id="rating-anonymous"
            label="اجازه امتیاز ناشناس — نام مشتری در خروجی عمومی نمی‌آید"
            checked={settings.rating.isAnonymousAllowed}
            disabled={!canManage}
            onCheckedChange={(checked) => patchRating({ isAnonymousAllowed: checked })}
          />
        </div>
        <h3 className="mb-2 mt-5 text-[12.5px] font-black text-brand-navy">⚙️ پنجره‌ها و سقف‌ها</h3>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <NumberField
            id="rating-submit-window"
            label="پنجره ثبت امتیاز پس از تکمیل سفارش (روز)"
            value={settings.rating.submitWindowDays}
            range={PLATFORM_SETTINGS_LIMITS.ratingSubmitWindowDays}
            disabled={!canManage}
            onChange={(value) => patchRating({ submitWindowDays: value })}
          />
          <NumberField
            id="rating-edit-window"
            label="پنجره ویرایش امتیاز توسط مشتری (ساعت)"
            value={settings.rating.editWindowHours}
            range={PLATFORM_SETTINGS_LIMITS.ratingEditWindowHours}
            disabled={!canManage}
            onChange={(value) => patchRating({ editWindowHours: value })}
          />
          <NumberField
            id="rating-reply-window"
            label="پنجره پاسخ نصاب/فروشگاه (روز — فقط یک‌بار)"
            value={settings.rating.replyWindowDays}
            range={PLATFORM_SETTINGS_LIMITS.ratingReplyWindowDays}
            disabled={!canManage}
            onChange={(value) => patchRating({ replyWindowDays: value })}
          />
          <NumberField
            id="rating-comment-max"
            label="حداکثر طول نظر متنی (کاراکتر)"
            value={settings.rating.commentMaxLength}
            range={PLATFORM_SETTINGS_LIMITS.ratingCommentMaxLength}
            disabled={!canManage}
            onChange={(value) => patchRating({ commentMaxLength: value })}
          />
          <NumberField
            id="rating-min-display"
            label="حداقل تعداد امتیاز برای نمایش عمومی — کمتر: «امتیاز کافی ثبت نشده»"
            value={settings.rating.minRatingsToDisplay}
            range={PLATFORM_SETTINGS_LIMITS.ratingMinRatingsToDisplay}
            disabled={!canManage}
            onChange={(value) => patchRating({ minRatingsToDisplay: value })}
          />
          <NumberField
            id="rating-reminder"
            label="یادآوری یک‌بار امتیازدهی، X روز پس از تکمیل (۰ = بدون یادآوری)"
            value={settings.rating.reminderAfterDays}
            range={PLATFORM_SETTINGS_LIMITS.ratingReminderAfterDays}
            disabled={!canManage}
            onChange={(value) => patchRating({ reminderAfterDays: value })}
          />
        </div>
        <h3 className="mb-2 mt-5 text-[12.5px] font-black text-brand-navy">⚖️ وزن هر معیار در میانگین وزنی (نرمال‌سازی خودکار)</h3>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Object.entries(settings.rating.criteriaWeights).map(([code, value]) => (
            <NumberField
              key={code}
              id={`rating-weight-${code}`}
              label={`وزن معیار «${code}» (۰ = بی‌اثر)`}
              value={value}
              range={PLATFORM_SETTINGS_LIMITS.ratingCriteriaWeight}
              disabled={!canManage}
              onChange={(updated) => patchRating({ criteriaWeights: { ...settings.rating.criteriaWeights, [code]: updated } })}
            />
          ))}
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          پس از تغییر وزن‌ها، دکمه «بازمحاسبه تجمیعی» در بخش امتیازهای کاربران را بزنید تا میانگین همه اهداف بازمحاسبه شود.
        </p>
      </SettingsCard>

      {/* ── بیلد 025 — شکایات و داوری ── */}
      <SettingsCard title="🛡️ شکایات و داوری (بیلد ۰۲۵)" live>
        <p className="mb-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          هر طرف سفارش می‌تواند شکایت باز کند؛ SLA از اولویت و جدول ساعت‌ها محاسبه و با sweep کسری چک می‌شود (بدون cron).
          اقدام مالی بالای سقف تأیید دوم نیاز دارد و همه در تراکنش + دفتر کیف پول ثبت می‌شود.
        </p>
        <div className="space-y-2">
          <ToggleRow
            id="complaints-enabled"
            label="ثبت شکایت فعال باشد (کلید سراسری)"
            checked={settings.complaints.enabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patchComplaints({ enabled: checked })}
          />
          <ToggleRow
            id="complaints-freeze"
            label="قفل امانی سفارش تا حل شکایت (پیش‌فرض روشن) — تأیید خودکار متوقف می‌شود"
            checked={settings.complaints.freezeEscrowOnOpen}
            disabled={!canManage}
            onCheckedChange={(checked) => patchComplaints({ freezeEscrowOnOpen: checked })}
          />
          <ToggleRow
            id="complaints-negative"
            label="اجازه ثبت بدهی منفی وقتی موجودی طرف مقابل کافی نیست (پیش‌فرض خاموش)"
            checked={settings.complaints.allowNegativeRecovery}
            disabled={!canManage}
            onCheckedChange={(checked) => patchComplaints({ allowNegativeRecovery: checked })}
          />
        </div>
        <h3 className="mb-2 mt-5 text-[12.5px] font-black text-brand-navy">⚙️ سقف‌ها، SLA و اقدام مالی</h3>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <NumberField
            id="complaints-max-open"
            label="سقف شکایت باز هم‌زمان هر کاربر"
            value={settings.complaints.maxOpenPerUser}
            range={PLATFORM_SETTINGS_LIMITS.complaintsMaxOpenPerUser}
            disabled={!canManage}
            onChange={(value) => patchComplaints({ maxOpenPerUser: value })}
          />
          <NumberField
            id="complaints-sla-low"
            label="SLA اولویت کم (ساعت)"
            value={settings.complaints.slaHours.LOW}
            range={PLATFORM_SETTINGS_LIMITS.complaintsSlaHours}
            disabled={!canManage}
            onChange={(value) => patchComplaints({ slaHours: { ...settings.complaints.slaHours, LOW: value } })}
          />
          <NumberField
            id="complaints-sla-normal"
            label="SLA اولویت معمولی (ساعت)"
            value={settings.complaints.slaHours.NORMAL}
            range={PLATFORM_SETTINGS_LIMITS.complaintsSlaHours}
            disabled={!canManage}
            onChange={(value) => patchComplaints({ slaHours: { ...settings.complaints.slaHours, NORMAL: value } })}
          />
          <NumberField
            id="complaints-sla-high"
            label="SLA اولویت بالا (ساعت)"
            value={settings.complaints.slaHours.HIGH}
            range={PLATFORM_SETTINGS_LIMITS.complaintsSlaHours}
            disabled={!canManage}
            onChange={(value) => patchComplaints({ slaHours: { ...settings.complaints.slaHours, HIGH: value } })}
          />
          <NumberField
            id="complaints-sla-urgent"
            label="SLA اولویت فوری (ساعت)"
            value={settings.complaints.slaHours.URGENT}
            range={PLATFORM_SETTINGS_LIMITS.complaintsSlaHours}
            disabled={!canManage}
            onChange={(value) => patchComplaints({ slaHours: { ...settings.complaints.slaHours, URGENT: value } })}
          />
          <NumberField
            id="complaints-dual-approval"
            label="سقف تأیید دوم اقدام مالی (تومان)"
            value={settings.complaints.dualApprovalAmount}
            range={PLATFORM_SETTINGS_LIMITS.complaintsDualApprovalAmount}
            disabled={!canManage}
            onChange={(value) => patchComplaints({ dualApprovalAmount: value })}
          />
          <NumberField
            id="complaints-penalty-visibility"
            label="مدت نمایش برچسب هشدار پس از جریمه (روز)"
            value={settings.complaints.penaltyVisibilityDays}
            range={PLATFORM_SETTINGS_LIMITS.complaintsPenaltyVisibilityDays}
            disabled={!canManage}
            onChange={(value) => patchComplaints({ penaltyVisibilityDays: value })}
          />
          <NumberField
            id="complaints-attachment-max"
            label="حداکثر پیوست هر پرونده"
            value={settings.complaints.attachmentMaxCount}
            range={PLATFORM_SETTINGS_LIMITS.complaintsAttachmentMaxCount}
            disabled={!canManage}
            onChange={(value) => patchComplaints({ attachmentMaxCount: value })}
          />
          <NumberField
            id="complaints-message-max"
            label="حداکثر طول هر پیام گفتگو (کاراکتر)"
            value={settings.complaints.messageMaxLength}
            range={PLATFORM_SETTINGS_LIMITS.complaintsMessageMaxLength}
            disabled={!canManage}
            onChange={(value) => patchComplaints({ messageMaxLength: value })}
          />
          <div>
            <Label htmlFor="complaints-penalty-recipient">مقصد جریمه</Label>
            <select
              id="complaints-penalty-recipient"
              value={settings.complaints.penaltyRecipient}
              disabled={!canManage}
              onChange={(event) => patchComplaints({ penaltyRecipient: event.target.value as "CUSTOMER" | "PLATFORM" })}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              <option value="CUSTOMER">واریز به کیف پول مشتری (پیش‌فرض)</option>
              <option value="PLATFORM">واریز به پلتفرم</option>
            </select>
          </div>
        </div>
      </SettingsCard>

      {/* ── بیلد 025 — گزارش‌های جامع ── */}
      <SettingsCard title="📊 گزارش‌های جامع (بیلد ۰۲۵)" live>
        <p className="mb-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          سقف بازه «همه دوره»، سقف سطرهای خروجی CSV (با UTF-8 BOM و سرستون فارسی) و نگه‌داری داده گزارش — همه پویا.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <NumberField
            id="reports-max-range"
            label="سقف بازه «همه دوره» به روز"
            value={settings.reports.maxRangeDays}
            range={PLATFORM_SETTINGS_LIMITS.reportsMaxRangeDays}
            disabled={!canManage}
            onChange={(value) => patchReports({ maxRangeDays: value })}
          />
          <NumberField
            id="reports-max-rows"
            label="سقف سطرهای خروجی CSV"
            value={settings.reports.maxExportRows}
            range={PLATFORM_SETTINGS_LIMITS.reportsMaxExportRows}
            disabled={!canManage}
            onChange={(value) => patchReports({ maxExportRows: value })}
          />
          <NumberField
            id="reports-retention"
            label="نگه‌داری داده گزارش (روز — ۰ = نامحدود)"
            value={settings.reports.retentionDays}
            range={PLATFORM_SETTINGS_LIMITS.reportsRetentionDays}
            disabled={!canManage}
            onChange={(value) => patchReports({ retentionDays: value })}
          />
          <div>
            <Label htmlFor="reports-default-range">بازه پیش‌فرض گزارش‌ها</Label>
            <select
              id="reports-default-range"
              value={settings.reports.defaultRange}
              disabled={!canManage}
              onChange={(event) => patchReports({ defaultRange: event.target.value as PlatformSettings["reports"]["defaultRange"] })}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              <option value="7d">۷ روز اخیر</option>
              <option value="30d">۳۰ روز اخیر</option>
              <option value="90d">۹۰ روز اخیر</option>
              <option value="all">همه دوره</option>
            </select>
          </div>
        </div>
      </SettingsCard>
      <SearchInfraCard disabled={!canManage} onChanged={() => void fetchAdminSettings().then((data) => setSettings(data.settings))} />

      {/* ── بیلد 016 — قانون ۲ ساعته اولویت فروشگاه ── */}
      <SettingsCard title="سفارش و اولویت فروشگاه (قانون ۲ ساعته — بیلد 016)" live>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="shop-priority-minutes"
            label="پنجره اولویت فروشگاه (دقیقه)"
            value={settings.orderPriority.shopPriorityMinutes}
            range={PLATFORM_SETTINGS_LIMITS.shopPriorityMinutes}
            disabled={!canManage}
            onChange={(value) => patch({ orderPriority: { ...settings.orderPriority, shopPriorityMinutes: value } })}
          />
          <ToggleRow
            id="customer-override-priority"
            label="مشتری بتواند در پنجره اولویت، پیشنهاد نصاب غیروابسته را هم بپذیرد"
            checked={settings.orderPriority.customerCanOverridePriority}
            disabled={!canManage}
            onCheckedChange={(checked) => patch({ orderPriority: { ...settings.orderPriority, customerCanOverridePriority: checked } })}
          />
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          اگر سفارش مشتری از طریق فروشگاه معرفی ثبت شود، در این پنجره فقط نصاب‌های منتخب همان فروشگاه آن را می‌بینند و می‌پذیرند؛
          پس از پایان پنجره، سفارش خودکار برای همه نصاب‌های شهر آزاد می‌شود (رویداد PRIORITY_EXPIRED در تایم‌لاین ثبت می‌شود).
        </p>
      </SettingsCard>

      {/* ── بیلد 016 — پیشنهاد قیمت جایگزین ── */}
      <SettingsCard title="پیشنهاد قیمت جایگزین (Counter-Offer — بیلد 016)" live>
        <div className="grid gap-4 sm:grid-cols-2">
          <ToggleRow
            id="proposal-enabled"
            label="موتور پیشنهاد قیمت برای سفارش‌های بازدید تصویری"
            checked={settings.proposal.enabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patch({ proposal: { ...settings.proposal, enabled: checked } })}
          />
          <NumberField
            id="proposal-max-active"
            label="حداکثر پیشنهاد فعال روی هر سفارش"
            value={settings.proposal.maxActivePerOrder}
            range={PLATFORM_SETTINGS_LIMITS.proposalMaxActivePerOrder}
            disabled={!canManage}
            onChange={(value) => patch({ proposal: { ...settings.proposal, maxActivePerOrder: value } })}
          />
          <NumberField
            id="proposal-validity"
            label="مدت اعتبار هر پیشنهاد (ساعت)"
            value={settings.proposal.validityHours}
            range={PLATFORM_SETTINGS_LIMITS.proposalValidityHours}
            disabled={!canManage}
            onChange={(value) => patch({ proposal: { ...settings.proposal, validityHours: value } })}
          />
          <NumberField
            id="proposal-spread"
            label="حداقل اختلاف قیمت نسبت به پایین‌ترین پیشنهاد (٪ — ضد قیمت‌شکنی)"
            value={settings.proposal.minAmountSpreadPercent}
            range={PLATFORM_SETTINGS_LIMITS.proposalMinAmountSpreadPercent}
            disabled={!canManage}
            onChange={(value) => patch({ proposal: { ...settings.proposal, minAmountSpreadPercent: value } })}
          />
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          هر نصاب فقط یک پیشنهاد فعال روی هر سفارش دارد و تا انتخاب مشتری می‌تواند آن را پس بگیرد. پیام معرفی هر پیشنهاد با
          پلیس ضد تبانی فیلتر می‌شود (شماره تلفن و آیدی شبکه‌های اجتماعی ممنوع است).
        </p>
      </SettingsCard>

      {/* ── بیلد 016 — تقویم ظرفیت ── */}
      <SettingsCard title="تقویم ظرفیت نصاب (بیلد 016)" live>
        <div className="grid gap-4 sm:grid-cols-3">
          <NumberField
            id="availability-max-per-day"
            label="حداکثر شیفت در هر روز"
            value={settings.availability.maxSlotsPerDay}
            range={PLATFORM_SETTINGS_LIMITS.maxSlotsPerDay}
            disabled={!canManage}
            onChange={(value) => patch({ availability: { ...settings.availability, maxSlotsPerDay: value } })}
          />
          <NumberField
            id="availability-duration"
            label="مدت هر شیفت (دقیقه)"
            value={settings.availability.slotDurationMinutes}
            range={PLATFORM_SETTINGS_LIMITS.slotDurationMinutes}
            disabled={!canManage}
            onChange={(value) => patch({ availability: { ...settings.availability, slotDurationMinutes: value } })}
          />
          <NumberField
            id="availability-advance"
            label="حداکثر روزهای قابل تعریف شیفت در آینده"
            value={settings.availability.advanceBookingDays}
            range={PLATFORM_SETTINGS_LIMITS.advanceBookingDays}
            disabled={!canManage}
            onChange={(value) => patch({ availability: { ...settings.availability, advanceBookingDays: value } })}
          />
        </div>
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          هر قبول سفارش یا پیشنهاد قیمت باید به یک شیفت آزاد تقویم نصاب گره بخورد؛ شیفت رزروشده تا لغو سفارش قابل حذف نیست.
        </p>
      </SettingsCard>

      {/* ── شهرها ── */}
      <SettingsCard title="شهرهای فعال پلتفرم" live>
        <p className="mb-3 text-[11px] leading-5 text-slate-500">
          پلتفرم به هیچ شهری هاردکد نشده است؛ شهر شروع کسب‌وکار شما (با محوریت انبار مرکزی دکوراسیون) را همین‌جا
          تعریف کنید. ثبت‌نام فقط در شهرهای فعال این لیست امکان‌پذیر است.
        </p>
        <div className="flex flex-wrap gap-2">
          {settings.cities.map((city) => (
            <span
              key={city}
              className="flex items-center gap-1.5 rounded-full border border-brand-teal/30 bg-brand-teal-light px-3 py-1 text-[12px] font-bold text-brand-teal"
            >
              {city}
              {canManage ? (
                <button
                  type="button"
                  aria-label={`حذف شهر ${city}`}
                  onClick={() => patch({ cities: settings.cities.filter((entry) => entry !== city) })}
                  className="text-brand-teal/70 transition-colors hover:text-rose-600"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </span>
          ))}
        </div>
        {canManage ? (
          <div className="mt-3 flex max-w-sm gap-2">
            <Input
              value={newCity}
              onChange={(event) => setNewCity(event.target.value)}
              placeholder="نام شهر جدید"
              aria-label="نام شهر جدید"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const city = newCity.trim();
                if (!city) return;
                if (settings.cities.includes(city)) {
                  toast.info("این شهر قبلاً اضافه شده است");
                  return;
                }
                patch({ cities: [...settings.cities, city] });
                setNewCity("");
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              افزودن
            </Button>
          </div>
        ) : null}
      </SettingsCard>

      {/* ── بیلد 017 — درگاه پرداخت ── */}
      <PaymentGatewayCard settings={settings} patch={patch} canManage={canManage} />

      {/* ── بیلد 023 — تسویه شبا با تأیید ادمین ── */}
      <WithdrawalSettingsCard settings={settings} patch={patch} canManage={canManage} />

      {/* ── بیلد 023 — لینک معرف ۳۰ روزه فروشگاه ── */}
      <ReferralSettingsCard settings={settings} patch={patch} canManage={canManage} />

      {/* ── بیلد 017 — پرداخت امانی و گارانتی ── */}
      <EscrowWarrantyCard settings={settings} patch={patch} canManage={canManage} />

      {/* ── ذخیره ── */}
      {canManage ? (
        <div className="sticky bottom-4 z-20 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
          <Button type="button" className="w-full sm:w-auto" onClick={() => void handleSave()} disabled={saving}>
            <Save className="size-4" aria-hidden="true" />
            {saving ? "در حال ذخیره..." : "ذخیره تنظیمات"}
          </Button>
        </div>
      ) : (
        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs font-bold text-amber-900">
          نقش شما مجوز «تغییر تنظیمات» را ندارد — فیلدها فقط-خواندنی نمایش داده می‌شوند (کنترل سمت سرور نیز فعال است).
        </div>
      )}

      {/* ── ماتریس RBAC ── */}
      <RbacMatrix currentRole={role} />
    </div>
  );
}

/* ── اجزای کمکی ── */

/**
 * بیلد 017 — کارت «درگاه پرداخت»: سندباکس پیش‌فرض؛ در LIVE بدون merchantId
 * غیرفعال با پیام «پیکربندی نشده». دکمه تست درگاه نتیجه واقعی resolveGateway را می‌سنجد.
 */
function PaymentGatewayCard({
  settings,
  patch,
  canManage,
}: {
  settings: PlatformSettings;
  patch: (update: Partial<PlatformSettings>) => void;
  canManage: boolean;
}) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<PaymentTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  /* بیلد 023 — نمایش/مخفی merchantId + تست اتصال واقعی زرین‌پال */
  const [showMerchant, setShowMerchant] = useState(false);
  const [zpTesting, setZpTesting] = useState(false);
  const [zpResult, setZpResult] = useState<{ ok: boolean; message: string; sandbox: boolean; mode: string } | null>(null);
  const [zpError, setZpError] = useState<string | null>(null);

  const liveConfigured = settings.payment.merchantId.trim().length > 0;

  function patchPayment(update: Partial<PlatformSettings["payment"]>) {
    patch({ payment: { ...settings.payment, ...update } });
  }

  async function handleTest() {
    setTesting(true);
    setTestResult(null);
    setTestError(null);
    try {
      setTestResult(await runAdminPaymentTest());
    } catch (error) {
      setTestError(error instanceof Error ? error.message : "خطا در تست درگاه");
    } finally {
      setTesting(false);
    }
  }

  /* بیلد 023 — تست اتصال زرین‌پال: درخواست ۱۰٬۰۰۰ تومانی dummy بدون نهایی‌سازی */
  async function handleZarinpalTest() {
    setZpTesting(true);
    setZpResult(null);
    setZpError(null);
    try {
      setZpResult(await testZarinpalConnection());
    } catch (error) {
      setZpError(error instanceof Error ? error.message : "خطا در تست اتصال زرین‌پال");
    } finally {
      setZpTesting(false);
    }
  }

  return (
    <SettingsCard title="درگاه پرداخت (بیلد 017)" live>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="payment-mode">حالت درگاه</Label>
          <select
            id="payment-mode"
            value={settings.payment.mode}
            disabled={!canManage}
            onChange={(event) => patchPayment({ mode: event.target.value === "LIVE" ? "LIVE" : "SANDBOX" })}
            className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
          >
            <option value="SANDBOX">سندباکس (محیط آزمایشی)</option>
            <option value="LIVE" disabled={!liveConfigured}>
              LIVE — واقعی{liveConfigured ? "" : " (پیکربندی نشده)"}
            </option>
          </select>
          {!liveConfigured ? (
            <p className="mt-1 text-[10.5px] leading-4 text-amber-700">
              سوییچ LIVE بدون merchantId غیرفعال است — «پیکربندی نشده».
            </p>
          ) : null}
        </div>
        <div>
          <Label htmlFor="payment-gateway">درگاه</Label>
          <select
            id="payment-gateway"
            value={settings.payment.gateway}
            disabled={!canManage}
            onChange={(event) => patchPayment({ gateway: event.target.value as PlatformSettings["payment"]["gateway"] })}
            className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
          >
            <option value="SANDBOX">سندباکس</option>
            <option value="ZARINPAL">زارین‌پال</option>
            <option value="IDPAY">آیدی‌پی</option>
            <option value="NEXTPAY">نکست‌پی</option>
          </select>
        </div>
        <div>
          <Label htmlFor="payment-merchant">merchantId (کد پذیرندگی درگاه)</Label>
          <div className="relative mt-1.5">
            <Input
              id="payment-merchant"
              dir="ltr"
              type={showMerchant ? "text" : "password"}
              value={settings.payment.merchantId}
              disabled={!canManage}
              onChange={(event) => patchPayment({ merchantId: event.target.value })}
              className="pl-10 text-[13px]"
              placeholder="مثلاً 63c4...zarinpal-merchant"
            />
            <button
              type="button"
              onClick={() => setShowMerchant((v) => !v)}
              aria-label={showMerchant ? "مخفی کردن merchantId" : "نمایش merchantId"}
              className="absolute left-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-brand-slate-light"
            >
              {showMerchant ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
            </button>
          </div>
          <p className="mt-1 text-[10.5px] leading-4 text-slate-500">
            🔒 مخفی/نمایش با دکمه سمت چپ — این مقدار هرگز در لیست‌ها و پاسخ‌های عمومی برنمی‌گردد.
          </p>
        </div>
        <div>
          <Label htmlFor="payment-callback">callbackBaseUrl (آدرس پایه بازگشت بانک)</Label>
          <Input
            id="payment-callback"
            dir="ltr"
            value={settings.payment.callbackBaseUrl}
            disabled={!canManage}
            onChange={(event) => patchPayment({ callbackBaseUrl: event.target.value })}
            className="mt-1.5 text-[13px]"
            placeholder="از NEXT_PUBLIC_APP_URL پر می‌شود"
          />
        </div>
        <NumberField
          id="payment-expiry"
          label="اعتبار نیت پرداخت (دقیقه)"
          value={settings.payment.intentExpiryMinutes}
          range={PLATFORM_SETTINGS_LIMITS.intentExpiryMinutes}
          disabled={!canManage}
          onChange={(value) => patchPayment({ intentExpiryMinutes: value })}
        />
        <div className="flex items-end">
          <Button
            type="button"
            variant="outline"
            disabled={testing}
            onClick={() => void handleTest()}
            className="h-10 w-full gap-1.5 text-[12.5px] font-extrabold"
          >
            {testing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <span aria-hidden="true">🧪</span>}
            تست درگاه
          </Button>
        </div>
        <div className="flex items-end">
          <Button
            type="button"
            variant="outline"
            disabled={zpTesting}
            onClick={() => void handleZarinpalTest()}
            className="h-10 w-full gap-1.5 text-[12.5px] font-extrabold"
          >
            {zpTesting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <span aria-hidden="true">🔌</span>}
            تست اتصال زرین‌پال
          </Button>
        </div>
        <p className="text-[10.5px] leading-4 text-slate-500 sm:col-span-2">
          تست اتصال، یک درخواست آزمایشی ۱۰٬۰۰۰ تومانی به زرین‌پال باز می‌کند و پرداخت نهایی نمی‌شود.
          حالت سندباکس زرین‌پال از متغیر محیطی ZARINPAL_SANDBOX کنترل می‌شود (پیش‌فرض: سندباکس).
          قانون سخت: در حالت LIVE بدون merchantId، تمام تلاش‌های پرداخت با پیام «درگاه پیکربندی نشده» رد می‌شوند.
        </p>
      </div>

      {zpError ? (
        <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-bold text-rose-800">{zpError}</p>
      ) : null}
      {zpResult ? (
        <div className={cn("mt-3 rounded-xl border p-3.5 text-[12px] leading-6", zpResult.ok ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-rose-200 bg-rose-50 text-rose-900")}>
          <p className="font-black">{zpResult.ok ? "✅ " : "❌ "}{zpResult.message}</p>
          <p dir="ltr" className="mt-1 text-[11px] text-slate-600">
            sandbox: {String(zpResult.sandbox)} — mode: {zpResult.mode}
          </p>
        </div>
      ) : null}

      {testError ? (
        <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-bold text-rose-800">{testError}</p>
      ) : null}
      {testResult ? (
        <div className="mt-3 space-y-1.5 rounded-xl border border-teal-200 bg-teal-50 p-3.5 text-[12px] leading-6 text-teal-900">
          <p className="font-black">{testResult.message}</p>
          <p dir="ltr" className="text-[11px] text-teal-700">
            gateway: {testResult.gateway} — mode: {testResult.mode} — liveConfigured: {String(testResult.liveConfigured)}
          </p>
          <p className="text-[11px]">
            request: {testResult.result.requestOk ? "✅" : "❌"} — verify: {testResult.result.verifySuccess ? "✅" : "❌"} — refund:{" "}
            {testResult.result.refundOk ? "✅" : "❌"} — refId:{" "}
            <span dir="ltr" className="font-bold">{testResult.result.refId ?? "—"}</span>
          </p>
        </div>
      ) : null}
    </SettingsCard>
  );
}

/**
 * بیلد 023 — کارت «تسویه شبا با تأیید ادمین»: همه قوانین تسویه از اینجا
 * پویا تغییر می‌کند (صفر هاردکد) — حداقل/مضرب/حداکثر، متن زمان پرداخت و
 * حداکثر درخواست در انتظار به‌ازای هر کاربر.
 */
function WithdrawalSettingsCard({
  settings,
  patch,
  canManage,
}: {
  settings: PlatformSettings;
  patch: (update: Partial<PlatformSettings>) => void;
  canManage: boolean;
}) {
  function patchWithdrawal(update: Partial<PlatformSettings["withdrawal"]>) {
    patch({ withdrawal: { ...settings.withdrawal, ...update } });
  }

  return (
    <SettingsCard title="تسویه شبا با تأیید ادمین (بیلد 023)" live>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-brand-slate-light/40 p-3">
            <div>
              <Label htmlFor="withdrawal-enabled" className="text-[12.5px] font-black">فعال بودن تسویه شبا</Label>
              <p className="mt-0.5 text-[10.5px] leading-4 text-slate-500">
                خاموش شدن، دکمه درخواست تسویه برای همه نصاب‌ها و فروشگاه‌ها غیرفعال می‌شود.
              </p>
            </div>
            <Switch
              id="withdrawal-enabled"
              checked={settings.withdrawal.enabled}
              disabled={!canManage}
              onCheckedChange={(checked) => patchWithdrawal({ enabled: checked })}
            />
          </div>
        </div>
        <NumberField
          id="withdrawal-min"
          label="حداقل مبلغ برداشت (تومان)"
          value={settings.withdrawal.minAmount}
          range={PLATFORM_SETTINGS_LIMITS.withdrawalMinAmount}
          disabled={!canManage}
          onChange={(value) => patchWithdrawal({ minAmount: value })}
        />
        <NumberField
          id="withdrawal-round"
          label="مضرب گرد کردن مبلغ (تومان)"
          value={settings.withdrawal.roundToToman}
          range={PLATFORM_SETTINGS_LIMITS.withdrawalRoundToToman}
          disabled={!canManage}
          onChange={(value) => patchWithdrawal({ roundToToman: value })}
        />
        <NumberField
          id="withdrawal-max"
          label="حداکثر مبلغ هر برداشت (تومان)"
          value={settings.withdrawal.maxPerRequest}
          range={PLATFORM_SETTINGS_LIMITS.withdrawalMaxPerRequest}
          disabled={!canManage}
          onChange={(value) => patchWithdrawal({ maxPerRequest: value })}
        />
        <NumberField
          id="withdrawal-pending"
          label="حداکثر درخواست در انتظار هر کاربر"
          value={settings.withdrawal.maxPendingPerUser}
          range={PLATFORM_SETTINGS_LIMITS.withdrawalMaxPendingPerUser}
          disabled={!canManage}
          onChange={(value) => patchWithdrawal({ maxPendingPerUser: value })}
        />
        <div className="sm:col-span-2">
          <Label htmlFor="withdrawal-days">متن زمان پرداخت به کاربر</Label>
          <Input
            id="withdrawal-days"
            value={settings.withdrawal.processingDays}
            disabled={!canManage}
            onChange={(event) => patchWithdrawal({ processingDays: event.target.value })}
            className="mt-1.5 text-[13px]"
            placeholder="مثلاً ۲ تا ۵ روز کاری"
          />
        </div>
        <p className="text-[10.5px] leading-4 text-slate-500 sm:col-span-2">
          قانون سخت: ثبت درخواست تسویه مبلغ را از «موجودی قابل برداشت» قفل می‌کند؛ رد توسط ادمین آن را برمی‌گرداند
          و «ارسال‌شده» آن را نهایی می‌کند. شبای کاربر فقط با تأیید ادمین در بخش «مالی → تأیید شباها» قابل استفاده است.
        </p>
      </div>
    </SettingsCard>
  );
}

/**
 * بیلد 023 — کارت «لینک معرف ۳۰ روزه فروشگاه»: پنجره اعتبار انتساب، عمر کوکی،
 * درصد سهم از کمیسیون پلتفرم و پایه آدرس لینک — همه پویا.
 */
function ReferralSettingsCard({
  settings,
  patch,
  canManage,
}: {
  settings: PlatformSettings;
  patch: (update: Partial<PlatformSettings>) => void;
  canManage: boolean;
}) {
  function patchReferral(update: Partial<PlatformSettings["referral"]>) {
    patch({ referral: { ...settings.referral, ...update } });
  }

  return (
    <SettingsCard title="لینک معرف ۳۰ روزه فروشگاه (بیلد 023)" live>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-brand-slate-light/40 p-3">
            <div>
              <Label htmlFor="referral-enabled" className="text-[12.5px] font-black">فعال بودن معرفی فروشگاه</Label>
              <p className="mt-0.5 text-[10.5px] leading-4 text-slate-500">
                خاموش شدن، صفحه لینک معرف (/r/کد) غیرفعال و کمیسیون معرف دیگر پرداخت نمی‌شود.
              </p>
            </div>
            <Switch
              id="referral-enabled"
              checked={settings.referral.enabled}
              disabled={!canManage}
              onCheckedChange={(checked) => patchReferral({ enabled: checked })}
            />
          </div>
        </div>
        <NumberField
          id="referral-window"
          label="پنجره اعتبار انتساب (روز)"
          value={settings.referral.windowDays}
          range={PLATFORM_SETTINGS_LIMITS.referralWindowDays}
          disabled={!canManage}
          onChange={(value) => patchReferral({ windowDays: value })}
        />
        <NumberField
          id="referral-cookie"
          label="عمر کوکی معرف (روز)"
          value={settings.referral.cookieDays}
          range={PLATFORM_SETTINGS_LIMITS.referralCookieDays}
          disabled={!canManage}
          onChange={(value) => patchReferral({ cookieDays: value })}
        />
        <NumberField
          id="referral-share"
          label="سهم فروشگاه معرف از کمیسیون پلتفرم (٪)"
          value={settings.referral.shopCommissionSharePercent}
          range={PLATFORM_SETTINGS_LIMITS.referralSharePercent}
          disabled={!canManage}
          onChange={(value) => patchReferral({ shopCommissionSharePercent: value })}
        />
        <div>
          <Label htmlFor="referral-base">پایه آدرس لینک معرف</Label>
          <Input
            id="referral-base"
            dir="ltr"
            value={settings.referral.linkBaseUrl}
            disabled={!canManage}
            onChange={(event) => patchReferral({ linkBaseUrl: event.target.value })}
            className="mt-1.5 text-[13px]"
            placeholder="https://app.nirookar.ir"
          />
        </div>
        <p className="text-[10.5px] leading-4 text-slate-500 sm:col-span-2">
          مکانیزم: کلیک روی لینک /r/کد کوکی معرف ثبت می‌کند؛ در ثبت‌نام مشتری، انتساب تا پایان پنجره اعتبار می‌ماند و
          هنگام آزادسازی حساب امانی هر سفارش، درصد تعیین‌شده از کمیسیون پلتفرم به کیف پول فروشگاه معرف واریز می‌شود.
        </p>
      </div>
    </SettingsCard>
  );
}
function EscrowWarrantyCard({
  settings,
  patch,
  canManage,
}: {
  settings: PlatformSettings;
  patch: (update: Partial<PlatformSettings>) => void;
  canManage: boolean;
}) {
  function patchEscrow(update: Partial<PlatformSettings["escrow"]>) {
    patch({ escrow: { ...settings.escrow, ...update } });
  }
  function patchWarranty(update: Partial<PlatformSettings["warranty"]>) {
    patch({ warranty: { ...settings.warranty, ...update } });
  }

  return (
    <SettingsCard title="پرداخت امانی و گارانتی (بیلد 017)" live>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <NumberField
          id="escrow-window"
          label="پنجره تأیید مشتری (ساعت — تا تأیید خودکار)"
          value={settings.escrow.approvalWindowHours}
          range={PLATFORM_SETTINGS_LIMITS.approvalWindowHoursEscrow}
          disabled={!canManage}
          onChange={(value) => patchEscrow({ approvalWindowHours: value })}
        />
        <NumberField
          id="escrow-split-platform"
          label="سهم پلتفرم از سوخت لغو (٪)"
          value={settings.escrow.forfeitSplitOnCancel.platform}
          range={PLATFORM_SETTINGS_LIMITS.percentage}
          disabled={!canManage}
          onChange={(value) =>
            patchEscrow({
              forfeitSplitOnCancel: {
                platform: value,
                installer: Math.min(100 - value, settings.escrow.forfeitSplitOnCancel.installer),
              },
            })
          }
          suffix="٪"
        />
        <NumberField
          id="escrow-split-installer"
          label="سهم نصاب از سوخت لغو (٪)"
          value={settings.escrow.forfeitSplitOnCancel.installer}
          range={PLATFORM_SETTINGS_LIMITS.percentage}
          disabled={!canManage}
          onChange={(value) =>
            patchEscrow({
              forfeitSplitOnCancel: {
                platform: Math.min(100 - value, settings.escrow.forfeitSplitOnCancel.platform),
                installer: value,
              },
            })
          }
          suffix="٪"
        />
        <NumberField
          id="escrow-photo-before"
          label="حداقل عکس قبل از کار"
          value={settings.escrow.photoRequirements.beforeMin}
          range={PLATFORM_SETTINGS_LIMITS.maxPhotos}
          disabled={!canManage}
          onChange={(value) => patchEscrow({ photoRequirements: { ...settings.escrow.photoRequirements, beforeMin: value } })}
        />
        <NumberField
          id="escrow-photo-after"
          label="حداقل عکس پس از کار"
          value={settings.escrow.photoRequirements.afterMin}
          range={PLATFORM_SETTINGS_LIMITS.maxPhotos}
          disabled={!canManage}
          onChange={(value) => patchEscrow({ photoRequirements: { ...settings.escrow.photoRequirements, afterMin: value } })}
        />
        <NumberField
          id="escrow-invoices-max"
          label="سقف فاکتور متمم هر سفارش"
          value={settings.escrow.maxSupplementaryInvoices}
          range={PLATFORM_SETTINGS_LIMITS.maxSupplementaryInvoices}
          disabled={!canManage}
          onChange={(value) => patchEscrow({ maxSupplementaryInvoices: value })}
        />
        <NumberField
          id="escrow-cancel-penalty"
          label="آستانه جریمه لغو نصاب (تعداد لغو)"
          value={settings.escrow.installerCancelPenaltyThreshold}
          range={PLATFORM_SETTINGS_LIMITS.installerCancelPenaltyThreshold}
          disabled={!canManage}
          onChange={(value) => patchEscrow({ installerCancelPenaltyThreshold: value })}
        />
      </div>

      {/* گارانتی */}
      <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
        <ToggleRow
          id="warranty-enabled"
          label="صدور گواهی گارانتی نصب پس از تأیید مشتری"
          checked={settings.warranty.enabled}
          disabled={!canManage}
          onCheckedChange={(checked) => patchWarranty({ enabled: checked })}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="warranty-prefix">پیشوند سریال گواهی</Label>
            <Input
              id="warranty-prefix"
              dir="ltr"
              value={settings.warranty.serialPrefix}
              disabled={!canManage}
              onChange={(event) => patchWarranty({ serialPrefix: event.target.value })}
              className="mt-1.5 text-[13px]"
              placeholder="NK-WRT"
            />
          </div>
        </div>
        <div>
          <p className="mb-2 text-[12.5px] font-black text-brand-navy">مدت گارانتی هر شغل فعال (ماه)</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {AVAILABLE_TRADES.map((trade) => (
              <NumberField
                key={trade.key}
                id={`warranty-${trade.key}`}
                label={`${trade.emoji ?? ""} ${getTradeLabel(trade.key)}`.trim()}
                value={settings.warranty.perTradeMonths[trade.key] ?? 0}
                range={PLATFORM_SETTINGS_LIMITS.warrantyMonths}
                disabled={!canManage}
                onChange={(value) => patchWarranty({ perTradeMonths: { ...settings.warranty.perTradeMonths, [trade.key]: value } })}
                suffix="ماه"
              />
            ))}
          </div>
        </div>
      </div>
    </SettingsCard>
  );
}

/** واحد قیمت‌گذاری — برچسب فارسی — بیلد ۰۱۸: km برای وانت بار */
const CALCULATOR_UNIT_FA_ADMIN: Record<CalculatorUnitType, string> = {
  m2: "متر مربع (m2)",
  meter: "متر طول",
  count: "عدد",
  km: "کیلومتر مسافت (وانت بار)",
};

/**
 * بیلد 015 — کارت «مدل قیمت‌گذاری و BNPL»: ویرایش زنده موتور سفارش.
 * همه اعداد در شیء تودرتوی settings.pricing و settings.bnpl ذخیره می‌شوند و
 * فیلدهای تخت قدیمی هنگام ذخیره خودکار همگام می‌شوند (sanitize سرور).
 */
function PricingEngineCard({
  settings,
  patch,
  canManage,
}: {
  settings: PlatformSettings;
  patch: (update: Partial<PlatformSettings>) => void;
  canManage: boolean;
}) {
  const { pricing, bnpl } = settings;

  function patchPricing(update: Partial<PlatformSettings["pricing"]>) {
    patch({ pricing: { ...pricing, ...update } });
  }

  function patchCalculatorTrade(tradeKey: string, update: Partial<{ unitType: CalculatorUnitType; basePrice: number; extras: { label: string; priceDelta: number }[] }>) {
    const current = pricing.calculator[tradeKey] ?? { unitType: "m2" as CalculatorUnitType, basePrice: 0, extras: [] };
    patchPricing({ calculator: { ...pricing.calculator, [tradeKey]: { ...current, ...update } } });
  }

  return (
    <SettingsCard title="مدل قیمت‌گذاری و BNPL (موتور سفارش — بیلد 015)" live>
      <p className="mb-4 rounded-xl bg-brand-teal-light/60 p-3 text-[11px] leading-6 text-brand-teal-dark">
        همه اعداد تجاری سه روش قیمت‌گذاری و خرید اقساطی فقط از همین بخش مدیریت می‌شود (صفر هاردکد).
        تغییرها بلافاصله در فرم‌های وب و اپ موبایل اعمال می‌شود؛ سفارش‌های قبلی با snapshot خودشان باقی می‌مانند.
      </p>

      <div className="space-y-6">
        {/* روشن/خاموش سه روش */}
        <div className="space-y-3">
          <p className="text-[12px] font-black text-brand-navy">روشن/خاموش روش‌ها</p>
          <ToggleRow
            id="engine-method-calculator"
            label="روش ۱ — ماشین‌حساب هوشمند (متراژ/تعداد)"
            checked={settings.pricingMethodsEnabled.SMART_CALCULATOR}
            disabled={!canManage}
            onCheckedChange={(checked) =>
              patch({ pricingMethodsEnabled: { ...settings.pricingMethodsEnabled, SMART_CALCULATOR: checked } })
            }
          />
          <ToggleRow
            id="engine-method-photo"
            label="روش ۲ — بازدید تصویری رایگان"
            checked={settings.pricingMethodsEnabled.PHOTO_VIDEO_VISIT}
            disabled={!canManage}
            onCheckedChange={(checked) =>
              patch({ pricingMethodsEnabled: { ...settings.pricingMethodsEnabled, PHOTO_VIDEO_VISIT: checked } })
            }
          />
          <ToggleRow
            id="engine-method-deposit"
            label="روش ۳ — بازدید حضوری با بیعانه"
            checked={settings.pricingMethodsEnabled.ON_SITE_DEPOSIT}
            disabled={!canManage}
            onCheckedChange={(checked) =>
              patch({ pricingMethodsEnabled: { ...settings.pricingMethodsEnabled, ON_SITE_DEPOSIT: checked } })
            }
          />
        </div>

        {/* ماشین‌حساب — جدول هر شغل */}
        <div className="space-y-3">
          <p className="text-[12px] font-black text-brand-navy">پیکربندی ماشین‌حساب به‌ازای هر شغل</p>
          <p className="text-[10.5px] leading-5 text-slate-400">
            مبلغ هر extra «به‌ازای هر واحد» اضافه می‌شود: تخمین = تعداد × (قیمت پایه + extras انتخابی).
          </p>
          {AVAILABLE_TRADES.map((trade) => {
            const config = pricing.calculator[trade.key];
            return (
              <div key={trade.key} className="space-y-3 rounded-2xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-black text-brand-navy">{trade.emoji} {trade.label}</p>
                  <span dir="ltr" className="text-[10px] font-bold text-slate-400">{trade.key}</span>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <Label htmlFor={`unit-${trade.key}`}>واحد قیمت‌گذاری</Label>
                    <select
                      id={`unit-${trade.key}`}
                      value={config?.unitType ?? "m2"}
                      disabled={!canManage}
                      onChange={(event) => patchCalculatorTrade(trade.key, { unitType: event.target.value as CalculatorUnitType })}
                      className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] outline-none focus:border-brand-teal"
                    >
                      {(Object.keys(CALCULATOR_UNIT_FA_ADMIN) as CalculatorUnitType[]).map((unit) => (
                        <option key={unit} value={unit}>{CALCULATOR_UNIT_FA_ADMIN[unit]}</option>
                      ))}
                    </select>
                  </div>
                  <NumberField
                    id={`base-${trade.key}`}
                    label="قیمت پایه هر واحد (تومان)"
                    value={config?.basePrice ?? 0}
                    range={PLATFORM_SETTINGS_LIMITS.calculatorBasePrice}
                    disabled={!canManage}
                    suffix="ت"
                    onChange={(value) => patchCalculatorTrade(trade.key, { basePrice: value })}
                  />
                </div>

                {/* extras */}
                <div className="space-y-2">
                  <p className="text-[11.5px] font-bold text-slate-600">گزینه‌های اضافه (extras)</p>
                  {(config?.extras ?? []).map((extra, index) => (
                    <div key={index} className="flex flex-wrap items-end gap-2">
                      <div className="min-w-40 flex-1">
                        <Label htmlFor={`extra-label-${trade.key}-${index}`} className="text-[10.5px] text-slate-400">برچسب</Label>
                        <Input
                          id={`extra-label-${trade.key}-${index}`}
                          className="mt-1 text-[12.5px]"
                          value={extra.label}
                          disabled={!canManage}
                          onChange={(event) => {
                            const extras = [...(config?.extras ?? [])];
                            extras[index] = { ...extra, label: event.target.value };
                            patchCalculatorTrade(trade.key, { extras });
                          }}
                        />
                      </div>
                      <div className="w-36">
                        <Label htmlFor={`extra-delta-${trade.key}-${index}`} className="text-[10.5px] text-slate-400">مبلغ هر واحد (تومان)</Label>
                        <Input
                          id={`extra-delta-${trade.key}-${index}`}
                          type="number"
                          dir="ltr"
                          className="mt-1 text-[12.5px]"
                          value={extra.priceDelta}
                          disabled={!canManage}
                          onChange={(event) => {
                            const extras = [...(config?.extras ?? [])];
                            extras[index] = { ...extra, priceDelta: clampToRange(Number(event.target.value), PLATFORM_SETTINGS_LIMITS.calculatorPriceDelta) };
                            patchCalculatorTrade(trade.key, { extras });
                          }}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={!canManage}
                        onClick={() => patchCalculatorTrade(trade.key, { extras: (config?.extras ?? []).filter((_, i) => i !== index) })}
                        className="mb-0.5 h-10 gap-1.5 px-3 text-rose-500"
                        aria-label={`حذف گزینه ${extra.label}`}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        حذف
                      </Button>
                    </div>
                  ))}
                  {canManage ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        patchCalculatorTrade(trade.key, {
                          extras: [...(config?.extras ?? []), { label: "", priceDelta: 0 }],
                        })
                      }
                      className="h-9 gap-1.5 px-3 text-[11.5px]"
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      افزودن گزینه اضافه
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {/* بازدید تصویری */}
        <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
          <p className="text-[12px] font-black text-brand-navy">📷 بازدید تصویری رایگان</p>
          <ToggleRow
            id="engine-photo-enabled"
            label="فعال بودن روش بازدید تصویری"
            checked={pricing.photoVisit.enabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patchPricing({ photoVisit: { ...pricing.photoVisit, enabled: checked } })}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField
              id="engine-photo-max-photos"
              label="حداکثر تعداد عکس"
              value={pricing.photoVisit.maxPhotos}
              range={PLATFORM_SETTINGS_LIMITS.maxPhotos}
              disabled={!canManage}
              onChange={(value) => patchPricing({ photoVisit: { ...pricing.photoVisit, maxPhotos: Math.round(value) } })}
            />
            <NumberField
              id="engine-photo-max-video"
              label="حداکثر طول ویدئو (ثانیه)"
              value={pricing.photoVisit.maxVideoSeconds}
              range={PLATFORM_SETTINGS_LIMITS.videoSeconds}
              disabled={!canManage}
              suffix="ثانیه"
              onChange={(value) => patchPricing({ photoVisit: { ...pricing.photoVisit, maxVideoSeconds: value } })}
            />
          </div>
        </div>

        {/* بازدید حضوری */}
        <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
          <p className="text-[12px] font-black text-brand-navy">🚪 بازدید حضوری با بیعانه</p>
          <ToggleRow
            id="engine-deposit-enabled"
            label="فعال بودن روش بازدید حضوری"
            checked={pricing.inPersonVisit.enabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patchPricing({ inPersonVisit: { ...pricing.inPersonVisit, enabled: checked } })}
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <NumberField
              id="engine-deposit-min"
              label="حداقل بیعانه (تومان)"
              value={pricing.inPersonVisit.depositMin}
              range={PLATFORM_SETTINGS_LIMITS.deposit}
              disabled={!canManage}
              suffix="ت"
              onChange={(value) => patchPricing({ inPersonVisit: { ...pricing.inPersonVisit, depositMin: value } })}
            />
            <NumberField
              id="engine-deposit-max"
              label="حداکثر بیعانه (تومان)"
              value={pricing.inPersonVisit.depositMax}
              range={PLATFORM_SETTINGS_LIMITS.deposit}
              disabled={!canManage}
              suffix="ت"
              onChange={(value) => patchPricing({ inPersonVisit: { ...pricing.inPersonVisit, depositMax: value } })}
            />
            <NumberField
              id="engine-deposit-split"
              label="سهم پلتفرم از بیعانه سوخته (٪)"
              value={pricing.inPersonVisit.depositSplitOnForfeit.platform}
              range={PLATFORM_SETTINGS_LIMITS.percentage}
              disabled={!canManage}
              suffix="٪"
              hint={`سهم نصاب: ${100 - pricing.inPersonVisit.depositSplitOnForfeit.platform}٪ — خودکار محاسبه می‌شود`}
              onChange={(value) =>
                patchPricing({
                  inPersonVisit: {
                    ...pricing.inPersonVisit,
                    depositSplitOnForfeit: { platform: Math.round(value), installer: 100 - Math.round(value) },
                  },
                })
              }
            />
          </div>
          <p className="text-[10.5px] leading-5 text-slate-400">
            مقدار پیش‌فرض بیعانه سفارش‌های جدید = «مبلغ پیش‌فرض» کارت بیعانه (clamp به بازه بالا) — snapshot در لحظه ثبت ذخیره می‌شود.
          </p>
        </div>

        {/* BNPL */}
        <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
          <p className="text-[12px] font-black text-brand-navy">💳 خرید اقساطی (BNPL)</p>
          <ToggleRow
            id="engine-bnpl-enabled"
            label="فعال بودن toggle اقساط در مرحله تأیید سفارش"
            checked={bnpl.enabled}
            disabled={!canManage}
            onCheckedChange={(checked) => patch({ bnpl: { ...bnpl, enabled: checked } })}
          />
          {bnpl.enabled ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <NumberField
                id="engine-bnpl-count"
                label="تعداد اقساط"
                value={bnpl.installmentsCount}
                range={PLATFORM_SETTINGS_LIMITS.bnplInstallments}
                disabled={!canManage}
                onChange={(value) => patch({ bnpl: { ...bnpl, installmentsCount: Math.round(value) } })}
              />
              <NumberField
                id="engine-bnpl-min"
                label="کمترین مبلغ واجد شرایط (تومان)"
                value={bnpl.minAmount}
                range={PLATFORM_SETTINGS_LIMITS.bnplAmount}
                disabled={!canManage}
                suffix="ت"
                onChange={(value) => patch({ bnpl: { ...bnpl, minAmount: value } })}
              />
              <NumberField
                id="engine-bnpl-max"
                label="بیشترین مبلغ واجد شرایط (تومان)"
                value={bnpl.maxAmount}
                range={PLATFORM_SETTINGS_LIMITS.bnplAmount}
                disabled={!canManage}
                suffix="ت"
                onChange={(value) => patch({ bnpl: { ...bnpl, maxAmount: value } })}
              />
              <div>
                <Label htmlFor="engine-bnpl-label">برچسب نمایشی اقساط</Label>
                <Input
                  id="engine-bnpl-label"
                  className="mt-1.5 text-[12.5px]"
                  value={bnpl.label}
                  disabled={!canManage}
                  onChange={(event) => patch({ bnpl: { ...bnpl, label: event.target.value } })}
                />
                <p className="mt-1 text-[10px] leading-4 text-slate-400">
                  فقط وقتی مبلغ تخمینی سفارش بین کمترین و بیشترین باشد، toggle اقساط نمایش داده می‌شود (تسویه واقعی در گام ۹).
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </SettingsCard>
  );
}

function SettingsCard({ title, live, children }: { title: string; live?: boolean; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-extrabold text-brand-navy">{title}</h2>
        {live ? <LiveBadge /> : <DemoBadge />}
      </div>
      {children}
    </section>
  );
}

/**
 * کارت «زیرساخت → بازسازی ایندکس جستجو» — بیلد ۰۱۹ (دستور مالک، بخش ۱.۳).
 * POST /api/admin/search/rebuild — خالی‌کردن و درج دوباره همه رکوردهای FTS
 * + ثبت زمان بازسازی در تنظیمات (Audit Log).
 */
function SearchInfraCard({ disabled, onChanged }: { disabled?: boolean; onChanged?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [lastRebuildAt, setLastRebuildAt] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminSettings()
      .then((data) => setLastRebuildAt(data.settings.search.lastIndexRebuildAt))
      .catch(() => undefined);
  }, []);

  async function rebuild() {
    setBusy(true);
    try {
      const response = await fetch("/api/admin/search/rebuild", { method: "POST", credentials: "same-origin" });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
        error?: string;
        installers?: number;
        shops?: number;
        lastIndexRebuildAt?: string;
      };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در بازسازی ایندکس");
      setLastRebuildAt(data.lastIndexRebuildAt ?? new Date().toISOString());
      setLastResult(data.message ?? "ایندکس بازسازی شد");
      toast.success(data.message ?? "ایندکس جستجو بازسازی شد");
      onChanged?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "خطا در بازسازی ایندکس");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsCard title="زیرساخت جستجو — ایندکس FTS5 (بیلد ۰۱۹)">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[12.5px] font-black text-brand-navy">
            <Database className="size-4 text-brand-teal" aria-hidden="true" />
            بازسازی کامل ایندکس جستجو
          </p>
          <p className="mt-1 text-[11.5px] leading-5 text-slate-500">
            همه رکوردهای installer_search و shop_search پاک و از پرونده‌های فعال دوباره درج می‌شوند. اگر پروفایل‌ها
            بدون تغییر ایندکس به‌روزرسانی شده‌اند یا ایندکس با داده هم‌گام نیست، این دکمه را بزنید.
          </p>
          <p className="mt-1 text-[11px] font-bold text-slate-400">
            آخرین بازسازی: {lastRebuildAt ? new Date(lastRebuildAt).toLocaleString("fa-IR") : "هنوز از راه‌اندازی سرور — بلافاصله پس از بالا آمدن بازسازی می‌شود"}
          </p>
          {lastResult ? <p className="mt-1 text-[11px] font-bold text-emerald-600">{lastResult}</p> : null}
        </div>
        <button
          type="button"
          onClick={() => void rebuild()}
          disabled={disabled || busy}
          className="flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-brand-teal px-4 text-[12.5px] font-black text-white transition-colors hover:bg-brand-teal-dark disabled:opacity-60"
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="size-4" aria-hidden="true" />}
          بازسازی ایندکس جستجو
        </button>
      </div>
    </SettingsCard>
  );
}

function NumberField({
  id,
  label,
  value,
  range,
  disabled,
  onChange,
  suffix,
  hint,
  step,
}: {
  id: string;
  label: string;
  value: number;
  range: { min: number; max: number };
  disabled?: boolean;
  onChange: (value: number) => void;
  suffix?: string;
  hint?: string;
  /** بیلد ۰۲۰ — گام اعشاری برای وزن‌های blending */
  step?: number;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="relative mt-1.5">
        <Input
          id={id}
          type="number"
          dir="ltr"
          inputMode="decimal"
          className={cn("text-[13px]", suffix && "pl-10")}
          value={value}
          step={step}
          disabled={disabled}
          onChange={(event) => onChange(clampToRange(Number(event.target.value), range))}
        />
        {suffix ? (
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400">
            {suffix}
          </span>
        ) : null}
      </div>
      {hint ? <p className="mt-1 text-[10px] leading-4 text-slate-400">{hint}</p> : null}
    </div>
  );
}

function ToggleRow({
  id,
  label,
  description,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string;
  label: string;
  /** بیلد 026 — توضیح فارسی زیر برچسب (اختیاری) */
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3.5">
      <div className="min-w-0">
        <Label htmlFor={id} className="cursor-pointer text-[12px] font-bold leading-5 text-slate-700">
          {label}
        </Label>
        {description ? <p className="mt-1 text-[10.5px] leading-5 text-slate-400">{description}</p> : null}
      </div>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function RbacMatrix({ currentRole }: { currentRole: AdminRole }) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div>
          <h2 className="text-sm font-extrabold text-brand-navy">ماتریس نقش‌ها و دسترسی‌ها (RBAC)</h2>
          <p className="mt-1 text-[11px] text-slate-500">
            داده واقعی از هسته مشترک <span dir="ltr" className="font-bold">packages/shared/admin-rbac</span> — نقش فعلی شما: {ADMIN_ROLE_FA[currentRole].title}
          </p>
        </div>
        <LiveBadge label="معماری واقعی" />
      </div>
      <div className="scrollbar-thin overflow-x-auto p-4">
        <table className="w-full min-w-3xl border-collapse text-right">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="p-2.5 text-xs font-extrabold text-brand-navy">گروه دسترسی</th>
              {ROLE_IDS.map((roleId) => (
                <th key={roleId} className="p-2.5 text-center text-[11px] font-extrabold whitespace-nowrap text-brand-navy">
                  {ADMIN_ROLE_FA[roleId].title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMISSION_GROUPS.map((group) => (
              <tr key={group.title} className="border-b border-slate-100">
                <td className="p-2.5">
                  <span className="text-[12px] font-bold text-slate-700">{group.title}</span>
                  <span className="mr-2 mt-1 block text-[10px] text-slate-400 lg:mt-0 lg:inline">
                    ({group.permissions.map((permission) => ADMIN_PERMISSION_FA[permission]).join("، ")})
                  </span>
                </td>
                {ROLE_IDS.map((roleId) => {
                  const allowed = group.permissions.every((permission) =>
                    ADMIN_ROLE_PERMISSIONS[roleId].includes(permission),
                  );
                  const partial = !allowed && group.permissions.some((permission) =>
                    ADMIN_ROLE_PERMISSIONS[roleId].includes(permission),
                  );
                  return (
                    <td key={roleId} className="p-2.5 text-center">
                      {allowed ? (
                        <Check className="mx-auto size-4 text-emerald-600" aria-label="دارد" />
                      ) : partial ? (
                        <span className="text-[10px] font-bold text-amber-600" title="بخشی از مجوزها">بخشی</span>
                      ) : (
                        <Minus className="mx-auto size-4 text-slate-300" aria-label="ندارد" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* نسخه 0.1.3: راهنمای موبایل — ماتریس عریض با کشیدن افقی کامل دیده می‌شود */}
      <p className="px-4 pb-3 text-[10.5px] leading-5 text-slate-400 lg:hidden">
        ماتریس در موبایل عریض است؛ برای دیدن همه نقش‌ها به چپ و راست بکشید.
      </p>
      <p className="border-t border-slate-100 p-4 text-[11px] leading-6 text-slate-500">
        این ماتریس در APIها به‌صورت سمت سرور اعمال می‌شود (گارد requireAdmin)؛ منوی غیرمجاز هم در رابط کاربری
        پنهان است و هم درخواست مستقیم به آن با پاسخ 403 مسدود می‌شود.
      </p>
    </section>
  );
}

/* ─────────── بیلد ۰۲۰ — CRUD بنرهای اسلایدشو (دستور مالک، بخش ۶) ─────────── */

const BANNER_LINK_TYPE_FA: Readonly<Record<BannerLinkType, string>> = {
  EXTERNAL: "لینک خارجی",
  SHOP: "پروفایل فروشگاه",
  INSTALLER: "پروفایل نصاب",
  POST: "آگهی مشتری",
  NONE: "بدون لینک",
};

interface BannerFormState {
  id: string | null;
  title: string;
  subtitle: string;
  imageUrl: string;
  linkType: BannerLinkType;
  linkTarget: string;
  sortOrder: number;
  isActive: boolean;
  startDate: string;
  endDate: string;
}

const EMPTY_BANNER_FORM: BannerFormState = {
  id: null,
  title: "",
  subtitle: "",
  imageUrl: "",
  linkType: "NONE",
  linkTarget: "",
  sortOrder: 0,
  isActive: true,
  startDate: "",
  endDate: "",
};

function BannerCrudCard({ disabled }: { disabled?: boolean }) {
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<BannerFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [compressing, setCompressing] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/banners", { credentials: "same-origin" });
      const data = (await response.json()) as { ok?: boolean; banners?: BannerItem[]; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در دریافت بنرها");
      setBanners(data.banners ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "خطا در دریافت بنرها");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handlePhoto(file: File | undefined) {
    if (!file || !form) return;
    setCompressing(true);
    try {
      const result = await compressImageTo200KB(file);
      setForm((previous) => (previous ? { ...previous, imageUrl: result.dataUrl } : previous));
      toast.success("عکس بنر فشرده شد (زیر ۲۰۰ کیلوبایت) — نسبت پیشنهادی ۱۶:۹");
    } catch (compressError) {
      toast.error(compressError instanceof Error ? compressError.message : "خطا در فشرده‌سازی عکس");
    } finally {
      setCompressing(false);
    }
  }

  async function persist(next: BannerItem[], action: string, successMessage: string) {
    setSaving(true);
    try {
      const response = await fetch("/api/admin/banners", {
        method: action === "BANNER_CREATE" ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(action === "BANNER_CREATE" ? next[next.length - 1] : { banners: next }),
      });
      const data = (await response.json()) as { ok?: boolean; banners?: BannerItem[]; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در ذخیره بنرها");
      setBanners(data.banners ?? []);
      toast.success(successMessage);
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : "خطا در ذخیره بنرها");
    } finally {
      setSaving(false);
    }
  }

  async function handleSave() {
    if (!form) return;
    if (!form.title.trim()) {
      toast.error("عنوان بنر الزامی است.");
      return;
    }
    if (!form.imageUrl) {
      toast.error("عکس بنر الزامی است (۱۶:۹، زیر ۲۰۰ کیلوبایت).");
      return;
    }
    if (form.linkType !== "NONE" && !form.linkTarget.trim()) {
      toast.error("برای این نوع لینک، مقدار مقصد الزامی است.");
      return;
    }
    const banner: BannerItem = {
      id: form.id ?? `banner-${Date.now()}`,
      title: form.title.trim(),
      subtitle: form.subtitle.trim() || null,
      imageUrl: form.imageUrl,
      linkType: form.linkType,
      linkTarget: form.linkType === "NONE" ? null : form.linkTarget.trim(),
      sortOrder: form.sortOrder,
      isActive: form.isActive,
      startDate: form.startDate ? new Date(form.startDate).toISOString() : null,
      endDate: form.endDate ? new Date(form.endDate).toISOString() : null,
    };
    const next = form.id
      ? banners.map((item) => (item.id === form.id ? banner : item))
      : [...banners, banner];
    await persist(next, form.id ? "BANNER_UPDATE" : "BANNER_CREATE", form.id ? "بنر ویرایش شد" : "بنر جدید ثبت شد و بلافاصله در خانه مشتری ظاهر می‌شود");
    setForm(null);
  }

  async function moveBanner(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= banners.length) return;
    const next = [...banners];
    const swapped = [
      ...next.slice(0, Math.min(index, target)),
      next[Math.max(index, target)],
      next[Math.min(index, target)],
      ...next.slice(Math.max(index, target) + 1),
    ];
    setBanners(swapped);
    await persist(
      swapped.map((item, order) => ({ ...item, sortOrder: order })),
      "BANNER_UPDATE",
      "ترتیب بنرها ذخیره شد",
    );
  }

  async function toggleActive(banner: BannerItem) {
    const next = banners.map((item) => (item.id === banner.id ? { ...item, isActive: !item.isActive } : item));
    setBanners(next);
    await persist(next, "BANNER_UPDATE", banner.isActive ? "بنر غیرفعال شد" : "بنر فعال شد");
  }

  async function deleteBanner(banner: BannerItem) {
    if (!window.confirm(`بنر «${banner.title}» حذف شود؟`)) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/admin/banners?id=${encodeURIComponent(banner.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = (await response.json()) as { ok?: boolean; banners?: BannerItem[]; error?: string };
      if (!response.ok || !data.ok) throw new Error(data.error ?? "خطا در حذف بنر");
      setBanners(data.banners ?? []);
      toast.success("بنر حذف شد");
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : "خطا در حذف بنر");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-[14px] font-black text-brand-navy">
            تبلیغات و اسلایدشو (بیلد ۰۲۰)
            <LiveBadge />
          </h3>
          <p className="mt-1 text-[11.5px] leading-5 text-slate-500">
            بنرهای فعال بلافاصله در اسلایدشو خانه مشتری می‌آیند (auto-play هر ۵ ثانیه). حداکثر ۱۰ بنر — عکس ۱۶:۹ زیر ۲۰۰ کیلوبایت.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={disabled || banners.length >= 10}
          onClick={() => setForm({ ...EMPTY_BANNER_FORM, sortOrder: banners.length })}
        >
          <Plus className="size-4" aria-hidden="true" />
          بنر جدید
        </Button>
      </div>

      {loading ? (
        <div aria-busy="true" className="h-24 animate-pulse rounded-2xl bg-slate-100" />
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-[12.5px] font-bold text-rose-800">
          {error}
        </div>
      ) : banners.length === 0 && !form ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
          <p className="text-[12.5px] font-bold text-slate-600">هنوز بنری ثبت نشده است.</p>
          <p className="mt-1 text-[11px] text-slate-400">سکشن اسلایدشو در خانه مشتری تا ثبت اولین بنر پنهان می‌ماند (بدون placeholder خالی).</p>
        </div>
      ) : null}

      {banners.length > 0 ? (
        <ul className="space-y-2">
          {banners.map((banner, index) => (
            <li key={banner.id} className="flex items-center gap-3 rounded-2xl border border-slate-200/80 p-2.5">
              <img src={banner.imageUrl} alt={`عکس بنر ${banner.title}`} className="h-12 w-20 shrink-0 rounded-lg border border-slate-100 object-cover" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-[12.5px] font-black text-brand-navy">
                  {banner.title}
                  {!banner.isActive ? (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[9.5px] font-extrabold text-slate-500">غیرفعال</span>
                  ) : null}
                </p>
                <p className="mt-0.5 truncate text-[10.5px] font-bold text-slate-500">
                  {BANNER_LINK_TYPE_FA[banner.linkType]}
                  {banner.linkTarget ? <span dir="ltr" className="mr-1.5 text-slate-400">{banner.linkTarget.slice(0, 40)}</span> : null}
                  <span className="mr-2 text-slate-400">ترتیب: {banner.sortOrder}</span>
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void moveBanner(index, -1)}
                  disabled={disabled || index === 0 || saving}
                  aria-label="انتقال بنر به بالا"
                  className="flex size-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => void moveBanner(index, 1)}
                  disabled={disabled || index === banners.length - 1 || saving}
                  aria-label="انتقال بنر به پایین"
                  className="flex size-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40"
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => void toggleActive(banner)}
                  disabled={disabled || saving}
                  aria-label={banner.isActive ? "غیرفعال‌سازی بنر" : "فعال‌سازی بنر"}
                  className="flex size-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40"
                >
                  {banner.isActive ? <Check className="size-4 text-emerald-600" aria-hidden="true" /> : <Minus className="size-4" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      id: banner.id,
                      title: banner.title,
                      subtitle: banner.subtitle ?? "",
                      imageUrl: banner.imageUrl,
                      linkType: banner.linkType,
                      linkTarget: banner.linkTarget ?? "",
                      sortOrder: banner.sortOrder,
                      isActive: banner.isActive,
                      startDate: banner.startDate ? banner.startDate.slice(0, 10) : "",
                      endDate: banner.endDate ? banner.endDate.slice(0, 10) : "",
                    })
                  }
                  disabled={disabled}
                  aria-label="ویرایش بنر"
                  className="flex size-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-40"
                >
                  ✎
                </button>
                <button
                  type="button"
                  onClick={() => void deleteBanner(banner)}
                  disabled={disabled || saving}
                  aria-label="حذف بنر"
                  className="flex size-8 items-center justify-center rounded-lg border border-rose-200 text-rose-500 disabled:opacity-40"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {form ? (
        <div className="mt-4 space-y-3 rounded-2xl border border-brand-teal/30 bg-brand-teal-light/30 p-4">
          <p className="text-[12.5px] font-black text-brand-navy">{form.id ? "ویرایش بنر" : "بنر جدید"}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="banner-title">عنوان بنر</Label>
              <Input
                id="banner-title"
                value={form.title}
                disabled={disabled}
                onChange={(event) => setForm({ ...form, title: event.target.value.slice(0, 120) })}
                className="mt-1.5 text-[13px]"
              />
            </div>
            <div>
              <Label htmlFor="banner-subtitle">زیرعنوان (اختیاری)</Label>
              <Input
                id="banner-subtitle"
                value={form.subtitle}
                disabled={disabled}
                onChange={(event) => setForm({ ...form, subtitle: event.target.value.slice(0, 200) })}
                className="mt-1.5 text-[13px]"
              />
            </div>
            <div>
              <Label htmlFor="banner-link-type">نوع لینک</Label>
              <select
                id="banner-link-type"
                value={form.linkType}
                disabled={disabled}
                onChange={(event) => setForm({ ...form, linkType: event.target.value as BannerLinkType })}
                className="mt-1.5 min-h-[40px] w-full rounded-md border border-input bg-white px-3 text-[13px]"
              >
                {Object.entries(BANNER_LINK_TYPE_FA).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="banner-link-target">
                {form.linkType === "EXTERNAL" ? "آدرس لینک خارجی (URL)" : form.linkType === "NONE" ? "مقصد (بدون لینک)" : "شناسه مقصد"}
              </Label>
              <Input
                id="banner-link-target"
                value={form.linkTarget}
                dir="ltr"
                disabled={disabled || form.linkType === "NONE"}
                placeholder={form.linkType === "SHOP" || form.linkType === "INSTALLER" || form.linkType === "POST" ? "شناسه پروفایل مقصد" : "https://"}
                onChange={(event) => setForm({ ...form, linkTarget: event.target.value.slice(0, 500) })}
                className="mt-1.5 text-[12.5px]"
              />
            </div>
            <div>
              <Label htmlFor="banner-start">شروع نمایش (اختیاری)</Label>
              <Input
                id="banner-start"
                type="date"
                value={form.startDate}
                disabled={disabled}
                onChange={(event) => setForm({ ...form, startDate: event.target.value })}
                className="mt-1.5 text-[13px]"
              />
            </div>
            <div>
              <Label htmlFor="banner-end">پایان نمایش (اختیاری)</Label>
              <Input
                id="banner-end"
                type="date"
                value={form.endDate}
                disabled={disabled}
                onChange={(event) => setForm({ ...form, endDate: event.target.value })}
                className="mt-1.5 text-[13px]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            {form.imageUrl ? (
              <img src={form.imageUrl} alt="پیش‌نمایش عکس بنر" className="h-16 w-28 rounded-lg border border-slate-200 object-cover" />
            ) : null}
            <label className="flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 text-[12px] font-bold text-slate-500 hover:border-brand-teal/50">
              {compressing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
              {form.imageUrl ? "تغییر عکس" : "انتخاب عکس (۱۶:۹)"}
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(event) => void handlePhoto(event.target.files?.[0])}
              />
            </label>
            <Switch
              checked={form.isActive}
              disabled={disabled}
              onCheckedChange={(checked) => setForm({ ...form, isActive: checked })}
              aria-label="فعال بودن بنر"
            />
            <span className="text-[11px] font-bold text-slate-500">{form.isActive ? "فعال" : "غیرفعال"}</span>
          </div>

          <div className="flex gap-2 pt-1">
            <Button type="button" size="sm" disabled={disabled || saving} onClick={() => void handleSave()}>
              {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Save className="size-4" aria-hidden="true" />}
              ذخیره بنر
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setForm(null)}>
              انصراف
            </Button>
          </div>
        </div>
      ) : null}

      <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] leading-5 text-slate-400">
        هر تغییر بنر در Audit Log ثبت می‌شود. کلیک بنر با نوع SHOP/INSTALLER/POST به پروفایل مقصد در همان اپ می‌رود و EXTERNAL با تأیید کاربر باز می‌شود.
      </p>
    </section>
  );
}

/* ────────────────────────────────────────────────
 * بیلد 026 — احراز هویت OTP + سرویس پیامک + صفحات قانونی
 * همه اعداد از PlatformSettings — صفر هاردکد
 * ──────────────────────────────────────────────── */

const AUTH_OTP_LENGTH_RANGE = { min: 4, max: 8 };
const AUTH_TTL_RANGE = { min: 30, max: 600 };
const AUTH_COOLDOWN_RANGE = { min: 15, max: 300 };
const AUTH_ATTEMPTS_RANGE = { min: 2, max: 10 };
const AUTH_RATE_HOUR_RANGE = { min: 1, max: 20 };
const AUTH_RATE_DAY_RANGE = { min: 2, max: 50 };
const AUTH_RATE_IP_RANGE = { min: 5, max: 100 };
const AUTH_LOCKOUT_RANGE = { min: 1, max: 1440 };

const RECOVERY_METHOD_LABELS: Record<string, string> = {
  NATIONAL_ID: "کد ملی",
  OTP: "کد تأیید پیامکی",
  BOTH: "کد ملی یا کد پیامکی",
};

const SMS_PROVIDER_LABELS: Record<string, string> = {
  NONE: "غیرفعال",
  SANDBOX: "حالت آزمایشی",
  KAVENEGAR: "کاوه‌نگار",
  SMSIR: "اسمس‌آی‌آر",
  FARAZSMS: "فراز اس‌ام‌اس",
  CUSTOM: "سرویس سفارشی",
};

const SMS_STATUS_LABELS: Record<string, string> = {
  UNCONFIGURED: "پیکربندی نشده — کلید API در متغیرهای محیطی نیست",
  READY: "آماده — کلید API از متغیرهای محیطی خوانده شد",
  SANDBOX: "حالت آزمایشی — کد در لاگ سرور چاپ می‌شود",
};

/** کارت تنظیمات کامل احراز هویت OTP — بیلد 026 */
function AuthOtpSettingsCard({
  settings,
  canManage,
  patchAuth,
  patch,
}: {
  settings: PlatformSettings;
  canManage: boolean;
  patchAuth: (update: Partial<PlatformSettings["auth"]>) => void;
  patch: (update: Partial<PlatformSettings>) => void;
}) {
  const auth = settings.auth;
  return (
    <SettingsCard title="احراز هویت با کد پیامکی (OTP) — بیلد ۰۲۶" live>
      <div className="space-y-3">
        <ToggleRow
          id="otp-master"
          label="ورود و ثبت‌نام با کد تأیید پیامکی (کلید سراسری)"
          description="خاموش (پیش‌فرض): ورود/ثبت‌نام با «موبایل + کد ملی + رمز عبور». روشن: جریان کد تأیید — سوئیچ‌های زیر فقط وقتی این کلید روشن است اثر دارند."
          checked={auth.otpEnabled}
          disabled={!canManage}
          onCheckedChange={(checked) => {
            patchAuth({ otpEnabled: checked });
            // همگام‌سازی با فیلد قدیمی otpEnabled (سازگاری UI)
            patch({ otpEnabled: checked });
          }}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <ToggleRow id="otp-signup" label="OTP در ثبت‌نام" description="ثبت‌نام پس از تأیید کد پیامکی انجام شود" checked={auth.signupOtpEnabled} disabled={!canManage || !auth.otpEnabled} onCheckedChange={(checked) => patchAuth({ signupOtpEnabled: checked })} />
          <ToggleRow id="otp-login" label="OTP در ورود" description="ورود با شماره + کد (انتخاب نقش برای حساب چندنقشی)" checked={auth.loginOtpEnabled} disabled={!canManage || !auth.otpEnabled} onCheckedChange={(checked) => patchAuth({ loginOtpEnabled: checked })} />
          <ToggleRow id="otp-recovery" label="OTP در بازیابی رمز" description="بازیابی رمز با کد پیامکی — طبق روش انتخابی زیر" checked={auth.recoveryOtpEnabled} disabled={!canManage || !auth.otpEnabled} onCheckedChange={(checked) => patchAuth({ recoveryOtpEnabled: checked })} />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="auth-recovery-method">روش بازیابی رمز عبور</Label>
            <select
              id="auth-recovery-method"
              value={auth.recoveryMethod}
              disabled={!canManage}
              onChange={(event) => patchAuth({ recoveryMethod: event.target.value as "NATIONAL_ID" | "OTP" | "BOTH" })}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              {(Object.keys(RECOVERY_METHOD_LABELS) as Array<"NATIONAL_ID" | "OTP" | "BOTH">).map((method) => (
                <option key={method} value={method}>{RECOVERY_METHOD_LABELS[method]}</option>
              ))}
            </select>
            <p className="mt-1 text-[10px] leading-4 text-slate-400">
              روش فعلی: {RECOVERY_METHOD_LABELS[auth.recoveryMethod]} — تغییر روش فوراً در وب و موبایل اعمال می‌شود
            </p>
          </div>
          <ToggleRow
            id="auth-terms-required"
            label="پذیرش قوانین در ثبت‌نام اجباری باشد"
            description="ثبت‌نام بدون تیک «قوانین را می‌پذیرم» رد می‌شود؛ نسخه و تاریخ پذیرش روی حساب ثبت می‌شود."
            checked={auth.requireTermsAcceptance}
            disabled={!canManage}
            onCheckedChange={(checked) => patchAuth({ requireTermsAcceptance: checked })}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <NumberField id="auth-otp-length" label="طول کد تأیید" value={auth.otpLength} range={AUTH_OTP_LENGTH_RANGE} disabled={!canManage} onChange={(value) => patchAuth({ otpLength: value })} suffix="رقم" />
          <NumberField id="auth-ttl" label="اعتبار کد" value={auth.otpTtlSeconds} range={AUTH_TTL_RANGE} disabled={!canManage} onChange={(value) => patchAuth({ otpTtlSeconds: value })} suffix="ثانیه" />
          <NumberField id="auth-cooldown" label="فاصله ارسال مجدد" value={auth.resendCooldownSeconds} range={AUTH_COOLDOWN_RANGE} disabled={!canManage} onChange={(value) => patchAuth({ resendCooldownSeconds: value })} suffix="ثانیه" />
          <NumberField id="auth-attempts" label="حداکثر تلاش هر کد" value={auth.maxAttempts} range={AUTH_ATTEMPTS_RANGE} disabled={!canManage} onChange={(value) => patchAuth({ maxAttempts: value })} suffix="بار" />
          <NumberField id="auth-rate-hour" label="سقف ارسال در ساعت هر شماره" value={auth.maxPerHourPerPhone} range={AUTH_RATE_HOUR_RANGE} disabled={!canManage} onChange={(value) => patchAuth({ maxPerHourPerPhone: value })} suffix="کد" />
          <NumberField id="auth-rate-day" label="سقف ارسال در روز هر شماره" value={auth.maxPerDayPerPhone} range={AUTH_RATE_DAY_RANGE} disabled={!canManage} onChange={(value) => patchAuth({ maxPerDayPerPhone: value })} suffix="کد" />
          <NumberField id="auth-rate-ip" label="سقف ارسال در ساعت هر IP" value={auth.maxPerHourPerIp} range={AUTH_RATE_IP_RANGE} disabled={!canManage} onChange={(value) => patchAuth({ maxPerHourPerIp: value })} suffix="کد" />
          <NumberField id="auth-lockout" label="مدت قفل موقت پس از تلاش زیاد" value={auth.lockoutMinutes} range={AUTH_LOCKOUT_RANGE} disabled={!canManage} onChange={(value) => patchAuth({ lockoutMinutes: value })} suffix="دقیقه" />
        </div>

        <ToggleRow
          id="auth-force-logout"
          label="پس از بازیابی رمز، همه نشست‌های قبلی باطل شود"
          description="پیش‌فرض روشن — امنیت حساب کاربر پس از هر بازیابی تضمین می‌شود."
          checked={auth.forceLogoutAllSessionsOnReset}
          disabled={!canManage}
          onCheckedChange={(checked) => patchAuth({ forceLogoutAllSessionsOnReset: checked })}
        />
        <ToggleRow
          id="legal-reaccept"
          label="پذیرش مجدد قوانین پس از تغییر نسخه"
          description="در صورت تغییر نسخه صفحات قانونی، در ورود بعدی از کاربر پذیرش مجدد خواسته شود."
          checked={settings.requireTermsReAcceptanceOnVersionChange}
          disabled={!canManage}
          onCheckedChange={(checked) => patch({ requireTermsReAcceptanceOnVersionChange: checked })}
        />
        <p className="text-[11px] leading-6 text-slate-400">
          امنیت: کد تأیید هرگز خام ذخیره نمی‌شود (هش scrypt + مقایسه امن)؛ پاسخ‌های عمومی ضد-شمارش؛ لاگ کامل OTP در Audit.
        </p>
      </div>
    </SettingsCard>
  );
}

/** کارت تنظیمات سرویس پیامک — بیلد 026؛ کلید API فقط از env */
function SmsSettingsCard({
  settings,
  canManage,
  patchSms,
}: {
  settings: PlatformSettings;
  canManage: boolean;
  patchSms: (update: Partial<PlatformSettings["sms"]>) => void;
}) {
  const sms = settings.sms;
  const [testPhone, setTestPhone] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  async function handleTestSend() {
    if (!/^09\d{9}$/.test(testPhone.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/\D/g, ""))) {
      setTestResult("شماره موبایل معتبر نیست");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const response = await fetch("/api/admin/settings/sms-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: testPhone }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string; message?: string; sandbox?: boolean };
      setTestResult(data.ok ? (data.message ?? "تست ارسال انجام شد (کد در لاگ سرور)") : (data.error ?? "خطا در تست ارسال"));
    } catch {
      setTestResult("خطای ارتباط با سرور");
    } finally {
      setTesting(false);
    }
  }

  return (
    <SettingsCard title="سرویس پیامک — بیلد ۰۲۶" live>
      <div className="space-y-4">
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11.5px] leading-6 text-amber-800">
          🔒 امنیت: کلید API سرویس پیامک فقط از متغیرهای محیطی سرور (SMS_API_KEY و SMS_PROVIDER) خوانده می‌شود و هرگز
          در دیتابیس یا پنل ذخیره/نمایش داده نمی‌شود. ادمین فقط سرویس، شماره فرستنده و قالب را انتخاب می‌کند.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="sms-mode">حالت پیامک</Label>
            <select
              id="sms-mode"
              value={sms.smsMode}
              disabled={!canManage}
              onChange={(event) => patchSms({ smsMode: event.target.value as "SANDBOX" | "LIVE" })}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              <option value="SANDBOX">SANDBOX — کد ثابت آزمایشی، بدون ارسال واقعی</option>
              <option value="LIVE">LIVE — ارسال واقعی با سرویس انتخابی</option>
            </select>
          </div>
          <div>
            <Label htmlFor="sms-provider">سرویس پیامک</Label>
            <select
              id="sms-provider"
              value={sms.provider}
              disabled={!canManage}
              onChange={(event) => patchSms({ provider: event.target.value as PlatformSettings["sms"]["provider"] })}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-[13px] outline-none focus:border-brand-teal"
            >
              {(Object.keys(SMS_PROVIDER_LABELS) as Array<keyof typeof SMS_PROVIDER_LABELS>).map((provider) => (
                <option key={provider} value={provider}>{SMS_PROVIDER_LABELS[provider]}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="sms-sender">شماره فرستنده</Label>
            <Input
              id="sms-sender"
              dir="ltr"
              value={sms.senderNumber}
              disabled={!canManage}
              onChange={(event) => patchSms({ senderNumber: event.target.value })}
              className="mt-1.5 text-[13px]"
              placeholder="مثلاً 10008663"
            />
          </div>
          <div>
            <Label htmlFor="sms-template">شناسه قالب کد تأیید (otpTemplateId)</Label>
            <Input
              id="sms-template"
              dir="ltr"
              value={sms.otpTemplateId}
              disabled={!canManage}
              onChange={(event) => patchSms({ otpTemplateId: event.target.value })}
              className="mt-1.5 text-[13px]"
              placeholder="شناسه قالب در سرویس پیامک"
            />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11.5px] font-black text-brand-navy">
            وضعیت سرویس (فقط-خواندنی):{" "}
            <span className={sms.providerStatus === "READY" ? "text-emerald-600" : sms.providerStatus === "SANDBOX" ? "text-sky-600" : "text-rose-600"}>
              {SMS_STATUS_LABELS[sms.providerStatus] ?? sms.providerStatus}
            </span>
          </p>
          <p className="mt-1 text-[10.5px] leading-5 text-slate-400">
            اگر سرویس انتخابی بدون کلید env باشد، ارسال واقعی با پیام روشن «سرویس پیامک پیکربندی نشده» رد می‌شود.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <Label htmlFor="sms-test-phone">تست ارسال به شماره خودم</Label>
          <div className="mt-1.5 flex gap-2">
            <Input
              id="sms-test-phone"
              dir="ltr"
              inputMode="tel"
              value={testPhone}
              disabled={!canManage || testing}
              onChange={(event) => setTestPhone(event.target.value)}
              className="text-[13px]"
              placeholder="09xxxxxxxxx"
            />
            <button
              type="button"
              onClick={() => void handleTestSend()}
              disabled={!canManage || testing}
              className="min-h-[40px] shrink-0 rounded-xl bg-brand-teal px-4 text-[12px] font-black text-white disabled:opacity-60"
            >
              {testing ? "در حال ارسال..." : "تست ارسال"}
            </button>
          </div>
          {testResult ? <p className="mt-2 text-[11.5px] font-bold text-slate-600">{testResult}</p> : null}
        </div>
      </div>
    </SettingsCard>
  );
}

/* ── بیلد 026 — کارت ویرایش صفحات قانونی (CMS) ── */

interface LegalAdminPage {
  slug: string;
  title: string;
  body: string;
  version: string;
  isPublished: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
  isNew: boolean;
}

const LEGAL_SLUG_LABELS: Record<string, string> = {
  terms: "قوانین و شرایط استفاده",
  privacy: "حریم خصوصی",
  returns: "شرایط بازگشت کالا",
  about: "درباره نیروکار",
  faq: "پرسش‌های متداول",
};

/** ویرایشگر متن ساده — پاراگراف؛ بدون HTML خام (sanitize در سرور هم انجام می‌شود) */
function LegalPagesCard({ canManage }: { canManage: boolean }) {
  const [pages, setPages] = useState<LegalAdminPage[] | null>(null);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ title: string; body: string; version: string; isPublished: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  function load() {
    fetch("/api/admin/legal")
      .then((response) => response.json())
      .then((data: { ok: boolean; pages?: LegalAdminPage[] }) => {
        if (data.ok && data.pages) setPages(data.pages);
      })
      .catch(() => setMessage("خطا در بارگذاری صفحات قانونی"));
  }

  useEffect(() => {
    load();
  }, []);

  function openEditor(page: LegalAdminPage) {
    setOpenSlug(page.slug);
    setDraft({ title: page.title, body: page.body, version: page.version, isPublished: page.isPublished });
    setMessage(null);
  }

  async function save() {
    if (!openSlug || !draft) return;
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/legal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: openSlug, ...draft }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string };
      if (data.ok) {
        setMessage("ذخیره شد — بلافاصله در وب و موبایل دیده می‌شود");
        setOpenSlug(null);
        setDraft(null);
        load();
      } else {
        setMessage(data.error ?? "خطا در ذخیره");
      }
    } catch {
      setMessage("خطای ارتباط با سرور");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsCard title="صفحات قانونی (CMS) — بیلد ۰۲۶" live>
      <div className="space-y-3">
        <p className="text-[11.5px] leading-6 text-slate-500">
          ویرایشگر متن ساده (پاراگراف) — HTML خام پذیرفته نمی‌شود و سمت سرور هم sanitize می‌شود.
          ویرایش بلافاصله در «قوانین» منوی همه نقش‌ها (وب و موبایل) دیده می‌شود.
        </p>
        {pages === null ? (
          <p className="text-[12px] text-slate-400">در حال بارگذاری...</p>
        ) : (
          <ul className="space-y-2">
            {pages.map((page) => (
              <li key={page.slug} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[13px] font-black text-brand-navy">{page.title}</p>
                    <p className="mt-0.5 text-[10.5px] text-slate-400">
                      slug: <span dir="ltr">{page.slug}</span>
                      {" — "}
                      {page.isPublished ? "منتشر شده" : "پیش‌نویس"}
                      {page.updatedAt ? ` — آخرین ویرایش: ${page.updatedByName ?? "-"}` : " — بدون ویرایش"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openEditor(page)}
                      className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 text-[11.5px] font-extrabold text-brand-navy hover:bg-slate-50"
                    >
                      ویرایش
                    </button>
                    <a
                      href={`#/legal/${page.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-h-[36px] items-center rounded-lg border border-slate-200 bg-white px-3 text-[11.5px] font-extrabold text-brand-teal hover:bg-slate-50"
                    >
                      مشاهده
                    </a>
                  </div>
                </div>
                {openSlug === page.slug && draft ? (
                  <div className="mt-3 space-y-2.5 border-t border-slate-100 pt-3">
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div>
                        <Label htmlFor={`legal-title-${page.slug}`}>عنوان</Label>
                        <Input
                          id={`legal-title-${page.slug}`}
                          value={draft.title}
                          disabled={!canManage || saving}
                          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                          className="mt-1 text-[13px]"
                        />
                      </div>
                      <div>
                        <Label htmlFor={`legal-version-${page.slug}`}>نسخه</Label>
                        <Input
                          id={`legal-version-${page.slug}`}
                          dir="ltr"
                          value={draft.version}
                          disabled={!canManage || saving}
                          onChange={(event) => setDraft({ ...draft, version: event.target.value })}
                          className="mt-1 text-[13px]"
                        />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor={`legal-body-${page.slug}`}>متن (هر خط خالی = پاراگراف جدید)</Label>
                      <textarea
                        id={`legal-body-${page.slug}`}
                        rows={7}
                        value={draft.body}
                        disabled={!canManage || saving}
                        onChange={(event) => setDraft({ ...draft, body: event.target.value })}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-[13px] leading-7 outline-none focus:border-brand-teal"
                      />
                    </div>
                    <ToggleRow
                      id={`legal-published-${page.slug}`}
                      label="منتشر شده باشد"
                      description="غیرمنتشر در مسیر عمومی «صفحه هنوز منتشر نشده» می‌دهد."
                      checked={draft.isPublished}
                      disabled={!canManage || saving}
                      onCheckedChange={(checked) => setDraft({ ...draft, isPublished: checked })}
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void save()}
                        disabled={!canManage || saving}
                        className="min-h-[40px] rounded-xl bg-brand-teal px-4 text-[12px] font-black text-white disabled:opacity-60"
                      >
                        {saving ? "در حال ذخیره..." : "ذخیره و انتشار"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setOpenSlug(null); setDraft(null); }}
                        className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-[12px] font-black text-slate-500"
                      >
                        انصراف
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {message ? <p className="text-[12px] font-bold text-brand-teal">{message}</p> : null}
      </div>
    </SettingsCard>
  );
}
