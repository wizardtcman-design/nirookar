import { NextResponse } from "next/server";
import { LEGAL_PAGE_SLUGS } from "@shared/auth-core";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";

/**
 * بیلد 026 — GET /api/legal/[slug] — صفحه قانونی عمومی (وب و موبایل).
 * فقط صفحات منتشرشده (isPublished) از این مسیر برمی‌گردند؛
 * HTML خام هرگز وجود ندارد (متن پاراگرافی سمت سرور sanitize شده است).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  await ensureSeed();
  const { slug } = await params;

  if (!LEGAL_PAGE_SLUGS.includes(slug)) {
    return NextResponse.json({ ok: false, error: "صفحه مورد نظر یافت نشد." }, { status: 404 });
  }

  const page = await db.legalPage.findUnique({ where: { slug } });

  if (!page || !page.isPublished) {
    return NextResponse.json(
      { ok: true, page: null, message: "این صفحه هنوز منتشر نشده است." },
      { status: 200 },
    );
  }

  return NextResponse.json({
    ok: true,
    page: {
      slug: page.slug,
      title: page.title,
      body: page.body,
      version: page.version,
      updatedAt: page.updatedAt.toISOString(),
    },
  });
}
