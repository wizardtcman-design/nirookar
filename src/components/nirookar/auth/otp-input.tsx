"use client";

/**
 * بیلد 026 — ورودی کد تأیید پیامکی (OTP) — همگام کامل با موبایل.
 *
 * طبق دستور مالک:
 * - ۵ خانه (طول از تنظیمات auth.otpLength)؛ چسباندن کد کامل پشتیبانی می‌شود؛
 * - autofill مرورگر با autoComplete="one-time-code"؛
 * - شمارش معکوس ارسال مجدد (ثانیه از تنظیمات resendCooldownSeconds)؛
 * - کیبورد عددی (inputMode="numeric")؛ RTL؛ پیام خطای فارسی؛
 * - وب و موبایل رفتار یکسان دارند (قانون طلایی).
 */

import { useEffect, useMemo, useRef, useState } from "react";

import { toPersianDigits } from "@shared/installer-catalog";
import { cn } from "@/lib/utils";

interface OtpInputProps {
  /** طول کد از تنظیمات (پیش‌فرض ۵) */
  length: number;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  disabled?: boolean;
  /** شمارش معکوس ارسال مجدد — ثانیه باقی‌مانده؛ ۰ = دکمه فعال */
  resendAfterSeconds?: number;
  onResend?: () => void;
  error?: string | null;
  autoFocus?: boolean;
  /** کد آزمایشی فقط برای نمایش صادقانه در SANDBOX */
  sandboxCode?: string | null;
  /** بنر حالت آزمایشی پیامک */
  sandboxBanner?: string | null;
}

export function OtpInput({
  length,
  value,
  onChange,
  onComplete,
  disabled = false,
  resendAfterSeconds = 0,
  onResend,
  error,
  autoFocus = true,
  sandboxCode,
  sandboxBanner,
}: OtpInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const [remaining, setRemaining] = useState(resendAfterSeconds);

  useEffect(() => {
    setRemaining(resendAfterSeconds);
  }, [resendAfterSeconds]);

  // شمارش معکوس ارسال مجدد
  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setInterval(() => {
      setRemaining((seconds) => (seconds > 0 ? seconds - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [remaining]);

  const digits = useMemo(() => {
    const arr = Array.from({ length }, (_, index) => value[index] ?? "");
    return arr;
  }, [length, value]);

  function setDigit(index: number, digit: string) {
    const chars = Array.from({ length }, (_, i) => value[i] ?? "");
    chars[index] = digit;
    const next = chars.join("").slice(0, length);
    onChange(next);
    if (digit && index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }
    if (next.length === length) {
      onComplete?.(next);
    }
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      event.preventDefault();
      const chars = Array.from({ length }, (_, i) => value[i] ?? "");
      if (chars[index]) {
        chars[index] = "";
        onChange(chars.join("").slice(0, length));
      } else if (index > 0) {
        chars[index - 1] = "";
        onChange(chars.join("").slice(0, length));
        inputsRef.current[index - 1]?.focus();
      }
      return;
    }
    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      inputsRef.current[index - 1]?.focus();
      return;
    }
    if (event.key === "ArrowRight" && index < length - 1) {
      event.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/\D/g, "");
    if (!pasted) return;
    const next = pasted.slice(0, length);
    onChange(next);
    const focusIndex = Math.min(next.length, length - 1);
    inputsRef.current[focusIndex]?.focus();
    if (next.length === length) onComplete?.(next);
  }

  function handleInput(index: number, event: React.FormEvent<HTMLInputElement>) {
    const raw = event.currentTarget.value
      .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
      .replace(/\D/g, "");
    if (!raw) return;
    // اگر چند رقم یک‌جا آمد (autofill/کیبورد)، همه را توزیع کن
    const chars = Array.from({ length }, (_, i) => value[i] ?? "");
    for (let offset = 0; offset < raw.length && index + offset < length; offset += 1) {
      chars[index + offset] = raw[offset];
    }
    const next = chars.join("").slice(0, length);
    onChange(next);
    const nextIndex = Math.min(index + raw.length, length - 1);
    inputsRef.current[nextIndex]?.focus();
    if (next.length === length) onComplete?.(next);
  }

  return (
    <div className="flex flex-col items-center gap-3">
      {sandboxBanner ? (
        <div
          role="status"
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2"
        >
          <span aria-hidden="true">🧪</span>
          <p className="text-[11.5px] font-bold text-amber-800">{sandboxBanner}</p>
          {sandboxCode ? (
            <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono text-[12px] font-black text-amber-900" dir="ltr">
              {sandboxCode}
            </span>
          ) : null}
        </div>
      ) : null}

      <div dir="ltr" className="flex items-center justify-center gap-2" onPaste={handlePaste}>
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(element) => {
              inputsRef.current[index] = element;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            maxLength={length}
            aria-label={`رقم ${index + 1} کد تأیید`}
            disabled={disabled}
            value={digit ? toPersianDigits(digit) : ""}
            onChange={(event) => handleInput(index, event)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onFocus={(event) => event.currentTarget.select()}
            className={cn(
              "size-12 rounded-xl border-2 bg-white text-center font-mono text-lg font-black text-brand-navy transition-colors focus:outline-none",
              "focus:border-brand-teal focus:ring-2 focus:ring-brand-teal/20",
              error ? "border-rose-300" : "border-slate-200",
              disabled && "opacity-60",
            )}
          />
        ))}
      </div>

      {error ? (
        <p role="alert" className="text-center text-[12px] font-bold leading-6 text-rose-700">
          {error}
        </p>
      ) : null}

      {onResend ? (
        <button
          type="button"
          disabled={remaining > 0 || disabled}
          onClick={onResend}
          className={cn(
            "flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 text-[12.5px] font-extrabold transition-opacity",
            remaining > 0 || disabled ? "cursor-not-allowed text-slate-400" : "text-brand-teal hover:opacity-75",
          )}
        >
          {remaining > 0
            ? `ارسال مجدد تا ${toPersianDigits(remaining)} ثانیه دیگر`
            : "ارسال مجدد کد تأیید"}
        </button>
      ) : null}
    </div>
  );
}
