import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { getChatSettings, isCensorActiveForThread, runCensor } from "@/server/chat";

/**
 * چت امن — بیلد ۰۱۸ (دستور مالک، بخش ۱.۳).
 * POST /api/chat/threads/[id]/attachments — آپلود عکس پیوست چت با فشرده‌ساز
 * ۲۰۰KB مشترک (packages/shared/image-compressor.ts). عکس فشرده‌شده (dataURL)
 * + متن اختیاری می‌آید؛ سقف پویا از settings.chat.maxAttachmentKb.
 */

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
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

  let body: { attachmentUrl?: string; body?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const settings = await getChatSettings();
  const attachmentUrl = typeof body.attachmentUrl === "string" ? body.attachmentUrl : "";
  if (!attachmentUrl.startsWith("data:image/")) {
    return NextResponse.json({ ok: false, error: "پیوست فقط عکس است." }, { status: 422 });
  }

  /* محاسبه حجم از طول dataURL — base64 ≈ ۰٫۷۵ حجم باینری */
  const sizeKb = Math.round((attachmentUrl.length * 0.75) / 1024);
  if (sizeKb > settings.maxAttachmentKb) {
    return NextResponse.json(
      { ok: false, error: `حجم عکس (${sizeKb}KB) باید زیر ${settings.maxAttachmentKb} کیلوبایت باشد.` },
      { status: 422 },
    );
  }

  /* متن اختیاری همراه عکس هم از سانسور می‌گذرد */
  const censorActive = await isCensorActiveForThread(thread);
  const censorResult = await runCensor(typeof body.body === "string" ? body.body.trim() : "", censorActive);

  const senderRole = isCustomer ? "CUSTOMER" : session.role === "installer" ? "INSTALLER" : "SHOP";
  const peerUserId = isCustomer ? thread.peerId : thread.customerId;

  const message = await db.chatMessage.create({
    data: {
      threadId: thread.id,
      senderId: session.id,
      senderRole,
      body: censorResult.body.length > 0 ? censorResult.body : null,
      attachmentUrl,
      attachmentSizeKb: sizeKb,
      censorStatus: censorResult.status,
      censorMetaJson: censorResult.status !== "CLEAN" ? JSON.stringify(censorResult.meta) : null,
    },
  });

  await db.chatThread.update({
    where: { id: thread.id },
    data: {
      lastMessageAt: new Date(),
      ...(isCustomer ? { peerUnreadCount: { increment: 1 } } : { customerUnreadCount: { increment: 1 } }),
    },
  });

  const { notifyChatMessage, getPeerDisplayName } = await import("@/server/chat");
  const senderName = isCustomer
    ? session.displayName
    : await getPeerDisplayName(senderRole === "INSTALLER" ? "INSTALLER" : "SHOP", session.id);
  await notifyChatMessage({
    threadId: thread.id,
    orderId: thread.orderId,
    recipientId: peerUserId,
    recipientRole: isCustomer ? thread.peerRole.toLowerCase() : "customer",
    senderName,
    preview: "📷 عکس",
  });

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
    sizeKb,
    censor: { status: censorResult.status, wasCensored: censorResult.status !== "CLEAN" },
  });
}
