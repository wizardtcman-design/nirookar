/**
 * هستهٔ وانت بار — بیلد 027 (پنل مستقل وانت بار + سفارش حمل).
 *
 * منبع یگانهٔ:
 *  - شکل transportPayload سفارش حمل (در Order.transportPayload ذخیره می‌شود)
 *  - رجیستری انواع بار و انواع خودرو (با رونویسی ادمین از تنظیمات)
 *  - اعتبارسنجی پلاک ایرانی (نرمال‌سازی ارقام فارسی/عربی + پیام فارسی)
 *  - موتور محاسبهٔ کرایه (بدون نقشه و بدون API خارجی — همهٔ اعداد از تنظیمات)
 *  - برچسب‌های فارسی وضعیت سفر و انواع بار برای UI وب و موبایل
 *
 * قانون صفر-هاردکد: هیچ عددی در این فایل «مقدار نهایی» نیست — پیش‌فرض‌ها فقط
 * مقدار اولیه‌اند و همه از PlatformSettings.vanetbar قابل تغییرند.
 */

/* ─────────── انواع بار — رجیستری قابل مدیریت ادمین ─────────── */

export interface TransportLoadType {
  key: string;
  labelFa: string;
  isActive: boolean;
}

/** پیش‌فرض رجیستری انواع بار — ادمین می‌تواند اضافه/غیرفعال کند */
export const TRANSPORT_LOAD_TYPES_DEFAULT: readonly TransportLoadType[] = [
  { key: "moving", labelFa: "اسباب‌کشی", isActive: true },
  { key: "building_materials", labelFa: "مصالح ساختمانی", isActive: true },
  { key: "knauf_panels", labelFa: "کناف و پنل", isActive: true },
  { key: "large_appliances", labelFa: "لوازم بزرگ", isActive: true },
  { key: "fragile", labelFa: "وسایل شکستنی", isActive: true },
  { key: "other", labelFa: "سایر", isActive: true },
];

/** رجیستری انواع خودرو — پیش‌فرض؛ رونویسی از تنظیمات خوانده می‌شود */
export const VEHICLE_TYPES_DEFAULT: readonly string[] = [
  "وانت",
  "نیسان",
  "کامیونت",
  "خاور مسقف",
  "وانت یخچال‌دار",
  "سایر",
];

/** برچسب فارسی نوع بار با رونویسی ادمین */
export function transportLoadTypeLabelFa(
  key: string | null | undefined,
  overrides?: readonly TransportLoadType[],
): string {
  if (!key) return "—";
  const found = overrides?.find((t) => t.key === key);
  if (found) return found.labelFa;
  return TRANSPORT_LOAD_TYPES_DEFAULT.find((t) => t.key === key)?.labelFa ?? key;
}

/* ─────────── transportPayload ─────────── */

/** بازهٔ ساعتی پیشنهادی سفر */
export type TransportTimeWindow = "MORNING" | "AFTERNOON" | "EVENING";

export const TRANSPORT_TIME_WINDOW_FA: Record<TransportTimeWindow, string> = {
  MORNING: "صبح",
  AFTERNOON: "عصر",
  EVENING: "شب",
};

/** پایدلود کامل سفارش حمل — JSON در Order.transportPayload */
export interface TransportOrderPayload {
  method: "PROPOSAL" | "CALCULATOR";
  /** محلهٔ مبدأ — از فهرست محله‌های ادمین */
  originArea: string;
  /** محلهٔ مقصد */
  destinationArea: string;
  /** کلید نوع بار از رجیستری */
  loadType: string;
  /** توضیح بار */
  loadDescription: string;
  /** تعداد اقلام */
  itemsCount: number;
  /** ابعاد تقریبی — متن آزاد کوتاه */
  itemsDimensions: string;
  /** طبقهٔ مبدأ — ۰ = همکف */
  originFloor: number;
  /** طبقهٔ مقصد — ۰ = همکف */
  destinationFloor: number;
  /** آسانسور مبدأ */
  originElevator: boolean;
  /** آسانسور مقصد */
  destinationElevator: boolean;
  /** نیاز به کمک‌کار */
  helperNeeded: boolean;
  /** تاریخ پیشنهادی سفر — ISO */
  transportDate: string;
  /** بازهٔ ساعتی */
  timeWindow: TransportTimeWindow;
  /** فاصلهٔ تقریبی تخمینی به کیلومتر — برای محاسبه‌گر (بدون نقشه؛ ورودی مشتری) */
  estimatedDistanceKm: number;
  /** عکس‌های بار — dataURL فشرده (تا vanetbar.maxPhotos) */
  photos: string[];
  /** پیش‌نمایش مبلغ محاسبه‌گر در لحظه ثبت (snapshot نمایشی — مبلغ نهایی از فرمول سرور) */
  calculatorEstimate?: number;
}

/** پاک‌سازی پایدلود حمل ورودی مشتری — فقط فیلدهای شناخته‌شده با محدودها */
export interface TransportPayloadLimits {
  maxPhotos: number;
  maxDescriptionLength: number;
  maxDimensionsLength: number;
  maxDistanceKm: number;
  maxFloors: number;
  maxItemsCount: number;
}

export function sanitizeTransportPayload(
  input: unknown,
  limits: TransportPayloadLimits,
  validAreas: readonly string[],
  validLoadTypes: readonly string[],
): { ok: true; payload: TransportOrderPayload } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "جزئیات سفارش حمل نامعتبر است." };
  const raw = input as Record<string, unknown>;
  const originArea = String(raw.originArea ?? "").trim();
  const destinationArea = String(raw.destinationArea ?? "").trim();
  if (!originArea) return { ok: false, error: "انتخاب محلهٔ مبدأ الزامی است." };
  if (!destinationArea) return { ok: false, error: "انتخاب محلهٔ مقصد الزامی است." };
  if (validAreas.length > 0 && (!validAreas.includes(originArea) || !validAreas.includes(destinationArea))) {
    return { ok: false, error: "محلهٔ انتخابی در فهرست محله‌های فعال نیست." };
  }
  const loadType = String(raw.loadType ?? "").trim();
  if (!loadType) return { ok: false, error: "انتخاب نوع بار الزامی است." };
  if (validLoadTypes.length > 0 && !validLoadTypes.includes(loadType)) {
    return { ok: false, error: "نوع بار انتخابی معتبر نیست." };
  }

  const clampInt = (v: unknown, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.round(Number(v) || 0)));

  const photosRaw = Array.isArray(raw.photos) ? raw.photos : [];
  const photos = photosRaw
    .filter((p): p is string => typeof p === "string" && p.startsWith("data:image/"))
    .slice(0, limits.maxPhotos);

  const payload: TransportOrderPayload = {
    method: raw.method === "CALCULATOR" ? "CALCULATOR" : "PROPOSAL",
    originArea,
    destinationArea,
    loadType,
    loadDescription: String(raw.loadDescription ?? "").trim().slice(0, limits.maxDescriptionLength),
    itemsCount: clampInt(raw.itemsCount, 1, limits.maxItemsCount),
    itemsDimensions: String(raw.itemsDimensions ?? "").trim().slice(0, limits.maxDimensionsLength),
    originFloor: clampInt(raw.originFloor, 0, limits.maxFloors),
    destinationFloor: clampInt(raw.destinationFloor, 0, limits.maxFloors),
    originElevator: Boolean(raw.originElevator),
    destinationElevator: Boolean(raw.destinationElevator),
    helperNeeded: Boolean(raw.helperNeeded),
    transportDate: String(raw.transportDate ?? "").trim().slice(0, 40),
    timeWindow: raw.timeWindow === "AFTERNOON" || raw.timeWindow === "EVENING" ? raw.timeWindow : "MORNING",
    estimatedDistanceKm: clampInt(raw.estimatedDistanceKm, 1, limits.maxDistanceKm),
    photos,
  };
  return { ok: true, payload };
}

/* ─────────── پلاک ایرانی ─────────── */

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/** نرمال‌سازی ارقام فارسی/عربی به لاتین و حذف فاصله‌های اضافه */
export function normalizePlateDigits(value: string): string {
  let out = "";
  for (const ch of value) {
    const p = PERSIAN_DIGITS.indexOf(ch);
    if (p >= 0) {
      out += String(p);
      continue;
    }
    const a = ARABIC_DIGITS.indexOf(ch);
    if (a >= 0) {
      out += String(a);
      continue;
    }
    out += ch;
  }
  return out.trim().replace(/\s+/g, " ");
}

/**
 * اعتبارسنجی پلاک ایرانی — دو قالب رایج:
 *  ۱۲ب۳۴۵ایران۲۱ → «12 ب 345 ایران 21» (چپ: دو رقم، حرف، سه رقم، ایران، دو رقم)
 *  یا قالب ۹ رقمی «12ب345-21»
 * پذیرش: ۲ رقم، یک حرف فارسی، ۳ رقم، «ایران»، ۲ رقم.
 */
const PLATE_LETTERS_FA = "بجدهسصطعقکلمنوهیلما";

export function validateIranianPlate(value: string): { ok: true; normalized: string } | { ok: false; error: string } {
  const normalized = normalizePlateDigits(value);
  if (!normalized) return { ok: false, error: "پلاک خودرو الزامی است." };
  /* قالب کامل: 12 ب 345 ایران 21 */
  const fullMatch = normalized.match(/^(\d{2})\s*([بجدهسصطعقکلمنوهیلم])\s*(\d{3})\s*(?:ایران|ايران)?\s*(\d{2})$/u);
  if (fullMatch) {
    return { ok: true, normalized: `${fullMatch[1]} ${fullMatch[2]} ${fullMatch[3]} ایران ${fullMatch[4]}` };
  }
  /* قالب کوتاه: 12ب345-21 */
  const shortMatch = normalized.match(/^(\d{2})\s*([بجدهسصطعقکلمنوهیلم])\s*(\d{3})\s*[-_]?\s*(\d{2})$/u);
  if (shortMatch) {
    return { ok: true, normalized: `${shortMatch[1]} ${shortMatch[2]} ${shortMatch[3]} ایران ${shortMatch[4]}` };
  }
  return {
    ok: false,
    error: "پلاک ایرانی معتبر نیست — قالب نمونه: ۱۲ ب ۳۴۵ ایران ۲۱",
  };
}

/* ─────────── موتور محاسبهٔ کرایه (بدون نقشه و بدون API خارجی) ─────────── */

/** پیکربندی محاسبه‌گر — همه از PlatformSettings.vanetbar.calculator */
export interface TransportCalculatorConfig {
  baseFare: number;
  distanceBands: readonly { maxKm: number; price: number }[];
  freeFloors: number;
  floorSurchargePerFloor: number;
  helperFee: number;
  nightSurchargePercent: number;
  nightStartHour: number;
  nightEndHour: number;
  bulkySurchargePercent: number;
}

/** نتیجهٔ محاسبه — با تفکیک خطوط برای نمایش شفاف */
export interface TransportFareBreakdown {
  total: number;
  baseFare: number;
  distanceFare: number;
  floorFare: number;
  helperFare: number;
  nightSurcharge: number;
  bulkySurcharge: number;
  /** ساعتی که شب بودن از روی آن چک شد — ساعت تهران */
  checkedHour: number;
  lines: { labelFa: string; amount: number }[];
}

/** بار حجیم — انواع بار که مشمول درصد بار حجیم می‌شوند (قابل مدیریت ادمین از همان رجیستری با isActive) */
export const BULKY_LOAD_TYPES_DEFAULT: readonly string[] = ["moving", "building_materials", "knauf_panels", "large_appliances"];

function isNightHour(hour: number, start: number, end: number): boolean {
  if (start === end) return false;
  if (start < end) return hour >= start && hour < end;
  /* بازهٔ عبوری از نیمه‌شب — مثلاً ۲۱ تا ۶ */
  return hour >= start || hour < end;
}

function roundFare(value: number): number {
  return Math.max(0, Math.round(value));
}

/**
 * محاسبهٔ کرایهٔ حمل — بدون نقشه و بدون API خارجی:
 * کرایهٔ پایه + باند فاصله + هزینهٔ هر طبقه پس از طبقات رایگان +
 * هزینهٔ کمک‌کار + درصد شب + درصد بار حجیم. همهٔ اعداد از تنظیمات.
 */
export function computeTransportFare(
  payload: Pick<TransportOrderPayload, "estimatedDistanceKm" | "originFloor" | "destinationFloor" | "originElevator" | "destinationElevator" | "helperNeeded" | "loadType" | "transportDate" | "timeWindow">,
  config: TransportCalculatorConfig,
  bulkyLoadTypes: readonly string[] = BULKY_LOAD_TYPES_DEFAULT,
  nowHour?: number,
): TransportFareBreakdown {
  const bands = [...config.distanceBands].sort((a, b) => a.maxKm - b.maxKm);
  const km = Math.max(1, Math.round(payload.estimatedDistanceKm || 1));
  const band = bands.find((b) => km <= b.maxKm) ?? bands[bands.length - 1];

  const floorFareRaw =
    Math.max(0, payload.originFloor - (payload.originElevator ? 0 : config.freeFloors)) +
    Math.max(0, payload.destinationFloor - (payload.destinationElevator ? 0 : config.freeFloors));
  const floorFare = floorFareRaw * config.floorSurchargePerFloor;
  const helperFare = payload.helperNeeded ? config.helperFee : 0;

  /* ساعت شب — از تاریخ/بازهٔ سفر؛ fallback ساعت فعلی */
  let checkedHour = nowHour ?? new Date().getHours();
  if (payload.transportDate) {
    const d = new Date(payload.transportDate);
    if (!Number.isNaN(d.getTime())) {
      const hourFromWindow = payload.timeWindow === "EVENING" ? 21 : payload.timeWindow === "MORNING" ? 9 : 16;
      checkedHour = Number.isFinite(d.getHours()) ? d.getHours() : hourFromWindow;
    }
  }
  const night = isNightHour(checkedHour, config.nightStartHour, config.nightEndHour);
  const isBulky = bulkyLoadTypes.includes(payload.loadType);

  const distanceFare = band ? band.price : 0;
  const subtotal = config.baseFare + distanceFare + floorFare + helperFare;
  const nightSurcharge = night ? roundFare((subtotal * config.nightSurchargePercent) / 100) : 0;
  const bulkySurcharge = isBulky ? roundFare((subtotal * config.bulkySurchargePercent) / 100) : 0;
  const total = roundFare(subtotal + nightSurcharge + bulkySurcharge);

  return {
    total,
    baseFare: config.baseFare,
    distanceFare,
    floorFare,
    helperFare,
    nightSurcharge,
    bulkySurcharge,
    checkedHour,
    lines: [
      { labelFa: "کرایهٔ پایه", amount: config.baseFare },
      { labelFa: `فاصلهٔ حدودی ${km} کیلومتر`, amount: distanceFare },
      ...(floorFare > 0 ? [{ labelFa: "هزینهٔ طبقه‌ها", amount: floorFare }] : []),
      ...(helperFare > 0 ? [{ labelFa: "کمک‌کار", amount: helperFare }] : []),
      ...(nightSurcharge > 0 ? [{ labelFa: `شیفت شب (${config.nightSurchargePercent}٪)`, amount: nightSurcharge }] : []),
      ...(bulkySurcharge > 0 ? [{ labelFa: `بار حجیم (${config.bulkySurchargePercent}٪)`, amount: bulkySurcharge }] : []),
    ],
  };
}

/* ─────────── برچسب‌های وضعیت سفر ─────────── */

export const TRANSPORT_TRIP_STATUS_FA: Record<string, string> = {
  AWAITING_INSTALLER: "در انتظار پیشنهاد وانت بار",
  INSTALLER_ACCEPTED: "وانت بار انتخاب شد — در انتظار پرداخت",
  SCHEDULED: "سفر زمان‌بندی شد",
  IN_PROGRESS: "بارگیری انجام شد — سفر در جریان",
  AWAITING_CUSTOMER_APPROVAL: "تخلیه انجام شد — در انتظار تأیید شما",
  COMPLETED: "سفر تکمیل شد",
  CANCELLED: "لغو شد",
  PAID: "پرداخت امانی انجام شد",
  PENDING_PAYMENT: "در انتظار پرداخت امانی",
};

/** برچسب وضعیت تأیید نقلیه */
export const VEHICLE_VERIFICATION_FA = {
  PENDING: "پروفایل نقلیهٔ شما در انتظار تأیید است.",
  VERIFIED: "وسیلهٔ نقلیهٔ شما تأیید شده است.",
  REJECTED: "مدارک نقلیه رد شد — با اصلاح، دوباره ارسال کنید.",
  NONE: "مدارک وسیلهٔ نقلیه را تکمیل کنید.",
} as const;

/** یادآوری عکس‌ها — تعداد حداقل از تنظیمات خوانده می‌شود */
export function transportPhotoHintFa(minBefore: number, minAfter: number): string {
  return `عکس بارگیری (حداقل ${minBefore}) پیش از شروع سفر و عکس تخلیه (حداقل ${minAfter}) پیش از اتمام الزامی است.`;
}
