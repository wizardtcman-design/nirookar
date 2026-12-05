import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { writeAudit } from "@/server/audit";
import { refreshCustomerPostRowSafely } from "@/server/search-indexer";
import {
  serializeCustomerPostCard,
  countActivePostsForCustomer,
  type CustomerPostCard,
} from "@/server/customer-posts";
import { validateCustomerPostForm } from "@shared/customer-posts";

/**
 * آگهی مشتری — بیلد 020 (دستور مالک، بخش ۲).
 *
 * GET  /api/customer-posts — لیست همگانی برای کاربران لاگین:
 *      فیلترها: q (سرچ متنی FTS5)، tagCode، status (پیش‌فرض OPEN)، city، mine=1، page/pageSize
 *      sort: newest (پیش‌فرض) | budgetHigh | budgetLow
 * POST /api/customer-posts — فقط نقش CUSTOMER:
 *      عنوان/توضیحات/تگ‌ها/بودجه/شهر/محله/عکس‌ها با اعتبارسنجی مشترک؛
 *      سقف آگهی فعال از settings.customerPosts.maxActivePerCustomer؛
 *      پس از ثبت: همگام‌سازی ایندکس FTS5 + اعلان NEW_CUSTOMER_POST به
 *      نصاب‌های هم‌شغل و فروشگاه‌های هم‌دسته + Audit Log.
 */

const PAGE_SIZE_MAX = 20;

export async function GET(request: Request) {
  await ensureSeed();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای دیدن آگهی‌ها باید وارد شوید." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const tagCode = (searchParams.get("tagCode") ?? "").trim();
  const statusParam = (searchParams.get("status") ?? "OPEN").trim();
  const city = (searchParams.get("city") ?? "").trim();
  const mine = (searchParams.get("mine") ?? "").trim() === "1";
  const sortParam = (searchParams.get("sort") ?? "newest").trim();
  const sort = ["newest", "budgetHigh", "budgetLow"].includes(sortParam) ? sortParam : "newest";
  const page = Math.max(1, Math.min(1000, Math.round(Number(searchParams.get("page") ?? 1)) || 1));
  const pageSize = Math.max(1, Math.min(PAGE_SIZE_MAX, Math.round(Number(searchParams.get("pageSize") ?? 12)) || 12));

  /* وضعیت: پیش‌فرض فقط OPEN؛ با mine=1 همه وضعیت‌ها (تب «آگهی‌های من») */
  const statusWhere = mine
    ? {}
    : ["OPEN", "CLOSED", "FULFILLED"].includes(statusParam)
      ? { status: statusParam }
      : { status: "OPEN" };

  const where = {
    ...statusWhere,
    ...(mine ? { customerId: session.id } : {}),
    ...(city ? { city } : {}),
  };

  /* سرچ متنی با FTS5 روی customer_post_search (بیلد 020) — کلید آگهی‌های برنده */
  let ftsIds: string[] | null = null;
  if (q) {
    const { buildStrictMatchQuery, buildFuzzyMatchQuery } = await import("@shared/search-indexer");
    const match = buildStrictMatchQuery(q) ?? buildFuzzyMatchQuery(q);
    if (match) {
      const rows = (await db.$queryRawUnsafe<Array<{ postId: string }>>(
        `SELECT postId FROM customer_post_search WHERE customer_post_search MATCH ? ORDER BY bm25(customer_post_search) LIMIT 200`,
        match,
      )) ?? [];
      ftsIds = rows.map((row) => row.postId);
      if (ftsIds.length === 0) {
        return NextResponse.json({
          ok: true,
          posts: [] as CustomerPostCard[],
          total: 0,
          page,
          pageSize,
          hasMore: false,
        });
      }
    }
  }

  /* فیلتر تگ — کلیدهای تگ اسلاگ لاتین‌اند؛ LIKE امن است */
  const tagWhere = tagCode && tagCode !== "all" ? { tags: { contains: `"${tagCode}"` } } : {};

  const filteredWhere = { ...where, ...(ftsIds ? { id: { in: ftsIds } } : {}), ...tagWhere };

  const orderBy =
    sort === "budgetHigh"
      ? [{ budget: "desc" as const }, { createdAt: "desc" as const }]
      : sort === "budgetLow"
        ? [{ budget: "asc" as const }, { createdAt: "desc" as const }]
        : [{ createdAt: "desc" as const }];

  const total = await db.customerPost.count({ where: filteredWhere });

  const rows = await db.customerPost.findMany({
    where: filteredWhere,
    orderBy,
    skip: (page - 1) * pageSize,
    take: pageSize,
    include: {
      customer: {
        select: { displayName: true, customerProfile: { select: { photoUrl: true, city: true } } },
      },
    },
  });

  return NextResponse.json({
    ok: true,
    posts: rows.map(serializeCustomerPostCard),
    total,
    page,
    pageSize,
    hasMore: page * pageSize < total,
  });
}

export async function POST(request: Request) {
  await ensureSeed();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای ثبت آگهی باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer") {
    return NextResponse.json(
      { ok: false, error: "ثبت آگهی فقط برای حساب‌های مشتری است." },
      { status: 403 },
    );
  }

  const settings = await loadPlatformSettings();
  const limits = settings.customerPosts;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "بدنه درخواست نامعتبر است." }, { status: 400 });
  }

  const profile = await db.customerProfile.findUnique({ where: { userId: session.id } });
  /* شهر پیش‌فرض = شهر پروفایل مشتری؛ کاربر می‌تواند از شهرهای فعال تغییر دهد */
  const cityInput = typeof body.city === "string" && body.city.trim() ? body.city.trim() : (profile?.city ?? settings.cities[0] ?? "");

  const budgetValue =
    body.budget === null || body.budget === undefined || body.budget === "" ? null : Math.round(Number(body.budget));

  const validation = validateCustomerPostForm(
    {
      title: String(body.title ?? ""),
      description: String(body.description ?? ""),
      tags: body.tags,
      budget: budgetValue,
      city: cityInput,
      neighborhood: typeof body.neighborhood === "string" ? body.neighborhood : null,
      photos: body.photos,
    },
    {
      maxTags: 5,
      maxPhotos: limits.maxPhotosPerPost,
      requireBudget: limits.requireBudget,
      cities: settings.cities,
    },
  );

  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  }

  if (!settings.cities.includes(cityInput)) {
    return NextResponse.json({ ok: false, error: "شهر انتخابی در شهرهای فعال پلتفرم نیست." }, { status: 400 });
  }

  const activeCount = await countActivePostsForCustomer(session.id);
  if (activeCount >= limits.maxActivePerCustomer) {
    return NextResponse.json(
      {
        ok: false,
        error: `حداکثر ${limits.maxActivePerCustomer} آگهی فعال همزمان مجاز است. ابتدا یکی از آگهی‌های فعالتان را ببندید.`,
      },
      { status: 400 },
    );
  }

  const created = await db.customerPost.create({
    data: {
      customerId: session.id,
      title: validation.title,
      description: validation.description,
      tags: JSON.stringify(validation.tags),
      budget: budgetValue,
      photos: JSON.stringify(validation.photos),
      city: cityInput,
      neighborhood: typeof body.neighborhood === "string" && body.neighborhood.trim() ? body.neighborhood.trim() : null,
      status: "OPEN",
    },
  });

  /* همگام‌سازی ایندکس FTS5 — خطا هرگز جریان اصلی را نمی‌شکند */
  try {
    await refreshCustomerPostRowSafely(created.id);
  } catch (error) {
    console.error("[customer-posts] fts sync failed:", error);
  }

  /* اعلان NEW_CUSTOMER_POST به همه اعضای همان تگ — دستور مالک، بخش ۱۲ */
  try {
    await notifyPostTagsMatch(created.id, validation.tags, session.displayName);
  } catch (error) {
    console.error("[customer-posts] notification failed:", error);
  }

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "CUSTOMER_POST_CREATE",
    entityType: "CustomerPost",
    entityId: created.id,
    details: { title: validation.title, tags: validation.tags, city: cityInput },
  });

  const full = await db.customerPost.findUnique({
    where: { id: created.id },
    include: {
      customer: {
        select: { displayName: true, customerProfile: { select: { photoUrl: true, city: true } } },
      },
    },
  });

  return NextResponse.json({ ok: true, post: full ? serializeCustomerPostCard(full) : null });
}

/**
 * اعلان گروهی NEW_CUSTOMER_POST — نصاب‌های با شغل matching (اصلی یا فرعی)
 * و فروشگاه‌های با دسته matching — بدون پیامک؛ فقط Notification درون‌برنامه‌ای.
 */
async function notifyPostTagsMatch(
  postId: string,
  tags: { type: "trade" | "shopCategory"; code: string }[],
  customerName: string,
): Promise<void> {
  const tradeCodes = tags.filter((tag) => tag.type === "trade").map((tag) => tag.code);
  const shopCategoryCodes = tags.filter((tag) => tag.type === "shopCategory").map((tag) => tag.code);

  const title = "📢 آگهی جدید مرتبط با کار شما";
  const body = `${customerName} آگهی «نیاز به خدمت» جدیدی ثبت کرد که با تخصص/دسته شما مطابقت دارد. از بخش کشف و جستجو ببینید.`;

  if (tradeCodes.length > 0) {
    /* نصاب‌های فعال که یکی از شغل‌ها در mainTrade یا secondaryTrades است */
    const installerProfiles = await db.installerProfile.findMany({
      where: { status: "ACTIVE" },
      select: { userId: true, mainTrade: true, secondaryTrades: true },
    });
    const matches = installerProfiles.filter((profile) => {
      let secondary: string[] = [];
      try {
        const parsed = JSON.parse(profile.secondaryTrades ?? "[]") as unknown;
        if (Array.isArray(parsed)) secondary = parsed.map((item) => String(item));
      } catch {
        secondary = [];
      }
      return tradeCodes.includes(profile.mainTrade ?? "") || tradeCodes.some((code) => secondary.includes(code));
    });
    const uniqueUserIds = [...new Set(matches.map((profile) => profile.userId))];
    if (uniqueUserIds.length > 0) {
      await db.notification.createMany({
        data: uniqueUserIds.map((userId) => ({
          userId,
          role: "installer",
          type: "NEW_CUSTOMER_POST",
          title,
          body,
          relatedOrderId: postId,
        })),
      });
    }
  }

  if (shopCategoryCodes.length > 0) {
    const shopProfiles = await db.shopProfile.findMany({
      where: { status: "ACTIVE", categoryCode: { in: shopCategoryCodes } },
      select: { userId: true },
    });
    const uniqueUserIds = [...new Set(shopProfiles.map((profile) => profile.userId))];
    if (uniqueUserIds.length > 0) {
      await db.notification.createMany({
        data: uniqueUserIds.map((userId) => ({
          userId,
          role: "shop",
          type: "NEW_CUSTOMER_POST",
          title,
          body,
          relatedOrderId: postId,
        })),
      });
    }
  }
}
