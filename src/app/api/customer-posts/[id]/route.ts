import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { writeAudit } from "@/server/audit";
import { refreshCustomerPostRowSafely } from "@/server/search-indexer";
import { serializeCustomerPostCard } from "@/server/customer-posts";
import { parseCustomerPostPhotos, parseCustomerPostTags, validateCustomerPostForm } from "@shared/customer-posts";

/**
 * آگهی مشتری — جزئیات و مدیریت مالک — بیلد 020 (دستور مالک، بخش ۲).
 *
 * GET    /api/customer-posts/[id] — هر کاربر لاگین؛ خروجی کامل بدون داده تماسی
 * PATCH  /api/customer-posts/[id] — فقط مالک؛ ویرایش فیلدها یا تغییر status
 *        (بستن: CLOSED، انجام‌شده: FULFILLED)؛ هر تغییر در Audit Log.
 * DELETE /api/customer-posts/[id] — فقط مالک؛ حذف قطعی + پاک‌کردن ردیف FTS5.
 */

const POST_INCLUDE = {
  customer: {
    select: { displayName: true, customerProfile: { select: { photoUrl: true, city: true } } },
  },
} as const;

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای دیدن آگهی باید وارد شوید." }, { status: 401 });
  }
  const { id } = await params;
  const post = await db.customerPost.findUnique({ where: { id }, include: POST_INCLUDE });
  if (!post) {
    return NextResponse.json({ ok: false, error: "آگهی یافت نشد." }, { status: 404 });
  }
  return NextResponse.json({
    ok: true,
    post: serializeCustomerPostCard(post),
    /* جزئیات کامل — توضیحات و عکس‌ها فقط در همین endpoint */
    description: post.description,
    photos: parseCustomerPostPhotos(post.photos),
    isOwner: post.customerId === session.id,
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای ویرایش آگهی باید وارد شوید." }, { status: 401 });
  }
  const { id } = await params;
  const post = await db.customerPost.findUnique({ where: { id } });
  if (!post) {
    return NextResponse.json({ ok: false, error: "آگهی یافت نشد." }, { status: 404 });
  }
  if (post.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "فقط مالک آگهی می‌تواند آن را ویرایش کند." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "بدنه درخواست نامعتبر است." }, { status: 400 });
  }

  /* تغییر وضعیت سریع — بستن/انجام‌شده/بازکردن دوباره */
  if (typeof body.status === "string") {
    const nextStatus = body.status;
    if (!["OPEN", "CLOSED", "FULFILLED"].includes(nextStatus)) {
      return NextResponse.json({ ok: false, error: "وضعیت نامعتبر است." }, { status: 400 });
    }
    const updated = await db.customerPost.update({
      where: { id },
      data: {
        status: nextStatus,
        closedAt: nextStatus === "OPEN" ? null : (post.closedAt ?? new Date()),
      },
    });
    try {
      await refreshCustomerPostRowSafely(id);
    } catch (error) {
      console.error("[customer-posts] fts sync failed:", error);
    }
    await writeAudit({
      actorId: session.id,
      actorName: session.displayName,
      actorRole: session.role,
      action: "CUSTOMER_POST_STATUS_CHANGE",
      entityType: "CustomerPost",
      entityId: id,
      details: { from: post.status, to: nextStatus },
    });
    return NextResponse.json({ ok: true, status: updated.status });
  }

  /* ویرایش کامل فیلدها — همان اعتبارسنجی ثبت */
  const settings = await loadPlatformSettings();
  const currentTags = parseCustomerPostTags(post.tags);
  const currentPhotos = parseCustomerPostPhotos(post.photos);

  const budgetValue =
    body.budget === undefined
      ? post.budget
      : body.budget === null || body.budget === ""
        ? null
        : Math.round(Number(body.budget));

  const validation = validateCustomerPostForm(
    {
      title: String(body.title ?? post.title),
      description: String(body.description ?? post.description),
      tags: body.tags ?? currentTags,
      budget: budgetValue,
      city: typeof body.city === "string" && body.city.trim() ? body.city.trim() : post.city,
      neighborhood: typeof body.neighborhood === "string" ? body.neighborhood : post.neighborhood,
      photos: body.photos ?? currentPhotos,
    },
    {
      maxTags: 5,
      maxPhotos: settings.customerPosts.maxPhotosPerPost,
      requireBudget: settings.customerPosts.requireBudget,
      cities: settings.cities,
    },
  );
  if (!validation.ok) {
    return NextResponse.json({ ok: false, error: validation.error }, { status: 400 });
  }

  await db.customerPost.update({
    where: { id },
    data: {
      title: validation.title,
      description: validation.description,
      tags: JSON.stringify(validation.tags),
      budget: budgetValue,
      photos: JSON.stringify(validation.photos),
      city: typeof body.city === "string" && body.city.trim() ? body.city.trim() : post.city,
      neighborhood:
        typeof body.neighborhood === "string" && body.neighborhood.trim() ? body.neighborhood.trim() : post.neighborhood,
    },
  });

  try {
    await refreshCustomerPostRowSafely(id);
  } catch (error) {
    console.error("[customer-posts] fts sync failed:", error);
  }

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "CUSTOMER_POST_UPDATE",
    entityType: "CustomerPost",
    entityId: id,
    details: { title: validation.title },
  });

  const full = await db.customerPost.findUnique({ where: { id }, include: POST_INCLUDE });
  return NextResponse.json({ ok: true, post: full ? serializeCustomerPostCard(full) : null });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای حذف آگهی باید وارد شوید." }, { status: 401 });
  }
  const { id } = await params;
  const post = await db.customerPost.findUnique({ where: { id } });
  if (!post) {
    return NextResponse.json({ ok: false, error: "آگهی یافت نشد." }, { status: 404 });
  }
  if (post.customerId !== session.id) {
    return NextResponse.json({ ok: false, error: "فقط مالک آگهی می‌تواند آن را حذف کند." }, { status: 403 });
  }

  await db.customerPost.delete({ where: { id } });

  /* ردیف FTS هم باید پاک شود (DELETE از جدول مجازی) */
  try {
    await db.$executeRawUnsafe(`DELETE FROM customer_post_search WHERE postId = ?`, id);
  } catch (error) {
    console.error("[customer-posts] fts delete failed:", error);
  }

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "CUSTOMER_POST_DELETE",
    entityType: "CustomerPost",
    entityId: id,
    details: { title: post.title },
  });

  return NextResponse.json({ ok: true });
}
