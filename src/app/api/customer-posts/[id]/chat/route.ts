import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureSeed } from "@/server/seed";
import { getSessionUser } from "@/server/session";
import { getOrCreateThread } from "@/server/chat";
import { writeAudit } from "@/server/audit";

/**
 * گفتگو از دل آگهی مشتری — بیلد 020 (دستور مالک، بخش ۲ و ۷.۲).
 *
 * POST /api/customer-posts/[id]/chat
 *   نصاب یا فروشگاه روی آگهی «💬 گفتگو با مشتری» می‌زند → ایجاد یا بازگشت
 *   گفتگوی یکتای چت امن بیلد ۰۱۸ بین صاحب آگهی (سمت مشتری) و کاربر جاری.
 *   مالک خود آگهی حق شروع چت ندارد (پیام توضیحی برمی‌گردد).
 *   «✋ اعلام آمادگی» هم از همین مسیر است + یک AuditLog «POST_READY_DECLARED» —
 *   بدون ساخت سفارش؛ فقط thread گفتگو و ثبت علاقه‌مندی.
 */

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  await ensureSeed();
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای گفتگو باید وارد شوید." }, { status: 401 });
  }
  if (session.role === "customer") {
    return NextResponse.json(
      { ok: false, error: "گفتگو از روی آگهی برای نصاب‌ها و فروشگاه‌ها است؛ مشتری گفتگوها را در تب «گفتگوهای من» می‌بیند." },
      { status: 403 },
    );
  }
  if (session.role !== "installer" && session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "این عملیات برای حساب‌های نصاب و فروشگاه است." }, { status: 403 });
  }

  const { id } = await params;
  const post = await db.customerPost.findUnique({
    where: { id },
    select: { id: true, customerId: true, title: true, status: true },
  });
  if (!post) {
    return NextResponse.json({ ok: false, error: "آگهی یافت نشد." }, { status: 404 });
  }
  if (post.customerId === session.id) {
    return NextResponse.json({ ok: false, error: "این آگهی خودتان است." }, { status: 400 });
  }
  if (post.status === "CLOSED") {
    return NextResponse.json({ ok: false, error: "این آگهی بسته شده است." }, { status: 400 });
  }

  const peerRole = session.role === "installer" ? "INSTALLER" as const : "SHOP" as const;

  /* گفتگوی یکتا با صاحب آگهی — همان موتور چت امن بیلد ۰۱۸ */
  const thread = await getOrCreateThread({
    customerId: post.customerId,
    peerRole,
    peerId: session.id,
    orderId: null,
  });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "POST_READY_DECLARED",
    entityType: "CustomerPost",
    entityId: post.id,
    details: { threadId: thread.id, created: thread.created },
  });

  return NextResponse.json({
    ok: true,
    threadId: thread.id,
    created: thread.created,
  });
}
