import { NextResponse } from "next/server";
import { validateRequiredText } from "@shared/validation";
import { isAvailableTradeKey, TRADES_REGISTRY } from "@shared/trades";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { writeAudit } from "@/server/audit";
import { forbidTransportOnInstallerRoutes } from "@/server/provider-guard";

/**
 * مدیریت نمونه‌کارهای نصاب — بیلد 013 (دستور مالک).
 *
 * GET    — لیست نمونه‌کارهای خود نصاب
 * POST   — افزودن نمونه‌کار (عنوان، شغل مرتبط از رجیستری، توضیح کوتاه، تصویر
 *          فشرده‌شده سمت کلاینت ≤۲۰۰KB با compressImageTo200KB)؛ حداکثر تعداد
 *          از PlatformSettings.maxPortfolioItems خوانده می‌شود (بدون هاردکد).
 * DELETE — حذف نمونه‌کار خود نصاب (?id=...)
 *
 * همه عملیات فقط روی پرونده خود کاربر لاگین‌شده انجام می‌شود.
 */

/** حداکثر طول dataURL تصویر نمونه‌کار (فشرده‌ساز خروجی ≤۲۰۰KB می‌دهد؛ ۴۰۰هزار کاراکتر حاشیه امن) */
const MAX_PORTFOLIO_IMAGE_DATA_URL_LENGTH = 400_000;

async function requireInstaller() {
  const session = await getSessionUser();
  if (!session) {
    return { ok: false as const, response: NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 }) };
  }
  if (session.role !== "installer") {
    return {
      ok: false as const,
      response: NextResponse.json({ ok: false, error: "مدیریت نمونه‌کار فقط برای حساب نصاب فعال است." }, { status: 403 }),
    };
  }
  /* بیلد 026 — وانت بار پنل مستقل خودش را دارد (بیلد 027) */
  const transportBlock = await forbidTransportOnInstallerRoutes(session);
  if (transportBlock) return { ok: false as const, response: transportBlock };

  const profile = await db.installerProfile.findUnique({ where: { userId: session.id } });
  if (!profile) {
    return {
      ok: false as const,
      response: NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 }),
    };
  }
  return { ok: true as const, session, profile };
}

export async function GET() {
  const guard = await requireInstaller();
  if (!guard.ok) return guard.response;

  const items = await db.portfolioItem.findMany({
    where: { installerProfileId: guard.profile.id },
    orderBy: { sortOrder: "asc" },
  });

  const settings = await loadPlatformSettings();

  return NextResponse.json({
    ok: true,
    maxItems: settings.maxPortfolioItems,
    items: items.map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      tradeId: item.tradeId,
      imageUrl: item.imageUrl,
      imageKb: item.imageKb,
    })),
  });
}

export async function POST(request: Request) {
  const guard = await requireInstaller();
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const tradeId = typeof body.tradeId === "string" ? body.tradeId.trim() : "";
  const imageUrl = typeof body.imageUrl === "string" && body.imageUrl.startsWith("data:image/") ? body.imageUrl : null;
  const imageKb = typeof body.imageKb === "number" && Number.isFinite(body.imageKb) ? Math.max(0, Math.round(body.imageKb)) : null;

  const titleCheck = validateRequiredText(title, 3);
  if (!titleCheck.ok) {
    return NextResponse.json({ ok: false, error: titleCheck.message ?? "عنوان نمونه‌کار الزامی است" }, { status: 400 });
  }
  const descriptionCheck = validateRequiredText(description, 5);
  if (!descriptionCheck.ok) {
    return NextResponse.json({ ok: false, error: descriptionCheck.message ?? "توضیح کوتاه نمونه‌کار الزامی است" }, { status: 400 });
  }
  if (!tradeId || !TRADES_REGISTRY.some((trade) => trade.key === tradeId)) {
    return NextResponse.json({ ok: false, error: "شغل مرتبط نمونه‌کار باید از رجیستری مشاغل انتخاب شود" }, { status: 400 });
  }
  if (!isAvailableTradeKey(tradeId)) {
    return NextResponse.json({ ok: false, error: "این شغل هنوز فعال نیست؛ از شغل‌های فعال انتخاب کنید" }, { status: 400 });
  }
  if (imageUrl && imageUrl.length > MAX_PORTFOLIO_IMAGE_DATA_URL_LENGTH) {
    return NextResponse.json(
      { ok: false, error: "حجم تصویر زیاد است؛ تصویر باید با فشرده‌ساز زیر ۲۰۰ کیلوبایت برسد" },
      { status: 413 },
    );
  }

  const settings = await loadPlatformSettings();
  const count = await db.portfolioItem.count({ where: { installerProfileId: guard.profile.id } });
  if (count >= settings.maxPortfolioItems) {
    return NextResponse.json(
      { ok: false, error: `حداکثر ${settings.maxPortfolioItems} نمونه‌کار مجاز است؛ ابتدا یکی را حذف کنید` },
      { status: 400 },
    );
  }

  const last = await db.portfolioItem.findFirst({
    where: { installerProfileId: guard.profile.id },
    orderBy: { sortOrder: "desc" },
  });

  const item = await db.portfolioItem.create({
    data: {
      installerProfileId: guard.profile.id,
      title,
      description,
      tradeId,
      imageUrl,
      imageKb,
      sortOrder: (last?.sortOrder ?? -1) + 1,
    },
  });

  await writeAudit({
    actorId: guard.session.id,
    actorName: guard.profile.fullName,
    actorRole: "installer",
    action: "PORTFOLIO_ITEM_ADDED",
    entityType: "PortfolioItem",
    entityId: item.id,
    details: { title, tradeId, imageKb },
  });

  return NextResponse.json({
    ok: true,
    item: {
      id: item.id,
      title: item.title,
      description: item.description,
      tradeId: item.tradeId,
      imageUrl: item.imageUrl,
      imageKb: item.imageKb,
    },
  });
}

export async function DELETE(request: Request) {
  const guard = await requireInstaller();
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.trim() ?? "";
  if (!id) {
    return NextResponse.json({ ok: false, error: "شناسه نمونه‌کار الزامی است" }, { status: 400 });
  }

  const item = await db.portfolioItem.findUnique({ where: { id } });
  if (!item || item.installerProfileId !== guard.profile.id) {
    return NextResponse.json({ ok: false, error: "نمونه‌کار یافت نشد یا متعلق به شما نیست." }, { status: 404 });
  }

  await db.portfolioItem.delete({ where: { id } });

  await writeAudit({
    actorId: guard.session.id,
    actorName: guard.profile.fullName,
    actorRole: "installer",
    action: "PORTFOLIO_ITEM_DELETED",
    entityType: "PortfolioItem",
    entityId: id,
    details: { title: item.title },
  });

  return NextResponse.json({ ok: true });
}
