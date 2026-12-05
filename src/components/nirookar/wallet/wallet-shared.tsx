"use client";

/**
 * اجزای مشترک کیف پول یکپارچه ۳ نقش — بیلد 023.
 *
 * کارت‌های KPI، کارت شبا (ثبت/ویرایش با تأیید ادمین)، بخش درخواست تسویه،
 * فهرست درخواست‌های تسویه و دفتر تراکنش Append-Only بین تب نصاب و تب فروشگاه
 * مشترک است؛ تب مشتری فقط از KPI و دفتر تراکنش استفاده می‌کند.
 * همه خطاهای فارسی سرور عیناً به کاربر نمایش داده می‌شوند — هیچ پیام جعلی نیست.
 */

import { Banknote, Landmark, Loader2, RefreshCw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";
import { formatJalaliDate } from "@shared/membership";
import { normalizeDigits, validateSheba } from "@shared/validation";

import { formatToman } from "@/components/nirookar/orders/order-bits";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  requestWalletWithdrawal,
  saveWalletSheba,
  type WalletLedgerRow,
  type WalletShebaData,
  type WalletWithdrawalRow,
  type WalletWithdrawalRules,
} from "@/services/wallet-api";

/* ─────────── حالت‌های بارگذاری و خطا ─────────── */

/** اسکلت بارگذاری کیف پول */
export function WalletLoading({ label = "در حال بارگذاری کیف پول" }: { label?: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex h-44 items-center justify-center rounded-3xl border border-slate-200/80 bg-white">
      <Loader2 className="size-6 animate-spin text-brand-teal" aria-hidden="true" />
    </div>
  );
}

/** حالت خطای خواندن کیف پول + تلاش دوباره */
export function WalletErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-3xl border border-rose-200 bg-rose-50 p-5">
      <p className="text-sm font-bold text-rose-800">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="flex min-h-[44px] items-center gap-2 rounded-xl border border-rose-300 bg-white px-4 text-[12.5px] font-extrabold text-rose-700 transition-colors hover:bg-rose-100"
      >
        <RefreshCw className="size-4" aria-hidden="true" />
        تلاش دوباره
      </button>
    </div>
  );
}

/* ─────────── کارت‌های KPI ─────────── */

export type WalletKpiAccent = "emerald" | "amber" | "teal";

const KPI_TONES: Record<WalletKpiAccent, string> = {
  emerald: "border-emerald-200/80 bg-emerald-50/60",
  amber: "border-amber-200/80 bg-amber-50/60",
  teal: "border-teal-200/80 bg-teal-50/60",
};

export interface WalletKpiItem {
  key: string;
  label: string;
  value: string;
  accent: WalletKpiAccent;
  icon: LucideIcon;
}

/** سه کارت بالایی کیف پول — تُن‌های emerald / amber / teal */
export function WalletKpiCards({ items }: { items: WalletKpiItem[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {items.map((card) => {
        const Icon = card.icon;
        return (
          <div key={card.key} className={cn("rounded-2xl border p-4 shadow-sm", KPI_TONES[card.accent])}>
            <div className="flex items-center gap-1.5">
              <Icon className="size-3.5" aria-hidden="true" />
              <p className="text-[11.5px] font-bold text-slate-500">{card.label}</p>
            </div>
            <p className="mt-1.5 text-[17px] font-black text-brand-navy">{card.value}</p>
          </div>
        );
      })}
    </div>
  );
}

/* ─────────── فیلد ورودی مشترک (شبا / نام صاحب حساب / مبلغ) ─────────── */

interface WalletInputFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  dir?: "ltr" | "rtl";
  mono?: boolean;
  placeholder?: string;
  error?: string | null;
  hint?: string;
  inputMode?: "text" | "numeric" | "decimal";
}

function WalletInputField({ id, label, value, onChange, dir = "rtl", mono = false, placeholder, error, hint, inputMode }: WalletInputFieldProps) {
  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-bold text-brand-navy">
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        dir={dir}
        inputMode={inputMode}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(
          "h-12 w-full rounded-xl border bg-white px-4 text-[14px] text-slate-900 outline-none transition-shadow placeholder:text-slate-400",
          mono && "font-mono tracking-wide",
          error
            ? "border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
            : "border-slate-200 focus:border-brand-teal focus:ring-2 focus:ring-brand-teal/15",
        )}
      />
      {hint && !error ? <p className="mt-1.5 text-[11px] text-slate-400">{hint}</p> : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/* ─────────── کارت شبا ─────────── */

/**
 * کارت شماره شبا — ثبت اولیه، ویرایش و وضعیت تأیید ادمین.
 * ثبت/ویرایش شبا با PATCH واقعی؛ تأیید فقط توسط ادمین انجام می‌شود
 * و پس از ویرایش، وضعیت به «در انتظار تأیید» برمی‌گردد.
 */
export function ShebaCard({ sheba, onChanged }: { sheba: WalletShebaData | null; onChanged: () => Promise<void> | void }) {
  const configured = Boolean(sheba?.configured && sheba?.shebaNumber);
  const [open, setOpen] = useState(false);
  const [shebaInput, setShebaInput] = useState("");
  const [holderInput, setHolderInput] = useState("");
  const [shebaError, setShebaError] = useState<string | null>(null);
  const [holderError, setHolderError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const editingVerified = Boolean(sheba?.configured && sheba?.verified);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setShebaInput(sheba?.shebaNumber ?? "");
      setHolderInput(sheba?.holderName ?? "");
      setShebaError(null);
      setHolderError(null);
      setServerError(null);
    }
  }

  async function handleSubmit() {
    setServerError(null);
    setShebaError(null);
    setHolderError(null);

    const shebaCheck = validateSheba(shebaInput);
    if (!shebaCheck.ok) {
      setShebaError(shebaCheck.message ?? "شماره شبا معتبر نیست.");
      return;
    }
    const holder = holderInput.trim();
    if (holder.length < 3) {
      setHolderError("نام صاحب حساب باید حداقل ۳ کاراکتر باشد.");
      return;
    }

    setSaving(true);
    try {
      const result = await saveWalletSheba(shebaInput.trim(), holder);
      setSavedNotice(result.notice || "شماره شبا ثبت شد و در انتظار تأیید ادمین است.");
      setOpen(false);
      await onChanged();
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "خطا در ثبت شماره شبا");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5" aria-label="شماره شبا">
      <div className="mb-3 flex items-center gap-2">
        <Landmark className="size-4 text-brand-teal" aria-hidden="true" />
        <h2 className="text-[14px] font-black text-brand-navy">شماره شبا برای دریافت تسویه</h2>
      </div>

      {savedNotice ? (
        <p role="status" className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-bold leading-6 text-emerald-800">
          {savedNotice}
        </p>
      ) : null}

      {/* ثبت‌نشده — بنر نارنجی و دکمه ثبت */}
      {!configured ? (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5 rounded-xl border border-orange-300 bg-orange-50 p-3.5 text-[12.5px] font-bold leading-6 text-orange-800">
            <span aria-hidden="true" className="text-base">⚠️</span>
            برای دریافت پول، ابتدا شبا را ثبت و تأیید کنید
          </div>
          <button
            type="button"
            onClick={() => handleOpenChange(true)}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-brand-teal bg-brand-teal px-4 text-[13px] font-extrabold text-white shadow-sm transition-colors hover:bg-brand-teal-dark"
          >
            💳 ثبت شماره شبا
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold",
                sheba?.verified
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-amber-200 bg-amber-50 text-amber-700",
              )}
            >
              {sheba?.verified ? "✔ تأییدشده" : "در انتظار تأیید ادمین"}
            </span>
            {sheba?.verifiedAt ? (
              <span className="text-[10.5px] text-slate-400">تاریخ تأیید: {formatJalaliDate(sheba.verifiedAt)}</span>
            ) : null}
          </div>
          <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-brand-slate-light/40 p-3.5">
            <p dir="ltr" className="font-mono text-[13.5px] font-bold tracking-wide text-brand-navy">
              {sheba?.shebaNumber}
            </p>
            {sheba?.holderName ? (
              <p className="text-[11.5px] font-bold text-slate-500">صاحب حساب: {sheba.holderName}</p>
            ) : null}
          </div>
          {!sheba?.verified ? (
            <p className="text-[11px] leading-5 text-slate-500">
              شماره شبا ثبت شده است؛ تأیید نهایی توسط ادمین انجام می‌شود و پس از آن می‌توانید درخواست تسویه ثبت کنید.
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => handleOpenChange(true)}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-[12.5px] font-extrabold text-brand-navy transition-colors hover:border-brand-teal/50 hover:bg-brand-slate-light/60"
          >
            ✏️ ویرایش شبا
          </button>
        </div>
      )}

      {/* دیالوگ ثبت/ویرایش شبا */}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto rounded-3xl sm:max-w-lg">
          <DialogHeader className="text-right">
            <DialogTitle className="text-brand-navy">{configured ? "ویرایش شماره شبا" : "ثبت شماره شبا"}</DialogTitle>
            <DialogDescription className="text-right leading-6">
              تأیید شبای ثبت‌شده توسط ادمین انجام می‌شود — پس از تأیید، درخواست تسویه می‌توانید ثبت کنید.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5">
            {editingVerified ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11.5px] font-bold leading-5 text-amber-800">
                تغییر شبا، وضعیت تأیید را به «در انتظار تأیید ادمین» برمی‌گرداند.
              </p>
            ) : null}
            <WalletInputField
              id="wallet-sheba-number"
              label="شماره شبا *"
              value={shebaInput}
              onChange={setShebaInput}
              dir="ltr"
              mono
              placeholder="IR..."
              inputMode="text"
              error={shebaError}
              hint="۲۶ کاراکتر، شروع با IR — صحت‌سنجی خودکار انجام می‌شود."
            />
            <WalletInputField
              id="wallet-sheba-holder"
              label="نام صاحب حساب *"
              value={holderInput}
              onChange={setHolderInput}
              dir="rtl"
              placeholder="مثال: علی محمدی"
              error={holderError}
              hint="نام باید دقیقاً مطابق اطلاعات حساب بانکی باشد."
            />
            {serverError ? (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-bold leading-6 text-rose-700">
                {serverError}
              </p>
            ) : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={saving}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl border border-brand-teal bg-brand-teal px-4 text-[13px] font-extrabold text-white shadow-sm transition-colors hover:bg-brand-teal-dark disabled:cursor-not-allowed disabled:opacity-70"
              >
                {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                ذخیره شبا
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex min-h-[44px] items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 text-[12.5px] font-extrabold text-slate-600 transition-colors hover:bg-slate-50"
              >
                انصراف
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/* ─────────── بخش درخواست تسویه ─────────── */

/**
 * بخش درخواست تسویه شبا — فقط برای نقش‌های دارای قواعد تسویه (نصاب/فروشگاه).
 * پیش‌بازبینی کلاینت + خطای دقیق سرور عیناً نمایش داده می‌شود؛
 * کلید idempotency هر بار باز شدن دیالوگ یک‌بار ساخته می‌شود.
 */
export function WithdrawalSection({
  rules,
  availableBalance,
  shebaVerified,
  onReload,
}: {
  rules: WalletWithdrawalRules;
  availableBalance: number;
  shebaVerified: boolean;
  onReload: () => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [precheckError, setPrecheckError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setAmount(String(availableBalance));
      setIdempotencyKey(typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
      setPrecheckError(null);
      setServerError(null);
    }
  }

  function parseAmount(): number {
    const cleaned = normalizeDigits(amount).replace(/[^\d]/g, "");
    return cleaned ? Number(cleaned) : 0;
  }

  async function handleSubmit() {
    setPrecheckError(null);
    setServerError(null);

    const value = parseAmount();
    if (!value || value <= 0) {
      setPrecheckError("مبلغ تسویه را وارد کنید.");
      return;
    }
    if (rules.pendingRequests > 0) {
      setPrecheckError("شما درخواست در انتظار دارید؛ تا تسویه قبلی نتیجه نگیرد، درخواست جدید ثبت نمی‌شود.");
      return;
    }
    if (value % rules.roundToToman !== 0) {
      setPrecheckError(`مبلغ باید مضرب ${toPersianDigits(rules.roundToToman)} تومان باشد.`);
      return;
    }
    if (value < rules.minAmount) {
      setPrecheckError(`حداقل مبلغ تسویه ${formatToman(rules.minAmount)} است.`);
      return;
    }
    if (value > rules.maxPerRequest) {
      setPrecheckError(`حداکثر مبلغ هر درخواست ${formatToman(rules.maxPerRequest)} است.`);
      return;
    }
    if (value > availableBalance) {
      setPrecheckError("مبلغ از موجودی قابل برداشت شما بیشتر است.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await requestWalletWithdrawal(value, idempotencyKey);
      setSuccessNotice(result.notice || "درخواست تسویه ثبت شد و در انتظار تأیید ادمین است.");
      setOpen(false);
      await onReload();
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "خطا در ثبت درخواست تسویه");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5" aria-label="درخواست تسویه">
      <div className="mb-3 flex items-center gap-2">
        <Banknote className="size-4 text-emerald-600" aria-hidden="true" />
        <h2 className="text-[14px] font-black text-brand-navy">درخواست تسویه شبا</h2>
      </div>

      {successNotice ? (
        <p role="status" className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] font-bold leading-6 text-emerald-800">
          {successNotice}
        </p>
      ) : null}

      {/* تسویه غیرفعال — اعلان صادقانه */}
      {rules.enabled === false ? (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-[12px] font-bold leading-6 text-slate-600">
          تسویه شبا فعلاً غیرفعال است.
        </p>
      ) : (
        <div className="space-y-3">
          {rules.pendingRequests > 0 ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] font-bold leading-6 text-amber-800">
              {rules.pendingRequests === 1
                ? "شما یک درخواست در انتظار دارید. تا تسویه قبلی نتیجه نگیرد، درخواست جدید نمی‌توانید ثبت کنید."
                : `شما ${toPersianDigits(rules.pendingRequests)} درخواست در انتظار دارید. تا تسویه قبلی نتیجه نگیرد، درخواست جدید نمی‌توانید ثبت کنید.`}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => handleOpenChange(true)}
            disabled={!shebaVerified || rules.pendingRequests > 0}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-emerald-600 bg-emerald-600 px-4 text-[13px] font-extrabold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
          >
            💳 درخواست تسویه
          </button>
          {!shebaVerified ? (
            <p className="text-[11px] font-bold text-amber-700">ابتدا شبا را ثبت و تأیید کنید.</p>
          ) : null}
        </div>
      )}

      {/* دیالوگ درخواست تسویه */}
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto rounded-3xl sm:max-w-lg">
          <DialogHeader className="text-right">
            <DialogTitle className="text-brand-navy">درخواست تسویه</DialogTitle>
            <DialogDescription className="text-right leading-6">
              مبلغ درخواستی از موجودی قابل برداشت کسر و به شبای تأییدشده شما واریز می‌شود.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5">
            <WalletInputField
              id="wallet-withdrawal-amount"
              label="مبلغ تسویه (تومان) *"
              value={amount}
              onChange={setAmount}
              dir="ltr"
              inputMode="numeric"
            />

            {/* چیپ‌های سریع */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAmount(String(rules.minAmount))}
                className="flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[11.5px] font-extrabold text-brand-navy transition-colors hover:border-brand-teal/50 hover:bg-brand-slate-light/60"
              >
                حداقل ({formatToman(rules.minAmount)})
              </button>
              <button
                type="button"
                onClick={() => setAmount(String(availableBalance))}
                className="flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[11.5px] font-extrabold text-brand-navy transition-colors hover:border-brand-teal/50 hover:bg-brand-slate-light/60"
              >
                کل موجودی ({formatToman(availableBalance)})
              </button>
            </div>

            {/* خلاصه قواعد تسویه */}
            <div className="grid grid-cols-1 gap-1.5 rounded-2xl border border-slate-200 bg-brand-slate-light/40 p-3 text-[11.5px] font-bold leading-5 text-slate-600 sm:grid-cols-2">
              <span>حداقل: {formatToman(rules.minAmount)}</span>
              <span>مضرب: {formatToman(rules.roundToToman)}</span>
              <span>حداکثر: {formatToman(rules.maxPerRequest)}</span>
              <span>زمان پرداخت: {rules.processingDays}</span>
            </div>

            {precheckError ? (
              <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] font-bold leading-6 text-amber-800">
                {precheckError}
              </p>
            ) : null}
            {serverError ? (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-bold leading-6 text-rose-700">
                {serverError}
              </p>
            ) : null}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitting}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl border border-emerald-600 bg-emerald-600 px-4 text-[13px] font-extrabold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                ثبت درخواست تسویه
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex min-h-[44px] items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 text-[12.5px] font-extrabold text-slate-600 transition-colors hover:bg-slate-50"
              >
                انصراف
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}

/* ─────────── فهرست درخواست‌های تسویه ─────────── */

const WITHDRAWAL_STATUS_BADGE: Record<string, { label: string; tone: string }> = {
  PENDING: { label: "در انتظار ادمین", tone: "border-amber-200 bg-amber-50 text-amber-700" },
  APPROVED: { label: "تأییدشده", tone: "border-teal-200 bg-teal-50 text-teal-700" },
  REJECTED: { label: "ردشده", tone: "border-rose-200 bg-rose-50 text-rose-700" },
  SENT: { label: "واریز شد", tone: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  FAILED: { label: "ناموفق", tone: "border-rose-200 bg-rose-50 text-rose-600" },
};

/** فهرست درخواست‌های تسویه با وضعیت و تاریخ‌های شمسی */
export function WithdrawalsList({ withdrawals }: { withdrawals: WalletWithdrawalRow[] }) {
  if (withdrawals.length === 0) return null;

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5" aria-label="درخواست‌های تسویه">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-black text-brand-navy">📋 درخواست‌های تسویه ({toPersianDigits(withdrawals.length)} ردیف)</h2>
      </div>
      <ul className="scrollbar-thin max-h-96 space-y-2 overflow-y-auto">
        {withdrawals.map((row) => {
          const badge = WITHDRAWAL_STATUS_BADGE[row.status] ?? { label: row.status, tone: "border-slate-200 bg-slate-50 text-slate-500" };
          return (
            <li key={row.id} className="rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-black text-brand-navy">{formatToman(row.amount)}</span>
                <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-bold", badge.tone)}>
                  {badge.label}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-slate-400">
                <span>تاریخ درخواست: {formatJalaliDate(row.requestedAt)}</span>
                {row.decidedAt ? <span>بررسی ادمین: {formatJalaliDate(row.decidedAt)}</span> : null}
                {row.sentAt ? <span>واریز: {formatJalaliDate(row.sentAt)}</span> : null}
                {row.bankRefId ? (
                  <span dir="ltr" className="font-bold text-brand-teal-dark">
                    شماره پیگیری بانک: {row.bankRefId}
                  </span>
                ) : null}
              </div>
              {row.rejectionReason ? (
                <p className="mt-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold leading-5 text-rose-700">
                  دلیل رد: {row.rejectionReason}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ─────────── دفتر تراکنش (Append-Only) ─────────── */

/**
 * دفتر تراکنش Append-Only — علامت هر ردیف از `direction` (CREDIT/DEBIT)
 * و برچسب فارسی از `kindLabel` سرور خوانده می‌شود.
 */
export function LedgerList({ entries, emptyHint }: { entries: WalletLedgerRow[]; emptyHint: string }) {
  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5" aria-label="دفتر تراکنش">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-black text-brand-navy">📜 دفتر تراکنش ({toPersianDigits(entries.length)} ردیف)</h2>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">Append-Only</span>
      </div>
      {entries.length === 0 ? (
        <p className="rounded-xl bg-slate-50 p-4 text-[12px] leading-6 text-slate-500">{emptyHint}</p>
      ) : (
        <ul className="scrollbar-thin max-h-96 space-y-2 overflow-y-auto">
          {entries.map((entry) => {
            const isCredit = entry.direction === "CREDIT";
            return (
              <li key={entry.id} className="rounded-xl border border-slate-100 bg-brand-slate-light/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12px] font-black text-brand-navy">{entry.kindLabel}</span>
                  <span className={cn("text-[13px] font-black", isCredit ? "text-emerald-700" : "text-rose-600")} dir="ltr">
                    {isCredit ? "+" : "−"}
                    {Math.abs(entry.amount).toLocaleString("fa-IR")}
                  </span>
                </div>
                {entry.description ? (
                  <p className="mt-1 text-[11.5px] leading-5 text-slate-600">{entry.description}</p>
                ) : null}
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-slate-400">
                  <span>
                    مانده پس از تراکنش: <span className="font-bold text-brand-navy">{entry.balanceAfter.toLocaleString("fa-IR")}</span>
                  </span>
                  <span>{formatJalaliDate(entry.createdAt)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* ─────────── یادداشت واحد پول ─────────── */

/** یادداشت کهربایی واحد پول — فقط وقتی سرور یادداشت داشته باشد نمایش داده می‌شود */
export function CurrencyNoteBox({ note }: { note: string | null }) {
  if (!note) return null;
  return (
    <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-bold leading-5 text-amber-800">{note}</p>
  );
}
