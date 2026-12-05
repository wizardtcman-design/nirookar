import { NextResponse } from "next/server";
import { sanitizePlatformSettings, type BannerItem, type BannerLinkType } from "@shared/platform-settings";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { loadPlatformSettings } from "@/server/installer-view";

/**
 * CRUD بنرهای اسلایدشو — بیلد 020 (دستور مالک، بخش ۶).
 *
 * بنرها در PlatformSettings.banners ذخیره می‌شوند (بدون جدول DB) و هر تغییر
 * از مسیر sanitizePlatformSettings رد می‌شود (حداکثر ۱۰ بنر، فیلدهای ناقص حذف).
 * GET    — لیست کامل همه بنرها (حتی غیرفعال) — مجوز settings.view
 * POST   — افزودن بنر — مجوز settings.manage
 * PUT    — ذخیره کل آرایه (ویرایش/ترتیب/فعال‌سازی گروهی) — مجوز settings.manage
 * DELETE — حذف با ?id= — مجوز settings.manage
 * هر تغییر در Audit Log ثبت می‌شود.
 */

const BANNER_LINK_TYPES: readonly BannerLinkType[] = ["EXTERNAL", "SHOP", "INSTALLER", "POST", "NONE"];

function normalizeBannerInput(raw: unknown, index: number): BannerItem | null {
  const candidate = (raw ?? {}) as Partial<BannerItem>;
  const title = String(candidate.title ?? "").trim();
  const imageUrl = String(candidate.imageUrl ?? "").trim();
  if (!title || !imageUrl) return null;

  const linkType: BannerLinkType =
    candidate.linkType && BANNER_LINK_TYPES.includes(candidate.linkType) ? candidate.linkType : "NONE";

  return {
    id: typeof candidate.id === "string" && candidate.id ? candidate.id : `banner-${Date.now()}-${index}`,
    title: title.slice(0, 120),
    subtitle: candidate.subtitle ? String(candidate.subtitle).trim().slice(0, 200) : null,
    imageUrl,
    linkType,
    linkTarget: linkType === "NONE" ? null : candidate.linkTarget ? String(candidate.linkTarget).trim().slice(0, 500) : null,
    sortOrder: Number.isFinite(Number(candidate.sortOrder)) ? Math.round(Number(candidate.sortOrder)) : index,
    isActive: Boolean(candidate.isActive ?? true),
    startDate: typeof candidate.startDate === "string" && candidate.startDate ? candidate.startDate : null,
    endDate: typeof candidate.endDate === "string" && candidate.endDate ? candidate.endDate : null,
  };
}

async function persistBanners(
  banners: BannerItem[],
  actor: { id: string; displayName: string; role: string },
  action: string,
): Promise<PlatformSettingsAfterSave> {
  const current = await loadPlatformSettings();
  const merged = { ...current, banners };
  const settings = sanitizePlatformSettings(merged as Parameters<typeof sanitizePlatformSettings>[0]);

  await db.platformSettings.upsert({
    where: { id: "singleton" },
    update: { dataJson: JSON.stringify(settings), updatedAt: new Date() },
    create: { id: "singleton", dataJson: JSON.stringify(settings) },
  });

  await writeAudit({
    actorId: actor.id,
    actorName: actor.displayName,
    actorRole: actor.role,
    action,
    entityType: "Banner",
    entityId: null,
    details: { count: banners.length, action },
  });

  return { banners: settings.banners };
}

type PlatformSettingsAfterSave = { banners: BannerItem[] };

export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("settings.view");
  if (!guard.ok) return guard.response;

  const settings = await loadPlatformSettings();
  return NextResponse.json({ ok: true, banners: settings.banners });
}

export async function POST(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("settings.manage");
  if (!guard.ok) return guard.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "بدنه درخواست نامعتبر است." }, { status: 400 });
  }

  const current = await loadPlatformSettings();
  if (current.banners.length >= 10) {
    return NextResponse.json({ ok: false, error: "حداکثر ۱۰ بنر مجاز است. ابتدا یکی را حذف کنید." }, { status: 400 });
  }

  const banner = normalizeBannerInput(body, current.banners.length);
  if (!banner) {
    return NextResponse.json({ ok: false, error: "عنوان و عکس بنر الزامی است." }, { status: 400 });
  }

  const result = await persistBanners(
    [...current.banners, banner],
    guard.user,
    "BANNER_CREATE",
  );
  return NextResponse.json({ ok: true, banners: result.banners, createdId: banner.id });
}

export async function PUT(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("settings.manage");
  if (!guard.ok) return guard.response;

  let body: { banners?: unknown };
  try {
    body = (await request.json()) as { banners?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: "بدنه درخواست نامعتبر است." }, { status: 400 });
  }
  if (!Array.isArray(body.banners)) {
    return NextResponse.json({ ok: false, error: "آرایه بنرها الزامی است." }, { status: 400 });
  }

  const banners = body.banners
    .slice(0, 10)
    .map((item, index) => normalizeBannerInput(item, index))
    .filter((item): item is BannerItem => item !== null);

  const result = await persistBanners(banners, guard.user, "BANNER_UPDATE");
  return NextResponse.json({ ok: true, banners: result.banners });
}

export async function DELETE(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("settings.manage");
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get("id") ?? "").trim();
  if (!id) {
    return NextResponse.json({ ok: false, error: "پارامتر id الزامی است." }, { status: 400 });
  }

  const current = await loadPlatformSettings();
  const remaining = current.banners.filter((banner) => banner.id !== id);
  if (remaining.length === current.banners.length) {
    return NextResponse.json({ ok: false, error: "بنر یافت نشد." }, { status: 404 });
  }

  const result = await persistBanners(remaining, guard.user, "BANNER_DELETE");
  return NextResponse.json({ ok: true, banners: result.banners });
}
