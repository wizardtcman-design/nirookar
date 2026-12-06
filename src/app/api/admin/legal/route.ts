import { NextResponse } from "next/server";
import { LEGAL_PAGE_SLUGS, LEGAL_PAGE_TITLE_FA, LEGAL_DRAFT_BODY, CURRENT_TERMS_VERSION } from "@shared/auth-core";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { writeAudit } from "@/server/audit";
import { ensureSeed } from "@/server/seed";

/**
 * بیلد 026 — GET /api/admin/legal — فهرست صفحات قانونی برای پنل ادمین.
 * اگر صفحه‌ای در دیتابیس نیست، پیش‌نویس پیش‌فرض (بدون ذخیره) نشان داده می‌شود
 * تا ادمین با یک ویرایش و ذخیره، صفحه را منتشر کند.
 */
export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  await ensureSeed();

  const pages = await db.legalPage.findMany({ orderBy: { slug: "asc" } });

  const list = LEGAL_PAGE_SLUGS.map((slug) => {
    const row = pages.find((page) => page.slug === slug);
    return {
      slug,
      title: row?.title ?? LEGAL_PAGE_TITLE_FA[slug] ?? slug,
      body: row?.body ?? LEGAL_DRAFT_BODY,
      version: row?.version ?? CURRENT_TERMS_VERSION,
      isPublished: row?.isPublished ?? false,
      updatedAt: row?.updatedAt.toISOString() ?? null,
      updatedByName: row?.updatedByName ?? null,
      /** true = هنوز در دیتابیس ذخیره نشده (فقط پیش‌نویس پیش‌فرض) */
      isNew: !row,
    };
  });

  return NextResponse.json({ ok: true, pages: list });
}

/** POST /api/admin/legal — ایجاد یا به‌روزرسانی یک صفحه قانونی (sanitize اجباری) */
export async function POST(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  await ensureSeed();

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const slug = typeof body.slug === "string" ? body.slug.trim() : "";
  if (!LEGAL_PAGE_SLUGS.includes(slug)) {
    return NextResponse.json({ ok: false, error: "صفحه قانونی نامعتبر است." }, { status: 400 });
  }

  // ── sanitize اجباری — متن پاراگرافی بدون HTML خام ──
  // حذف کامل تگ‌ها؛ خطوط خالی = پاراگراف. حداکثر طول از قیود امن (بدون هاردکد تجاری)
  const rawBody = typeof body.body === "string" ? body.body : "";
  const sanitized = rawBody
    .replace(/<[^>]*>/g, "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .slice(0, 50_000);
  const title = (typeof body.title === "string" ? body.title.trim() : "").replace(/[<>]/g, "").slice(0, 200);
  const version = (typeof body.version === "string" ? body.version.trim() : "").replace(/[<>]/g, "").slice(0, 40) || CURRENT_TERMS_VERSION;
  const isPublished = body.isPublished === true;

  if (!title) {
    return NextResponse.json({ ok: false, error: "عنوان صفحه الزامی است." }, { status: 400 });
  }

  const data = {
    slug,
    title,
    body: sanitized,
    version,
    isPublished,
    updatedBy: guard.user.id,
    updatedByName: guard.user.displayName,
  };

  const existing = await db.legalPage.findUnique({ where: { slug } });
  const page = existing
    ? await db.legalPage.update({ where: { slug }, data })
    : await db.legalPage.create({ data });

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.adminRole,
    action: existing ? "LEGAL_PAGE_UPDATED" : "LEGAL_PAGE_CREATED",
    entityType: "LegalPage",
    entityId: page.id,
    details: { slug, isPublished, version, bodyLength: sanitized.length },
  });

  return NextResponse.json({ ok: true, page: { ...page, updatedAt: page.updatedAt.toISOString() } });
}
