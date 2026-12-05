import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import {
  appendSystemMessage,
  countSenderCensoredInThread,
  getChatSettings,
  getPeerDisplayName,
  isCensorActiveForThread,
  notifyChatMessage,
  runCensor,
  syncThreadUnlock,
} from "@/server/chat";

/**
 * چت امن — بیلد ۰۱۸ (دستور مالک، بخش ۱.۳).
 * POST /api/chat/threads/[id]/messages — ارسال پیام:
 *   پیام خام → موتور سانسور (packages/shared/censor.ts) → ذخیره متن پس از
 *   سانسور → اعلان CHAT_MESSAGE برای طرف مقابل. قانون سخت: متن اصلی هرگز
 *   قابل‌خواندن برای طرف مقابل ذخیره نمی‌شود.
 */

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "customer" && session.role !== "installer" && session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "ارسال پیام فقط با حساب‌های مشتری/نصاب/فروشگاه فعال است." }, { status: 403 });
  }

  const { id } = await context.params;
  const thread = await db.chatThread.findUnique({ where: { id } });
  if (!thread) {
    return NextResponse.json({ ok: false, error: "گفتگو یافت نشد." }, { status: 404 });
  }

  const isCustomer = thread.customerId === session.id;
  const isPeer = thread.peerId === session.id;
  if (!isCustomer && !isPeer) {
    return NextResponse.json({ ok: false, error: "دسترسی به این گفتگو ندارید." }, { status: 403 });
  }
  if (thread.status !== "OPEN") {
    return NextResponse.json({ ok: false, error: "این گفتگو بسته شده است." }, { status: 409 });
  }

  const settings = await getChatSettings();
  if (!settings.chatEnabled) {
    return NextResponse.json({ ok: false, error: "چت پلتفرم در حال حاضر توسط مدیریت خاموش است." }, { status: 409 });
  }

  let body: { body?: string; attachmentUrl?: string; attachmentSizeKb?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const rawBody = typeof body.body === "string" ? body.body.trim() : "";
  const attachmentUrl = typeof body.attachmentUrl === "string" ? body.attachmentUrl : null;
  const attachmentSizeKb = Number(body.attachmentSizeKb ?? 0);
  if (!rawBody && !attachmentUrl) {
    return NextResponse.json({ ok: false, error: "پیام خالی است — متن یا عکس لازم است." }, { status: 400 });
  }

  /* سقف پیوست — فشرده‌ساز ۲۰۰KB مشترک؛ سقف پویا از تنظیمات */
  if (attachmentUrl) {
    if (!attachmentUrl.startsWith("data:image/")) {
      return NextResponse.json({ ok: false, error: "پیوست فقط عکس است." }, { status: 422 });
    }
    if (attachmentSizeKb > settings.maxAttachmentKb) {
      return NextResponse.json(
        { ok: false, error: `حجم عکس باید زیر ${settings.maxAttachmentKb} کیلوبایت باشد — فشرده‌ساز خودکار را استفاده کنید.` },
        { status: 422 },
      );
    }
  }

  /* سانسور پیش از ذخیره — حالت آزاد امانی (unlockedAt) داخل همین helper چک می‌شود */
  const censorActive = await isCensorActiveForThread(thread);
  const censorResult = await runCensor(rawBody, censorActive);

  const senderRole = isCustomer ? "CUSTOMER" : session.role === "installer" ? "INSTALLER" : "SHOP";
  const peerUserId = isCustomer ? thread.peerId : thread.customerId;
  const peerRoleForNotification = isCustomer ? thread.peerRole.toLowerCase() : "customer";

  const message = await db.chatMessage.create({
    data: {
      threadId: thread.id,
      senderId: session.id,
      senderRole,
      body: censorResult.body.length > 0 ? censorResult.body : null,
      attachmentUrl,
      attachmentSizeKb: attachmentUrl ? Math.max(1, Math.round(attachmentSizeKb)) : null,
      censorStatus: censorResult.status,
      censorMetaJson: censorResult.status !== "CLEAN" ? JSON.stringify(censorResult.meta) : null,
    },
  });

  /* شمارنده‌ها — خوانده‌نشده طرف مقابل + lastMessageAt */
  await db.chatThread.update({
    where: { id: thread.id },
    data: {
      lastMessageAt: new Date(),
      ...(isCustomer ? { peerUnreadCount: { increment: 1 } } : { customerUnreadCount: { increment: 1 } }),
    },
  });

  /* اعلان CHAT_MESSAGE برای طرف مقابل (بخش ۱.۶ دستور مالک) */
  const senderName = isCustomer
    ? session.displayName
    : await getPeerDisplayName(senderRole === "INSTALLER" ? "INSTALLER" : "SHOP", session.id);
  const preview = censorResult.body.slice(0, 60) || (attachmentUrl ? "📷 عکس" : "");
  await notifyChatMessage({
    threadId: thread.id,
    orderId: thread.orderId,
    recipientId: peerUserId,
    recipientRole: peerRoleForNotification,
    senderName,
    preview,
  });

  /* آستانه هشدار — settings.chat.censorWarningThreshold (پیش‌فرض ۳) */
  const censoredCount = censorResult.status !== "CLEAN" ? await countSenderCensoredInThread(thread.id, session.id) : 0;
  const warning =
    censorResult.status !== "CLEAN" && censoredCount >= settings.censorWarningThreshold
      ? `⚠️ شما ${censoredCount} بار تلاش به ارسال شماره یا آیدی کرده‌اید. برای حفظ گارانتی نیروکار، تماس و معامله فقط داخل اپ امن است.`
      : null;
  if (warning) {
    await appendSystemMessage(thread.id, warning);
  }

  /* پیام سیستمی یک‌بار در لحظه آزادسازی — اگر این اولین پیام پس از unlock است */
  const unlockedNow = await syncThreadUnlock(thread);

  return NextResponse.json({
    ok: true,
    message: {
      id: message.id,
      senderId: message.senderId,
      senderRole: message.senderRole,
      body: message.body,
      attachmentUrl: message.attachmentUrl,
      attachmentSizeKb: message.attachmentSizeKb,
      censorStatus: message.censorStatus,
      readAt: null,
      createdAt: message.createdAt.toISOString(),
      mine: true,
    },
    censor: {
      status: censorResult.status,
      wasCensored: censorResult.status !== "CLEAN",
      censoredCount,
      warning,
    },
    unlocked: unlockedNow,
  });
}
