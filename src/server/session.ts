import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import type { AdminRole } from "@shared/admin-rbac";

/**
 * مدیریت نشست — بیلد 014 (دستور مالک): دوکاناله.
 *
 *  - وب: کوکی httpOnly با توکن تصادفی ۳۲ بایتی (بدون تغییر از بیلدهای قبلی).
 *  - موبایل (بیلد 014): هدر «Authorization: Bearer <token>» از همان جدول Session
 *    با انقضای حداقل ۳۰ روز و userAgent = "mobile".
 *
 * هیچ رمز یا توکنی در localStorage یا کد سمت کلاینت وب ذخیره نمی‌شود.
 *
 * «getSessionUser» هر دو کانال را می‌خواند: اول هدر Bearer (اگر باشد) و در
 * غیر این‌صورت کوکی — بنابراین همه endpointهای محافظت‌شده موجود (پنل نصاب،
 * فروشگاه، مشتری و پنل مدیریت) به‌طور خودکار درخواست‌های موبایل را هم می‌پذیرند.
 */

export const SESSION_COOKIE = "nirookar_session";
const SESSION_TTL_DAYS = 14;
/** بیلد 014 — انقضای نشست موبایل: حداقل ۳۰ روز (دستور مالک) */
export const MOBILE_SESSION_TTL_DAYS = 30;
/** برچسب userAgent نشست‌های اپ موبایل در جدول Session */
export const MOBILE_USER_AGENT = "mobile";

export interface SessionUser {
  id: string;
  phone: string;
  role: string;
  displayName: string;
  /** نقش مدیریتی در صورت داشتن دسترسی ادمین */
  adminRole: AdminRole | null;
  createdAt: Date;
}

export const ADMIN_ROLES: readonly string[] = [
  "super_admin",
  "ops_manager",
  "finance_manager",
  "support_specialist",
  "auditor",
];

export function isAdminRole(role: string): role is AdminRole {
  return ADMIN_ROLES.includes(role);
}

/** نقش‌های مجاز برای ورود موبایل — سه نقش اصلی + نقش‌های مدیریتی */
export const MOBILE_ALLOWED_ROLES: readonly string[] = [
  "customer",
  "installer",
  "shop",
  ...ADMIN_ROLES,
];

async function resolveTokenUser(token: string): Promise<SessionUser | null> {
  if (!token) return null;

  const session = await db.session.findUnique({
    where: { token },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() < Date.now()) {
    await db.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  return {
    id: session.user.id,
    phone: session.user.phone,
    role: session.user.role,
    displayName: session.user.displayName,
    adminRole: isAdminRole(session.user.role) ? (session.user.role as AdminRole) : null,
    createdAt: session.user.createdAt,
  };
}

/** ساخت نشست کوکی وب (کوکی httpOnly ست می‌شود؛ توکن برگردانده نمی‌شود) */
export async function createSession(userId: string, role: string): Promise<void> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await db.session.create({ data: { token, userId, role, expiresAt } });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });
}

/**
 * بیلد 014 — ساخت نشست موبایل (Bearer): توکن برگردانده می‌شود تا اپ موبایل آن
 * را در expo-secure-store نگه دارد؛ انقضا ۳۰ روز و userAgent = "mobile".
 */
export async function createMobileSession(userId: string, role: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + MOBILE_SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await db.session.create({ data: { token, userId, role, expiresAt, userAgent: MOBILE_USER_AGENT } });

  return token;
}

/** حذف نشست با توکن صریح — برای خروج موبایل (POST /api/auth/mobile/logout) */
export async function destroySessionByToken(token: string): Promise<void> {
  if (!token) return;
  await db.session.deleteMany({ where: { token } }).catch(() => undefined);
}

/**
 * خواندن کاربر لاگین‌شده — هر دو کانال:
 *  ۱) هدر «Authorization: Bearer» (اپ موبایل — بیلد 014)
 *  ۲) کوکی httpOnly (وب)
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  // کانال ۱ — موبایل (Bearer)
  try {
    const headerList = await headers();
    const authorization = headerList.get("authorization");
    if (authorization?.startsWith("Bearer ")) {
      const token = authorization.slice(7).trim();
      if (token) {
        const user = await resolveTokenUser(token);
        if (user) return user;
        // توکن نامعتبر — به کوکی هم نگاه می‌کنیم (مثلاً وب با هدر خالی اشتباه)
      }
    }
  } catch {
    // خارج از محیط Request (مثلاً در render سرور) — ادامه به کانال کوکی
  }

  // کانال ۲ — وب (کوکی httpOnly)
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  return resolveTokenUser(token);
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.session.deleteMany({ where: { token } }).catch(() => undefined);
  }
  cookieStore.delete(SESSION_COOKIE);
}
