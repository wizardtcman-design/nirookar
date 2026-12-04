/**
 * روزشمار عضویت — بیلد 013 (دستور مالک).
 *
 * یک منبع مشترک وب و موبایل برای:
 * ۱) تبدیل تاریخ میلادی ثبت‌نام به تاریخ شمسی خوانا («۱۲ مهر ۱۴۰۴»)
 * ۲) عبارت پویای فاصله زمانی («⏳ عضو نیروکار از ۴۷ روز پیش») — روز/ماه/سال
 *    بسته به فاصله با فارسی صحیح.
 *
 * تبدیل شمسی: الگوریتم استاندارد جلالی (خیام–بورکوفسکی) به‌صورت خالص و بدون
 * هیچ وابستگی خارجی پیاده شده است تا در Hermes (اپ موبایل) هم کار کند —
 * استفاده از Intl/calendar در React Native قابل اتکا نیست.
 */

import { toPersianDigits } from "./installer-catalog";

/** نام ماه‌های شمسی */
const JALALI_MONTHS: readonly string[] = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
];

function div(a: number, b: number): number {
  return Math.trunc(a / b);
}

function mod(a: number, b: number): number {
  return a - Math.trunc(a / b) * b;
}

/**
 * چرخه‌های کبیسه سال شمسی (الگوریتم استاندارد jalaali) — بازه معتبر ۱۰۲۰ تا ۳۱۷۸.
 */
const JALALI_BREAKS: readonly number[] = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210,
  1637, 2060, 2097, 2192, 2262, 2324, 2394, 2456, 3178,
];

function jalCal(jy: number): { leap: number; gy: number; march: number } {
  const breaks = JALALI_BREAKS;
  const bl = breaks.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = breaks[0];
  let jm = 0;
  let jump = 0;

  if (jy < jp || jy >= breaks[bl - 1]) {
    // خارج از بازه محاسبه — سال پایه امن برمی‌گردد (هرگز رخ نمی‌دهد در عمل)
    return { leap: 0, gy, march: 21 };
  }

  for (let i = 1; i < bl; i += 1) {
    jm = breaks[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }
  let n = jy - jp;

  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) leapJ += 1;

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33;
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;

  return { leap, gy, march };
}

/** شماره روز مطلق از تاریخ میلادی */
function g2d(gy: number, gm: number, gd: number): number {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4)
    + div(153 * mod(gm + 9, 12) + 2, 5)
    + gd
    - 1
    - 34840408
    - div(div(gy + div(gm - 8, 6) + 100100, 100) * 3, 4)
    + 752;
  return d;
}

/** تاریخ میلادی از شماره روز مطلق */
function d2g(jdn: number): { gy: number; gm: number; gd: number } {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461) / 4, 1) * 5 + 308;
  const gd = div(mod(i, 153) / 5, 1) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

export interface JalaliDate {
  jy: number;
  jm: number;
  jd: number;
}

/** تبدیل میلادی به شمسی — الگوریتم استاندارد جلالی */
export function toJalali(gy: number, gm: number, gd: number): JalaliDate {
  const jdn = g2d(gy, gm, gd);
  const g = d2g(jdn);
  let jy = g.gy - 621;
  const r = jalCal(jy);
  const jdn1f = g2d(g.gy, 3, r.march);
  let k = jdn - jdn1f;
  let jm: number;
  let jd: number;

  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + div(k, 31);
      jd = mod(k, 31) + 1;
      return { jy, jm, jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  jm = 7 + div(k, 30);
  jd = mod(k, 30) + 1;
  return { jy, jm, jd };
}

/** تعداد روزهای یک ماه شمسی */
export function jalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return jalCal(jy).leap === 0 ? 29 : 30;
}

/**
 * تاریخ شمسی خوانا — «۱۲ مهر ۱۴۰۴» با ارقام فارسی.
 * ورودی می‌تواند Date، رشته ISO یا عدد epoch باشد.
 */
export function formatJalaliDate(date: Date | string | number): string {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) return "—";
  const { jy, jm, jd } = toJalali(value.getFullYear(), value.getMonth() + 1, value.getDate());
  return `${toPersianDigits(jd)} ${JALALI_MONTHS[jm - 1] ?? String(jm)} ${toPersianDigits(jy)}`;
}

/**
 * محاسبه فاصله تقویمی (سال، ماه، روز) بین دو تاریخ — تقویم واقعی، نه ۳۰ روز ثابت.
 * اگر تاریخ شروع بعد از پایان باشد همه صفر برمی‌گردد.
 */
function calendarDiff(from: Date, to: Date): { years: number; months: number; days: number; totalDays: number } {
  const totalDays = Math.max(0, Math.floor((to.getTime() - from.getTime()) / 86_400_000));

  let years = to.getFullYear() - from.getFullYear();
  let months = to.getMonth() - from.getMonth();
  let days = to.getDate() - from.getDate();

  if (days < 0) {
    months -= 1;
    // طول ماه قبلی نسبت به تاریخ «to» (تقویم واقعی)
    const prevMonthLength = new Date(to.getFullYear(), to.getMonth(), 0).getDate();
    days += prevMonthLength;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) {
    years = 0;
    months = 0;
    days = 0;
  }
  return { years, months, days, totalDays };
}

/** متن ساده فاصله — «۴۷ روز»، «۳ ماه و ۲ روز»، «۱ سال و ۲ ماه» */
export function formatCalendarDistance(joined: Date, now: Date): string {
  const { years, months, days } = calendarDiff(joined, now);
  const parts: string[] = [];
  if (years > 0) parts.push(`${toPersianDigits(years)} سال`);
  if (months > 0) parts.push(`${toPersianDigits(months)} ماه`);
  if (days > 0 && years === 0) parts.push(`${toPersianDigits(days)} روز`);
  return parts.length > 0 ? parts.join(" و ") : "کمتر از یک روز";
}

export interface MembershipDurationResult {
  /** تاریخ شمسی ثبت‌نام — «۱۲ مهر ۱۴۰۴» */
  jalaliDate: string;
  /** عبارت پویای عضویت — «⏳ عضو نیروکار از ۴۷ روز پیش» */
  durationText: string;
  /** تعداد روز کامل از عضویت */
  totalDays: number;
  /** متن ساده فاصله بدون پیشوند — «۴۷ روز» */
  distance: string;
}

/**
 * روزشمار عضویت — تابع مشترک وب و موبایل:
 * - jalaliDate: تاریخ شمسی ثبت‌نام (createdAt حساب)؛
 * - durationText: «⏳ عضو نیروکار از N روز/ماه/سال پیش» — بسته به فاصله،
 *   فارسی صحیح؛ برای عضویت امروز: «⏳ عضو نیروکار از امروز».
 */
export function formatMembershipDuration(
  joinDate: Date | string | number,
  now: Date | string | number = Date.now(),
): MembershipDurationResult {
  const joined = joinDate instanceof Date ? joinDate : new Date(joinDate);
  const current = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(joined.getTime()) || Number.isNaN(current.getTime())) {
    return { jalaliDate: "—", durationText: "⏳ عضو نیروکار", totalDays: 0, distance: "—" };
  }

  const jalaliDate = formatJalaliDate(joined);
  const { years, months, days, totalDays } = calendarDiff(joined, current);

  const distance =
    years === 0 && months === 0 && days === 0
      ? "امروز"
      : formatCalendarDistance(joined, current);

  const durationText =
    distance === "امروز"
      ? "⏳ عضو نیروکار از امروز"
      : `⏳ عضو نیروکار از ${distance} پیش`;

  return { jalaliDate, durationText, totalDays, distance };
}
