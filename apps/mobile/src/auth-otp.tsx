/**
 * بیلد 026 — ورودی کد تأیید پیامکی (OTP) موبایل — همگام کامل با وب.
 * ۵ خانه (طول از تنظیمات)، چسباندن، شمارش معکوس ارسال مجدد، کیبورد عددی،
 * پیام خطای فارسی و بنر صادقانه «حالت آزمایشی پیامک».
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { COLORS, RADII, SPACING } from "./theme";
import { toPersianDigits } from "@shared/installer-catalog";

const OTP_TIMEOUT_WARNING = "کد تأیید منقضی شده است — کد جدید درخواست کنید";

interface OtpInputBoxesProps {
  length: number;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** شمارش معکوس ارسال مجدد — ثانیه؛ ۰ = دکمه فعال */
  resendAfterSeconds?: number;
  onResend?: () => void;
  error?: string | null;
  /** کد آزمایشی فقط در SANDBOX */
  sandboxCode?: string | null;
  /** بنر حالت آزمایشی پیامک */
  sandboxBanner?: string | null;
}

export function OtpInputBoxes({
  length,
  value,
  onChange,
  disabled = false,
  resendAfterSeconds = 0,
  onResend,
  error,
  sandboxCode,
  sandboxBanner,
}: OtpInputBoxesProps) {
  const inputsRef = useRef<Array<TextInput | null>>([]);
  const [remaining, setRemaining] = useState(resendAfterSeconds);

  useEffect(() => {
    setRemaining(resendAfterSeconds);
  }, [resendAfterSeconds]);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setInterval(() => {
      setRemaining((seconds) => (seconds > 0 ? seconds - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [remaining]);

  const digits = useMemo(() => Array.from({ length }, (_, index) => value[index] ?? ""), [length, value]);

  function setDigit(index: number, digit: string) {
    const chars = Array.from({ length }, (_, i) => value[i] ?? "");
    chars[index] = digit;
    const next = chars.join("").slice(0, length);
    onChange(next);
    if (digit && index < length - 1) {
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handleText(index: number, raw: string) {
    // پشتیبانی از چسباندن/تایپ چندرقمی
    const cleaned = raw
      .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
      .replace(/\D/g, "");
    if (!cleaned) {
      return;
    }
    if (cleaned.length > 1) {
      // چسباندن کد کامل
      const next = cleaned.slice(0, length);
      onChange(next);
      const focusIndex = Math.min(next.length, length - 1);
      inputsRef.current[focusIndex]?.focus();
      return;
    }
    setDigit(index, cleaned);
  }

  return (
    <View style={styles.wrap}>
      {sandboxBanner ? (
        <View style={styles.sandboxBanner}>
          <Text style={styles.sandboxText}>🧪 {sandboxBanner}</Text>
          {sandboxCode ? (
            <Text style={styles.sandboxCode}>{sandboxCode}</Text>
          ) : null}
        </View>
      ) : null}

      <View style={styles.row}>
        {digits.map((digit, index) => (
          <TextInput
            key={index}
            ref={(element) => {
              inputsRef.current[index] = element;
            }}
            style={[styles.box, error ? styles.boxError : null, disabled ? styles.boxDisabled : null]}
            value={digit ? toPersianDigits(digit) : ""}
            onChangeText={(text) => handleText(index, text)}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            maxLength={length}
            editable={!disabled}
            accessibilityLabel={`رقم ${index + 1} کد تأیید`}
            selectTextOnFocus
          />
        ))}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {remaining === 0 && resendAfterSeconds > 0 && value.length === length ? (
        <Text style={styles.expired}>{OTP_TIMEOUT_WARNING}</Text>
      ) : null}

      {onResend ? (
        <Pressable
          accessibilityRole="button"
          disabled={remaining > 0 || disabled}
          onPress={onResend}
          style={({ pressed }) => [styles.resend, (remaining > 0 || disabled) && { opacity: 0.5 }, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.resendText}>
            {remaining > 0 ? `ارسال مجدد تا ${toPersianDigits(remaining)} ثانیه دیگر` : "ارسال مجدد کد تأیید"}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    gap: SPACING.sm,
    width: "100%",
  },
  sandboxBanner: {
    borderRadius: RADII.md,
    backgroundColor: "#fffbeb",
    borderColor: "#fde68a",
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
    width: "100%",
    justifyContent: "center",
    flexWrap: "wrap",
  },
  sandboxText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#92400e",
  },
  sandboxCode: {
    fontSize: 13,
    fontWeight: "900",
    color: "#78350f",
    backgroundColor: "#fef3c7",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    gap: SPACING.xs + 2,
    justifyContent: "center",
    width: "100%",
  },
  box: {
    width: 48,
    height: 52,
    borderRadius: RADII.md,
    borderWidth: 2,
    borderColor: COLORS.border,
    backgroundColor: "#fff",
    textAlign: "center",
    textAlignVertical: "center",
    fontSize: 18,
    fontWeight: "900",
    color: COLORS.navy,
  },
  boxError: {
    borderColor: "#fda4af",
  },
  boxDisabled: {
    opacity: 0.6,
  },
  error: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.danger,
    textAlign: "center",
  },
  expired: {
    fontSize: 11,
    fontWeight: "600",
    color: "#b45309",
    textAlign: "center",
  },
  resend: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
  },
  resendText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: COLORS.teal,
    textAlign: "center",
  },
});
