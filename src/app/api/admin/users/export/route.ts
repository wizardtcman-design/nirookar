import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { ADMIN_ROLES } from "@/server/session";

/**
 * GET /api/admin/users/export — خروجی CSV کاربران (بیلد 021 بخش ۹).
 * ستون‌ها: شناسه، نام، موبایل، کد ملی، نقش، شهر، وضعیت، تاریخ عضویت، آخرین فعالیت.
 * در CSV اعداد کامل (بدون ماسک) می‌آید — فقط ادمین مجاز؛ کنترل سمت سرور.
 * شهرک نویسه BOM برای سازگاری اکسل با فارسی.
 */

function csvEscape(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("users.view");
  if (!guard.ok) return guard.response;

  const users = await db.user.findMany({
    where: { role: { notIn: [...ADMIN_ROLES] }, deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      displayName: true,
      phone: true,
      nationalId: true,
      role: true,
      isTest: true,
      createdAt: true,
      lastActiveAt: true,
      customerProfile: { select: { city: true } },
      installerProfile: { select: { city: true, status: true } },
      shopProfile: { select: { shopName: true, status: true } },
    },
  });

  const roleFa = (role: string): string =>
    role === "customer" ? "مشتری" : role === "installer" ? "نصاب" : role === "shop" ? "فروشگاه" : role;

  const statusFa = (status: string): string =>
    ({
      INCOMPLETE: "ناقص",
      PENDING_VERIFICATION: "در انتظار تأیید",
      ACTIVE: "فعال",
      BLOCKED: "مسدود",
    })[status] ?? status;

  const header = "شناسه,نام,موبایل,کد ملی,نقش,شهر,وضعیت,تاریخ عضویت,آخرین فعالیت,حساب آزمایشی";
  const lines = users.map((user) => {
    const status =
      user.role === "installer"
        ? (user.installerProfile?.status ?? "INCOMPLETE")
        : user.role === "shop"
          ? (user.shopProfile?.status ?? "INCOMPLETE")
          : "ACTIVE";
    const city = user.customerProfile?.city ?? user.installerProfile?.city ?? "";
    const lastActive = user.lastActiveAt ? user.lastActiveAt.toISOString() : "";
    return [
      user.id,
      user.displayName,
      user.phone,
      user.nationalId ?? "",
      roleFa(user.role),
      city,
      statusFa(status),
      user.createdAt.toISOString(),
      lastActive,
      user.isTest ? "بله" : "خیر",
    ]
      .map(csvEscape)
      .join(",");
  });

  const csv = `\uFEFF${header}\n${lines.join("\n")}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nirookar-users-${Date.now()}.csv"`,
    },
  });
}
