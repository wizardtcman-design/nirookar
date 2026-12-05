import { NextResponse } from "next/server";
import { ADMIN_ROLES } from "@/server/session";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/users — مدیریت متمرکز کاربران (بیلد 021، بخش ۳.۱).
 *
 * فیلترها: q (نام/موبایل/کدملی)، role، status، city، verified، isTest، sort.
 * صفحه‌بندی: page / pageSize (پیش‌فرض ۲۵، حداکثر ۱۰۰).
 * خروجی هر ردیف: نام، موبایل ماسک‌شده، کدملی ماسک‌شده، نقش، شهر، وضعیت،
 * روزهای عضویت، آخرین فعالیت، isTest، extra (شغل اصلی نصاب یا نام فروشگاه).
 * شماره کامل و کدملی کامل هرگز در لیست نمی‌آید — فقط در پروفایل تکی (ادمین).
 */

const ALL_ROLES = ["customer", "installer", "shop"] as const;
const ALL_STATUSES = ["INCOMPLETE", "PENDING_VERIFICATION", "ACTIVE", "BLOCKED"] as const;

export interface AdminUserRow {
  id: string;
  displayName: string;
  phoneMasked: string;
  nationalIdMasked: string | null;
  role: string;
  city: string | null;
  status: string;
  createdAt: string;
  membershipDays: number;
  lastActiveAt: string | null;
  isTest: boolean;
  avatarUrl: string | null;
  extra: string | null;
}

/** ماسک شماره موبایل — ۹۸۹…XXX4 — برای نمایش لیست */
function maskPhone(phone: string): string {
  if (phone.length < 6) return "•••";
  return `${phone.slice(0, 4)}•••${phone.slice(-3)}`;
}

/** ماسک کد ملی — نگه‌داشتن ۳ رقم اول و آخر */
function maskNationalId(nationalId: string | null): string | null {
  if (!nationalId || nationalId.length < 8) return null;
  return `${nationalId.slice(0, 3)}•••••${nationalId.slice(-3)}`;
}

export function deriveStatus(role: string, profileStatus: string | null | undefined): string {
  if (role === "installer") return profileStatus ?? "INCOMPLETE";
  if (role === "shop") return profileStatus ?? "INCOMPLETE";
  return profileStatus ?? "ACTIVE";
}

export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("users.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const role = url.searchParams.get("role") ?? "all";
  const status = url.searchParams.get("status") ?? "all";
  const city = url.searchParams.get("city") ?? "all";
  const verified = url.searchParams.get("verified") === "1";
  const isTest = url.searchParams.get("isTest") === "1";
  const sort = url.searchParams.get("sort") ?? "newest";
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
  const pageSize = Math.min(100, Math.max(5, Number(url.searchParams.get("pageSize") ?? 25)));

  const where: Prisma.UserWhereInput = { role: { notIn: [...ADMIN_ROLES] }, deletedAt: null };

  if (q) {
    where.OR = [
      { displayName: { contains: q } },
      { phone: { contains: q } },
      { nationalId: { contains: q } },
    ];
  }
  if ((ALL_ROLES as readonly string[]).includes(role)) where.role = role;
  if (isTest) where.isTest = true;

  // فیلتر شهر از پروفایل نقش مربوطه
  if (city !== "all") {
    where.OR = [
      { customerProfile: { city } },
      { installerProfile: { city } },
    ];
    // اگر q هم هست، ترکیب AND شود
    if (q) {
      where.AND = [
        { OR: where.OR },
        { OR: [{ displayName: { contains: q } }, { phone: { contains: q } }, { nationalId: { contains: q } }] },
      ];
      delete where.OR;
    }
  }

  // فیلتر وضعیت — به پروفایل نقش مربوطه نگاشت می‌شود
  if ((ALL_STATUSES as readonly string[]).includes(status)) {
    const statusCondition: Record<string, unknown> = {};
    if (status === "BLOCKED") {
      // مسدود = نشست‌ها حذف شده با پرچم blocked — در بیلد 021 با فیلد status در پروفایل
      statusCondition.installerProfile = { status: "BLOCKED" };
      statusCondition.shopProfile = { status: "BLOCKED" };
      where.OR = [
        { role: "installer", installerProfile: { status: "BLOCKED" } },
        { role: "shop", shopProfile: { status: "BLOCKED" } },
      ];
    } else {
      where.OR = [
        { role: "installer", installerProfile: { status } },
        { role: "shop", shopProfile: { status } },
        ...(status === "ACTIVE" ? [{ role: "customer" }] : []),
      ];
    }
    if (q || city !== "all") {
      // ترکیب فیلتر وضعیت با سایر فیلترها
      where.AND = [where.AND ?? [], { OR: where.OR }].filter(Boolean) as Prisma.UserWhereInput[];
      delete where.OR;
    }
  }

  // فیلتر «فقط تأییدشده (سفته)» — قرارداد امضاشده + وضعیت ACTIVE
  if (verified) {
    where.OR = [
      { role: "installer", installerProfile: { contractSignedAt: { not: null }, status: "ACTIVE" } },
      { role: "shop", shopProfile: { contractSignedAt: { not: null }, status: "ACTIVE" } },
    ];
  }

  const orderBy: Prisma.UserOrderByWithRelationInput =
    sort === "oldest" ? { createdAt: "asc" } : { createdAt: "desc" };

  const [total, users] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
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
        installerProfile: { select: { city: true, status: true, mainTrade: true, fullName: true } },
        shopProfile: { select: { shopName: true, status: true } },
      },
    }),
  ]);

  const now = Date.now();
  const rows: AdminUserRow[] = users.map((user) => {
    const profileStatus =
      user.role === "installer" ? user.installerProfile?.status : user.role === "shop" ? user.shopProfile?.status : "ACTIVE";
    const city = user.customerProfile?.city ?? user.installerProfile?.city ?? null;
    const membershipDays = Math.max(0, Math.floor((now - user.createdAt.getTime()) / 86_400_000));
    return {
      id: user.id,
      displayName: user.displayName,
      phoneMasked: maskPhone(user.phone),
      nationalIdMasked: maskNationalId(user.nationalId),
      role: user.role,
      city,
      status: deriveStatus(user.role, profileStatus),
      createdAt: user.createdAt.toISOString(),
      membershipDays,
      lastActiveAt: user.lastActiveAt ? user.lastActiveAt.toISOString() : null,
      isTest: user.isTest,
      avatarUrl: null,
      extra:
        user.role === "installer"
          ? (user.installerProfile?.fullName ?? null)
          : user.role === "shop"
            ? (user.shopProfile?.shopName ?? null)
            : null,
    };
  });

  // sort=mostActive — آخرین فعالیت در حافظه مرتب می‌شود (صفحه جاری)
  if (sort === "mostActive") {
    rows.sort((a, b) => (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? ""));
  }

  return NextResponse.json({
    ok: true,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    users: rows,
  });
}
