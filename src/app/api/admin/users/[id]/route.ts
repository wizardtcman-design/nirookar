import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { writeAudit } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/session";

/**
 * /api/admin/users/[id] — پروفایل کامل کاربر (GET) و ویرایش (PATCH) و حذف نرم (DELETE).
 * بیلد 021 بخش ۳.۱:
 *  - GET: پروفایل کامل + فعالیت‌ها (سفارش‌ها، آگهی‌ها، نمونه‌کار، چت‌ها، کیف پول، امانی، Audit مرتبط)
 *  - PATCH: تغییر status/isTest/اطلاعات پایه — تغییر role فقط مدیر ارشد
 *  - DELETE: فقط مدیر ارشد — حذف نرم (deletedAt) + حذف نشست‌ها + Audit با دلیل اجباری
 */

/** وضعیت‌های مجاز پروفایل برای PATCH */
const PROFILE_STATUSES = ["INCOMPLETE", "PENDING_VERIFICATION", "ACTIVE", "BLOCKED"];

async function loadUser(userId: string) {
  return db.user.findFirst({
    where: { id: userId, role: { notIn: [...ADMIN_ROLES] } },
    include: {
      customerProfile: true,
      installerProfile: true,
      shopProfile: true,
    },
  });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.view");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const user = await loadUser(id);
  if (!user) {
    return NextResponse.json({ ok: false, error: "کاربر یافت نشد." }, { status: 404 });
  }

  const [orders, posts, portfolios, chats, wallet, escrows, audits, sessions] = await Promise.all([
    db.order.findMany({
      where: { OR: [{ customerId: id }, { installerId: id }, { shopId: id }] },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, orderNumber: true, tradeCode: true, status: true, escrowStatus: true, estimatedAmount: true, depositAmount: true, createdAt: true, customerId: true, installerId: true },
    }),
    db.customerPost.findMany({
      where: { customerId: id },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, title: true, status: true, city: true, createdAt: true },
    }),
    db.portfolioItem.findMany({
      where: { installerProfile: { userId: id } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, title: true, description: true, createdAt: true },
    }).catch(() => []),
    db.chatThread.findMany({
      where: { OR: [{ customerId: id }, { peerId: id }] },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, status: true, lastMessageAt: true, createdAt: true },
    }),
    db.customerWallet.findUnique({ where: { userId: id }, select: { balance: true, bnplApproved: true } }).catch(() => null),
    db.escrowHold.findMany({
      where: { OR: [{ customerId: id }, { installerId: id }, { shopId: id }] },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, status: true, amountCaptured: true, amountReleased: true, createdAt: true },
    }),
    db.auditLog.findMany({
      where: { OR: [{ actorId: id }, { entityId: id }] },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: { id: true, action: true, actorName: true, entityType: true, details: true, createdAt: true },
    }),
    db.session.count({ where: { userId: id } }),
  ]);

  return NextResponse.json({
    ok: true,
    user: {
      id: user.id,
      displayName: user.displayName,
      phone: user.phone,
      nationalId: user.nationalId,
      role: user.role,
      isTest: user.isTest,
      createdAt: user.createdAt.toISOString(),
      lastActiveAt: user.lastActiveAt ? user.lastActiveAt.toISOString() : null,
      status:
        user.role === "installer"
          ? (user.installerProfile?.status ?? "INCOMPLETE")
          : user.role === "shop"
            ? (user.shopProfile?.status ?? "INCOMPLETE")
            : "ACTIVE",
      profiles: {
        customer: user.customerProfile ? { city: user.customerProfile.city, neighborhood: user.customerProfile.neighborhood } : null,
        installer: user.installerProfile
          ? {
              fullName: user.installerProfile.fullName,
              city: user.installerProfile.city,
              mainTrade: user.installerProfile.mainTrade,
              status: user.installerProfile.status,
              rating: user.installerProfile.rating,
              bio: user.installerProfile.bio,
              residenceAddress: user.installerProfile.residenceAddress,
              postalCode: user.installerProfile.postalCode,
            }
          : null,
        shop: user.shopProfile
          ? {
              shopName: user.shopProfile.shopName,
              ownerName: user.shopProfile.ownerName,
              categoryCode: user.shopProfile.categoryCode,
              status: user.shopProfile.status,
              contactPhone: user.shopProfile.contactPhone,
              sheba: user.shopProfile.sheba,
            }
          : null,
      },
    },
    activity: {
      orders: orders.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() })),
      posts: posts.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })),
      portfolios: (portfolios as { id: string; title: string; description: string | null; createdAt: Date }[]).map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        createdAt: p.createdAt.toISOString(),
      })),
      chats: chats.map((c) => ({ ...c, createdAt: c.createdAt.toISOString(), lastMessageAt: c.lastMessageAt?.toISOString() ?? null })),
      escrows: escrows.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
      wallet,
      sessions,
      audits: audits.map((a) => ({ ...a, createdAt: a.createdAt.toISOString(), details: a.details ? JSON.parse(a.details) : null })),
    },
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const user = await loadUser(id);
  if (!user) {
    return NextResponse.json({ ok: false, error: "کاربر یافت نشد." }, { status: 404 });
  }

  let body: {
    status?: string;
    isTest?: boolean;
    role?: string;
    displayName?: string;
    city?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const changedFields: Record<string, { from: unknown; to: unknown }> = {};

  // تغییر نقش فقط مدیر ارشد
  if (body.role && body.role !== user.role) {
    if (guard.adminRole !== "super_admin") {
      return NextResponse.json(
        { ok: false, error: "تغییر نقش کاربر فقط با حساب مدیر ارشد امکان‌پذیر است." },
        { status: 403 },
      );
    }
    if (!["customer", "installer", "shop"].includes(body.role)) {
      return NextResponse.json({ ok: false, error: "نقش نامعتبر است." }, { status: 400 });
    }
    changedFields.role = { from: user.role, to: body.role };
    await db.user.update({ where: { id }, data: { role: body.role } });
  }

  if (typeof body.isTest === "boolean" && body.isTest !== user.isTest) {
    changedFields.isTest = { from: user.isTest, to: body.isTest };
    await db.user.update({ where: { id }, data: { isTest: body.isTest } });
  }

  if (body.displayName && body.displayName.trim() && body.displayName.trim() !== user.displayName) {
    changedFields.displayName = { from: user.displayName, to: body.displayName.trim().slice(0, 60) };
    await db.user.update({ where: { id }, data: { displayName: body.displayName.trim().slice(0, 60) } });
  }

  // تغییر وضعیت پروفایل (مسدود/آزاد/فعال)
  if (body.status && PROFILE_STATUSES.includes(body.status)) {
    if (user.role === "installer" && user.installerProfile && user.installerProfile.status !== body.status) {
      changedFields.status = { from: user.installerProfile.status, to: body.status };
      await db.installerProfile.update({ where: { id: user.installerProfile.id }, data: { status: body.status } });
    } else if (user.role === "shop" && user.shopProfile && user.shopProfile.status !== body.status) {
      changedFields.status = { from: user.shopProfile.status, to: body.status };
      await db.shopProfile.update({ where: { id: user.shopProfile.id }, data: { status: body.status } });
    } else if (user.role === "customer") {
      // مشتری وضعیت پروفایل ندارد — تغییر نامعتبر است مگر BLOCKED/ACTIVE که با مسدود کردن نشست هماهنگ می‌شود
      if (body.status === "BLOCKED") {
        changedFields.status = { from: "ACTIVE", to: "BLOCKED" };
        await db.session.deleteMany({ where: { userId: id } });
      }
    }

    // هماهنگی نشست‌ها: مسدود → حذف همه نشست‌ها
    if (body.status === "BLOCKED") {
      await db.session.deleteMany({ where: { userId: id } });
    }
  }

  if (Object.keys(changedFields).length === 0) {
    return NextResponse.json({ ok: false, error: "تغییری برای ثبت وجود ندارد." }, { status: 400 });
  }

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "USER_UPDATED",
    entityType: "User",
    entityId: id,
    details: { changedFields },
  });

  return NextResponse.json({ ok: true, changedFields });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  if (guard.adminRole !== "super_admin") {
    return NextResponse.json(
      { ok: false, error: "حذف کاربر فقط با حساب مدیر ارشد امکان‌پذیر است." },
      { status: 403 },
    );
  }

  const { id } = await params;
  let body: { reason?: string };
  try {
    body = (await request.json()) as { reason?: string };
  } catch {
    body = {};
  }
  const reason = (body.reason ?? "").trim();
  if (!reason) {
    return NextResponse.json({ ok: false, error: "دلیل حذف الزامی است." }, { status: 400 });
  }

  const user = await loadUser(id);
  if (!user) {
    return NextResponse.json({ ok: false, error: "کاربر یافت نشد." }, { status: 404 });
  }
  if (user.deletedAt) {
    return NextResponse.json({ ok: false, error: "این کاربر قبلاً حذف شده است." }, { status: 400 });
  }

  // حذف نرم — رکورد می‌ماند، نشست‌ها حذف می‌شوند
  await db.user.update({ where: { id }, data: { deletedAt: new Date() } });
  await db.session.deleteMany({ where: { userId: id } });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: "USER_SOFT_DELETED",
    entityType: "User",
    entityId: id,
    details: { reason, displayName: user.displayName, phone: user.phone },
  });

  return NextResponse.json({ ok: true, message: "کاربر به‌صورت نرم حذف شد — داده‌های مرجع برای گزارش تاریخی باقی ماند." });
}
