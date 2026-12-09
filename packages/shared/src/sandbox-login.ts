/**
 * بیلد 031 — حالت دیباگ ورود (Sandbox Debug Login) — منبع مشترک وب و موبایل.
 *
 * دستور مالک: «فعلاً ورودی‌ها را با شمارهٔ پیش‌فرض و یک رمز پیش‌فرض بساز تا
 * بدون شمارهٔ واقعی راحت وارد پنل‌ها شویم و دیباگ کنیم؛ آخرِ کار سندباکس حذف
 * می‌شود و با شمارهٔ واقعی ثبت‌نام و ورود خواهیم کرد.»
 *
 * رفتار:
 * - ورودی‌های فرم ورود (شمارهٔ موبایل + رمز) از پیش با حساب دیباگ همان نقش پر می‌شوند —
 *   یک ضربه روی «ورود» کافی است؛ هیچ شمارهٔ واقعی لازم نیست.
 * - حساب‌ها همان حساب‌های Seed سرور هستند (رمز همه: 123456).
 * - کلید قطع برای نسخهٔ نهایی: متغیر محیطی NIROOKAR_SANDBOX_LOGIN=false (وب) یا
 *   EXPO_PUBLIC_SANDBOX_LOGIN=false (موبایل) — با خاموشی، فرم‌ها کاملاً خالی
 *   باز می‌شوند و جریان واقعی ثبت‌نام/ورود (شمارهٔ واقعی + OTP پیامکی) برمی‌گردد.
 * - این ماژول هیچ مقدار حساسی ندارد و فقط مقدار پیش‌فرض «آزمایشی» می‌دهد؛
 *   سرور همچنان اعتبار واقعی را با API خودش بررسی می‌کند.
 */

/** رمز پیش‌فرض همهٔ حساب‌های دیباگ — همان Seed سرور (SEED_DEFAULT_PASSWORD) */
export const SANDBOX_DEBUG_PASSWORD = "123456";

/** بنر صادقانهٔ بالای فرم ورود در حالت دیباگ */
export const SANDBOX_DEBUG_BANNER =
  "حالت دیباگ فعال است — ورودی‌ها با حساب آزمایشی پر شده‌اند؛ در نسخهٔ نهایی حذف می‌شود.";

/** حساب دیباگ هر نقش — شماره‌ها دقیقاً همان حساب‌های Seed سرور هستند */
export interface SandboxDebugAccount {
  /** شمارهٔ موبایل حساب Seed */
  phone: string;
  /** رمز پیش‌فرض (همان SANDBOX_DEBUG_PASSWORD) */
  password: string;
  /** نام نمایشی برای بنر */
  displayName: string;
  /** نقش/پنل برای بنر */
  hint: string;
}

const SANDBOX_DEBUG_ACCOUNTS: Readonly<Record<string, SandboxDebugAccount>> = {
  customer: {
    phone: "09120000010",
    password: SANDBOX_DEBUG_PASSWORD,
    displayName: "سارا محمدی",
    hint: "پنل مشتری",
  },
  installer: {
    phone: "09120000101",
    password: SANDBOX_DEBUG_PASSWORD,
    displayName: "رضا کریمی",
    hint: "پنل نصاب (ویترین)",
  },
  shop: {
    phone: "09120000201",
    password: SANDBOX_DEBUG_PASSWORD,
    displayName: "انبار مرکزی دکوراسیون",
    hint: "پنل فروشگاه",
  },
  super_admin: {
    phone: "09120000001",
    password: SANDBOX_DEBUG_PASSWORD,
    displayName: "مدیر کل",
    hint: "پنل مدیریت",
  },
  ops_manager: {
    phone: "09120000002",
    password: SANDBOX_DEBUG_PASSWORD,
    displayName: "مدیر عملیات",
    hint: "پنل مدیریت",
  },
  finance_manager: {
    phone: "09120000003",
    password: SANDBOX_DEBUG_PASSWORD,
    displayName: "مدیر مالی",
    hint: "پنل مدیریت",
  },
  support_specialist: {
    phone: "09120000004",
    password: SANDBOX_DEBUG_PASSWORD,
    displayName: "کارشناس پشتیبانی",
    hint: "پنل مدیریت",
  },
  auditor: {
    phone: "09120000005",
    password: SANDBOX_DEBUG_PASSWORD,
    displayName: "بازرس / حسابرس",
    hint: "پنل مدیریت",
  },
};

/**
 * کلید قطع حالت دیباگ — پیش‌فرض روشن (فاز دیباگ جاری)؛
 * نسخهٔ نهایی با NIROOKAR_SANDBOX_LOGIN=false یا EXPO_PUBLIC_SANDBOX_LOGIN=false خاموش می‌شود.
 */
export function isSandboxLoginEnabled(): boolean {
  if (process.env.NIROOKAR_SANDBOX_LOGIN === "false") return false;
  if (process.env.EXPO_PUBLIC_SANDBOX_LOGIN === "false") return false;
  return true;
}

/**
 * حساب پیش‌پر فرم ورود برای نقش داده‌شده؛
 * وقتی حالت دیباگ خاموش است null می‌دهد و فرم‌ها خالی باز می‌شوند.
 */
export function sandboxPrefillForRole(role: string): SandboxDebugAccount | null {
  if (!isSandboxLoginEnabled()) return null;
  return SANDBOX_DEBUG_ACCOUNTS[role] ?? null;
}
