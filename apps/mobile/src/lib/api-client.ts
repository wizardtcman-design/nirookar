import * as SecureStore from "expo-secure-store";

/**
 * کلاینت HTTP اپ موبایل نیروکار — بیلد 023 (هم‌ترازی کیف پول یکپارچه).
 *
 *  - توکن نشست در expo-secure-store با کلیدهای «nirookar_token» و
 *    «nirookar_role» نگه‌داری می‌شود و در همه درخواست‌ها به‌صورت
 *    «Authorization: Bearer <token>» فرستاده می‌شود (کاملاً جدا از کوکی
 *    httpOnly وب — سرور هر دو کانال را می‌پذیرد).
 *  - آدرس سرور (API Base URL) از این ترتیب خوانده می‌شود:
 *      ۱) مقدار ذخیره‌شده در «تنظیمات توسعه‌دهنده» (SecureStore)
 *      ۲) متغیر ساخت EXPO_PUBLIC_API_BASE_URL (اگر هنگام build ست شده باشد)
 *      ۳) خالی — در این حالت هر فراخوانی با خطای «سرور تنظیم نشده» رد می‌شود
 *        و صفحه‌ها بنر قرمز صادقانه «اتصال به سرور برقرار نیست» نشان می‌دهند.
 *  - هیچ داده نمایشی جعلی از این لایه برنمی‌گردد؛ خطاها استاندارد و شفاف‌اند.
 */

/** کلیدهای SecureStore — طبق دستور مالک */
export const SECURE_KEYS = {
  token: "nirookar_token",
  role: "nirookar_role",
  apiBase: "nirookar_api_base",
} as const;

const DEFAULT_TIMEOUT_MS = 15_000;

/** متغیر ساخت — اگر در زمان build ست نشده باشد خالی است (حالت بدون سرور) */
const BUILD_API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL?.trim() ?? "";

export class ApiError extends Error {
  /** کد خطای استاندارد برای نمایش — NETWORK / TIMEOUT / SERVER_CONFIG / HTTP */
  code: "NETWORK" | "TIMEOUT" | "SERVER_CONFIG" | "HTTP";
  /** کد وضعیت HTTP در صورت رسیدن پاسخ */
  status: number | null;

  constructor(message: string, code: ApiError["code"], status: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

/* ─────────── مدیریت آدرس سرور ─────────── */

let cachedApiBase: string | null = null;

/** خواندن آدرس سرور — از تنظیمات توسعه‌دهنده، سپس متغیر ساخت؛
 *  بیلد 029: مقدار ذخیره‌شدهٔ «خالی» هم نادیده گرفته می‌شود تا کاربری که
 *  روزی فیلد را خالی ذخیره کرده در تلهٔ «آدرس سرور تنظیم نشده» نماند. */
export async function getApiBaseUrl(): Promise<string> {
  if (cachedApiBase !== null) return cachedApiBase;
  try {
    const saved = await SecureStore.getItemAsync(SECURE_KEYS.apiBase);
    const savedTrimmed = saved?.trim() ?? "";
    const base = savedTrimmed || BUILD_API_BASE_URL;
    cachedApiBase = base;
    return base;
  } catch {
    cachedApiBase = BUILD_API_BASE_URL;
  }
  return BUILD_API_BASE_URL;
}

/** ذخیره آدرس سرور در SecureStore (صفحه تنظیمات توسعه‌دهنده) */
export async function setApiBaseUrl(url: string): Promise<void> {
  const trimmed = url.trim().replace(/\/+$/, "");
  try {
    if (trimmed) {
      await SecureStore.setItemAsync(SECURE_KEYS.apiBase, trimmed);
    } else {
      await SecureStore.deleteItemAsync(SECURE_KEYS.apiBase);
    }
  } catch {
    /* SecureStore در دسترس نیست — مقدار در حافظه نشست می‌ماند */
  }
  cachedApiBase = trimmed || BUILD_API_BASE_URL;
}

/** آدرس متغیر ساخت برای نمایش در تنظیمات توسعه‌دهنده */
export function getBuildApiBaseUrl(): string {
  return BUILD_API_BASE_URL;
}

/* ─────────── مدیریت توکن نشست ─────────── */

export async function saveSessionToken(token: string, role: string): Promise<void> {
  await SecureStore.setItemAsync(SECURE_KEYS.token, token);
  await SecureStore.setItemAsync(SECURE_KEYS.role, role);
}

export async function getSessionToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(SECURE_KEYS.token);
  } catch {
    return null;
  }
}

export async function getSessionRole(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(SECURE_KEYS.role);
  } catch {
    return null;
  }
}

export async function clearSessionToken(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(SECURE_KEYS.token);
    await SecureStore.deleteItemAsync(SECURE_KEYS.role);
  } catch {
    /* خروج کامل سمت کلاینت — بهترین تلاش */
  }
}

/* ─────────── فراخوانی‌های استاندارد ─────────── */

async function request<T>(
  path: string,
  init: {
    method: string;
    body?: unknown;
    timeoutMs?: number;
    /** بیلد 023 — هدرهای اضافه (مثل X-Idempotency-Key)؛ توکن نشست همیشه آخر و برنده است */
    headers?: Record<string, string>;
  },
): Promise<T> {
  const base = await getApiBaseUrl();
  if (!base) {
    throw new ApiError(
      "آدرس سرور تنظیم نشده است — از «تنظیمات توسعه‌دهنده» آدرس API را وارد کنید.",
      "SERVER_CONFIG",
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), init.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  let token: string | null = null;
  try {
    token = await getSessionToken();
  } catch {
    token = null;
  }

  try {
    const response = await fetch(`${base}${path}`, {
      method: init.method,
      headers: {
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => null)) as
      | (T & { ok?: boolean; error?: string })
      | null;

    if (!response.ok || !data || data.ok === false) {
      const message =
        data && typeof data.error === "string"
          ? data.error
          : `خطای سرور (${response.status}) — دوباره تلاش کنید.`;
      throw new ApiError(message, "HTTP", response.status);
    }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ApiError(
        "اتصال به سرور برقرار نشد — زمان انتقال به پایان رسید.",
        "TIMEOUT",
      );
    }
    throw new ApiError(
      "اتصال به سرور برقرار نیست — اینترنت یا آدرس سرور را بررسی کنید.",
      "NETWORK",
    );
  } finally {
    clearTimeout(timeout);
  }
}

export function apiGet<T>(path: string, timeoutMs?: number, headers?: Record<string, string>): Promise<T> {
  return request<T>(path, { method: "GET", timeoutMs, headers });
}

export function apiPost<T>(
  path: string,
  body?: unknown,
  timeoutMs?: number,
  headers?: Record<string, string>,
): Promise<T> {
  return request<T>(path, { method: "POST", body, timeoutMs, headers });
}

export function apiPatch<T>(
  path: string,
  body?: unknown,
  timeoutMs?: number,
  headers?: Record<string, string>,
): Promise<T> {
  return request<T>(path, { method: "PATCH", body, timeoutMs, headers });
}

export function apiPut<T>(
  path: string,
  body?: unknown,
  timeoutMs?: number,
  headers?: Record<string, string>,
): Promise<T> {
  return request<T>(path, { method: "PUT", body, timeoutMs, headers });
}

export function apiDelete<T>(path: string, timeoutMs?: number, headers?: Record<string, string>): Promise<T> {
  return request<T>(path, { method: "DELETE", timeoutMs, headers });
}

/* ─────────── تست اتصال (تنظیمات توسعه‌دهنده) ─────────── */

export interface HealthResult {
  ok: boolean;
  version: string;
  build: string;
  time: string;
}

/** GET /api/health — بدون احراز هویت؛ برای «تست اتصال» صفحه پنهان */
export async function testApiConnection(timeoutMs = 8_000): Promise<HealthResult> {
  return request<HealthResult>("/api/health", { method: "GET", timeoutMs });
}

/** پیام استاندارد برای نمایش در بنر قرمز — بدون هیچ داده جعلی */
export function connectionErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "اتصال به سرور برقرار نیست — دوباره تلاش کنید.";
}

/** کد خطای استاندارد برای نمایش کنار پیام (تنظیمات توسعه‌دهنده) */
export function connectionErrorCode(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "HTTP" && error.status) return `HTTP ${error.status}`;
    return error.code;
  }
  return "UNKNOWN";
}
