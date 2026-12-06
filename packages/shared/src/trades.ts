/**
 * رجیستری کامل مشاغل ساختمانی — بیلد 013 (دستور مالک).
 *
 * تنها منبع حقیقت «شغل» برای وب، موبایل و پنل مدیریت:
 * - فرم ثبت‌نام و پروفایل نصاب (شغل اصلی الزامی + حداکثر ۲ شغل فرعی اختیاری)
 *   Dropdown خودش را از همین رجیستری می‌خواند؛ وقتی ادمین شغل جدیدی را
 *   فعال کند، بدون هیچ تغییر کد در همه فرم‌ها ظاهر می‌شود.
 * - فیلتر ویترین مشتری فقط از available=true ساخته می‌شود؛ فعال‌شدن شغل
 *   جدید از پنل/کد، بلافاصله فیلتر ویترین را گسترش می‌دهد.
 * - شغل‌های available=false صادقانه با برچسب «🔒 به‌زودی» نمایش داده می‌شوند
 *   اما انتخاب آن‌ها ممکن نیست (محافظ سمت UI و سرور یکی است).
 *
 * افزودن شغل جدید = افزودن یک entry به همین آرایه.
 */

export interface TradeDefinition {
  /** کلید پایدار شغل — در دیتابیس و API ذخیره می‌شود؛ هرگز تغییر نام داده نشود */
  key: string;
  /** برچسب فارسی شغل */
  label: string;
  /** آیا ثبت‌نام و نمایش در ویترین برای این شغل فعال است */
  available: boolean;
  /** ایموجی نمایشی اختیاری */
  emoji?: string;
  /** توضیح کوتاه برای فرم‌ها */
  note?: string;
  /**
   * بیلد 026 (دستور مالک) — نوع خدمت:
   * SERVICE = خدمات نصب/دکوراسیون (پنل نصاب)
   * TRANSPORT = حمل بار — وانت بار (پنل مستقل وانت بار — بیلد 027)
   * فیلد اختیاری است و عدم وجود آن یعنی SERVICE (سازگاری با ورودی‌های قدیمی).
   */
  kind?: TradeKind;
}

/** نوع خدمت هر شغل — بیلد 026 */
export type TradeKind = "SERVICE" | "TRANSPORT";

/** نوع خدمت پیش‌فرض وقتی فیلد kind تعریف نشده است */
export const DEFAULT_TRADE_KIND: TradeKind = "SERVICE";

/** شغل‌های فعال فاز جاری — بیلد 013 + بیلد 018: فعال‌سازی وانت بار (دستور مالک) */
export const TRADES_REGISTRY: readonly TradeDefinition[] = [
  // ── فعال (available: true) ──
  { key: "knauf_worker", label: "کناف‌کار", emoji: "🧱", available: true, note: "سقف کناف، تیغه خشک و تایل" },
  { key: "wallpaper_worker", label: "کاغذ دیواری‌کار", emoji: "🖼️", available: true, note: "کاغذدیواری و پنل سه‌بعدی" },
  { key: "curtain_installer", label: "نصاب پرده", emoji: "🪟", available: true, note: "پرده پانچ، رومانی و ریل سقفی" },
  { key: "tv_wall_installer", label: "نصاب دیوار تی‌وی", emoji: "📺", available: true, note: "پانل دیوار تی‌وی، آینه و نور خطی" },
  // ── بیلد 018 — خدمت حمل دکوراسیون؛ ماشین‌حساب با قیمت پایه + هر کیلومتر ──
  // بیلد 026 — kind: TRANSPORT → پنل مستقل وانت بار (زیرساخت در 026، پنل کامل در 027)
  { key: "pickup_truck_driver", label: "وانت بار", emoji: "🚚", available: true, note: "حمل بار دکوراسیون و ساختمان — قیمت پایه + هر کیلومتر", kind: "TRANSPORT" },

  // ── به‌زودی (available: false — برچسب «🔒 به‌زودی») ──
  { key: "painter", label: "نقاش", emoji: "🎨", available: false },
  { key: "electrician", label: "برق‌کار", emoji: "💡", available: false },
  { key: "plumber", label: "لوله‌کش", emoji: "🔧", available: false },
  { key: "mason", label: "بنا", emoji: "🧱", available: false },
  { key: "plasterer", label: "گچ‌کار", emoji: "🏗️", available: false },
  { key: "tiler", label: "کاشی‌کار", emoji: "🟦", available: false },
  { key: "ceramic_worker", label: "سرامیک‌کار", emoji: "🧊", available: false },
  { key: "carpenter", label: "نجار", emoji: "🪚", available: false },
  { key: "mdf_worker", label: "ام‌دی‌اف‌کار", emoji: "🚪", available: false },
  { key: "blacksmith", label: "آهنگر", emoji: "⚒️", available: false },
  { key: "welder", label: "جوشکار", emoji: "🔥", available: false },
  { key: "stone_worker", label: "سنگ‌کار", emoji: "🪨", available: false },
  { key: "cabinet_installer", label: "نصب کابینت", emoji: "🛠️", available: false },
  { key: "flooring_laminate", label: "کفپوش و لمینت", emoji: "🪵", available: false },
  { key: "isogam", label: "ایزوگام", emoji: "🛢️", available: false },
  { key: "insulation_worker", label: "عایق‌کار", emoji: "📦", available: false },
  { key: "glass_cutter", label: "شیشه‌بر", emoji: "🪟", available: false },
  { key: "aluminum_worker", label: "آلومینیوم‌کار", emoji: "🪟", available: false },
  { key: "thermowall_worker", label: "ترمووال‌کار", emoji: "🧊", available: false },
  { key: "marble_sheet_worker", label: "ماربل‌شیت‌کار", emoji: "🧿", available: false },
  { key: "roofgard", label: "روف‌گارد", emoji: "☔", available: false },
  { key: "cctv_installer", label: "نصاب دوربین", emoji: "📹", available: false },
  { key: "bms_smart_home", label: "هوشمندسازی ساختمان", emoji: "🏠", available: false },
  { key: "electric_curtain_installer", label: "نصاب پرده برقی", emoji: "⚡", available: false },
  { key: "post_construction_cleaner", label: "نظافت پس از ساخت", emoji: "🧹", available: false },
] as const;

/** پسوند صادقانه شغل‌های هنوز غیرفعال */
export const TRADE_LOCKED_SUFFIX = "🔒 به‌زودی";

/** حداکثر تعداد شغل فرعی در پروفایل نصاب (دستور مالک: تا ۲ شغل) */
export const MAX_SECONDARY_TRADES = 2;

/** همه شغل‌های فعال */
export const AVAILABLE_TRADES: readonly TradeDefinition[] = TRADES_REGISTRY.filter(
  (trade) => trade.available,
);

/** همه شغل‌های غیرفعال (به‌زودی) */
export const LOCKED_TRADES: readonly TradeDefinition[] = TRADES_REGISTRY.filter(
  (trade) => !trade.available,
);

/** برچسب فارسی شغل از کلید — کلید ناشناخته خودش برگردانده می‌شود */
export function getTradeLabel(key: string): string {
  return TRADES_REGISTRY.find((trade) => trade.key === key)?.label ?? key;
}

/** ایموجی شغل از کلید — اگر نبود رشته خالی */
export function getTradeEmoji(key: string): string {
  return TRADES_REGISTRY.find((trade) => trade.key === key)?.emoji ?? "";
}

/** برچسب نمایشی شغل غیرفعال با پسوند صادقانه */
export function getTradeDisplayLabel(trade: TradeDefinition): string {
  return trade.available ? trade.label : `${trade.label} ${TRADE_LOCKED_SUFFIX}`;
}

/**
 * آیا این کلید یک شغل «فعال» و قابل انتخاب است؟
 * محافظ یکسان در ثبت‌نام (UI) و سرور استفاده می‌شود.
 */
export function isAvailableTradeKey(key: string): boolean {
  return TRADES_REGISTRY.some((trade) => trade.key === key && trade.available);
}

/**
 * اعتبارسنجی فیلدهای شغل نصاب:
 * - شغل اصلی الزامی است و باید از شغل‌های فعال باشد؛
 * - شغل فرعی حداکثر MAX_SECONDARY_TRADES مورد، هرکدام از شغل‌های فعال؛
 * - شغل فرعی نمی‌تواند با شغل اصلی یکسان باشد و تکراری نیست.
 */
export function validateInstallerTrades(
  mainTrade: string,
  secondaryTrades: readonly string[],
): { ok: true; mainTrade: string; secondaryTrades: string[] } | { ok: false; error: string } {
  const main = (mainTrade ?? "").trim();
  if (!main) {
    return { ok: false, error: "انتخاب شغل اصلی الزامی است" };
  }
  if (!isAvailableTradeKey(main)) {
    return { ok: false, error: "شغل اصلی انتخاب‌شده در حال حاضر فعال نیست؛ از شغل‌های فعال انتخاب کنید" };
  }

  const secondary = (secondaryTrades ?? [])
    .map((key) => String(key).trim())
    .filter((key, index, list) => key.length > 0 && list.indexOf(key) === index)
    .slice(0, MAX_SECONDARY_TRADES);

  for (const key of secondary) {
    if (!isAvailableTradeKey(key)) {
      return { ok: false, error: "شغل فرعی انتخاب‌شده در حال حاضر فعال نیست" };
    }
    if (key === main) {
      return { ok: false, error: "شغل فرعی نمی‌تواند با شغل اصلی یکسان باشد" };
    }
  }

  return { ok: true, mainTrade: main, secondaryTrades: secondary };
}

/** گزینه‌های Dropdown فرم‌ها — همه شغل‌ها؛ غیرفعال‌ها با برچسب «🔒 به‌زودی» */
export interface TradeOption {
  key: string;
  label: string;
  available: boolean;
}

export function getTradeOptions(): readonly TradeOption[] {
  return TRADES_REGISTRY.map((trade) => ({
    key: trade.key,
    label: getTradeDisplayLabel(trade),
    available: trade.available,
  }));
}

/** خط ترکیبی شغل‌ها برای نمایش فشرده (شغل اصلی + شغل‌های فرعی) */
export function formatTradesLine(mainTrade: string | null | undefined, secondaryTrades: readonly string[] = []): string {
  if (!mainTrade) return "—";
  const parts = [getTradeLabel(mainTrade)];
  for (const key of secondaryTrades.slice(0, MAX_SECONDARY_TRADES)) {
    parts.push(getTradeLabel(key));
  }
  return parts.join("، ");
}

/* ────────────────────────────────────────────────
 * بیلد 026 — نوع خدمت و providerKind
 * وانت بار (TRANSPORT) پنل مستقل خودش را دارد؛ زیرساخت این بیلد:
 * - شغل وانت بار از رجیستری شناخته می‌شود (kind: TRANSPORT)؛
 * - providerKind در ثبت‌نام از حرفه اصلی مشتق و ذخیره می‌شود؛
 * - پنل کامل وانت بار در بیلد 027 ساخته می‌شود.
 * ──────────────────────────────────────────────── */

/** کلید شغل وانت بار — تنها شغل TRANSPORT فعلی */
export const TRANSPORT_TRADE_KEY = "pickup_truck_driver";

/** نوع خدمت یک شغل — شغل‌های بدون فیلد kind همیشه SERVICE هستند */
export function getTradeKind(key: string): TradeKind {
  return TRADES_REGISTRY.find((trade) => trade.key === key)?.kind ?? DEFAULT_TRADE_KIND;
}

/** آیا این شغل از نوع حمل‌ونقل (وانت بار) است؟ */
export function isTransportTrade(key: string): boolean {
  return getTradeKind(key) === "TRANSPORT";
}

/** همه شغل‌های TRANSPORT (فعلاً فقط وانت بار) */
export function getTransportTrades(): readonly TradeDefinition[] {
  return TRADES_REGISTRY.filter((trade) => getTradeKind(trade.key) === "TRANSPORT");
}

/** همه شغل‌های SERVICE (نصب و دکوراسیون) */
export function getServiceTrades(): readonly TradeDefinition[] {
  return TRADES_REGISTRY.filter((trade) => getTradeKind(trade.key) === "SERVICE");
}

/**
 * providerKind یک نقش نصاب — از حرفه اصلی مشتق می‌شود.
 * TRANSPORT = وانت بار (پنل مستقل) | SERVICE = نصاب خدمات (پنل فعلی)
 */
export function deriveProviderKind(mainTrade: string | null | undefined): TradeKind {
  if (!mainTrade) return DEFAULT_TRADE_KIND;
  return getTradeKind(mainTrade);
}

/** برچسب فارسی providerKind برای پروفایل و پنل ادمین */
export const PROVIDER_KIND_FA: Record<TradeKind, string> = {
  SERVICE: "نصاب خدمات",
  TRANSPORT: "وانت بار",
};
