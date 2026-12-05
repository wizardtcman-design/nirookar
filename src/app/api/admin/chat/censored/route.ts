import { NextResponse } from "next/server";
import { CENSOR_STATUS_FA, isCensoredStatus, type CensorStatus } from "@shared/censor";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";

/**
 * GET /api/admin/chat/censored — «پیام‌های سانسور شده» پنل ادمین (بیلد ۰۱۸، بخش ۱.۴).
 * لیست پیام‌های censorStatus != CLEAN با پیش‌نمایش متن اصلی (فقط ادمین) و کاربر،
 * برای پایش تخلف. هیچ مسیر ویرایش/حذف ندارد (Append-Only چت).
 */

export async function GET(request: Request) {
  const guard = await requireAdmin("audit.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const limit = Math.min(100, Math.max(10, Number(url.searchParams.get("limit") ?? 50)));

  const messages = await db.chatMessage.findMany({
    where: { censorStatus: { not: "CLEAN" } },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  /* کاربران — برای نمایش نام فرستنده */
  const senderIds = [...new Set(messages.map((message) => message.senderId))];
  const senders = await db.user.findMany({
    where: { id: { in: senderIds } },
    select: { id: true, displayName: true, phone: true, role: true },
  });
  const senderById = new Map(senders.map((sender) => [sender.id, sender] as const));

  /* نام گفتگو — طرف مقابل برای context */
  const threadIds = [...new Set(messages.map((message) => message.threadId))];
  const threads = await db.chatThread.findMany({ where: { id: { in: threadIds } } });
  const threadById = new Map(threads.map((thread) => [thread.id, thread] as const));

  const { getPeerDisplayName } = await import("@/server/chat");
  const peerNames = new Map<string, string>();
  for (const thread of threads) {
    peerNames.set(thread.id, await getPeerDisplayName(thread.peerRole, thread.peerId));
  }

  const items = messages.map((message) => {
    const sender = senderById.get(message.senderId);
    const thread = threadById.get(message.threadId);
    let meta: { originalPreview?: string; matchedPatterns?: string[] } = {};
    try {
      meta = message.censorMetaJson ? (JSON.parse(message.censorMetaJson) as typeof meta) : {};
    } catch {
      meta = {};
    }
    return {
      id: message.id,
      threadId: message.threadId,
      senderId: message.senderId,
      senderName: sender?.displayName ?? "ناشناس",
      senderPhone: sender?.phone ?? null,
      senderRole: sender?.role ?? null,
      peerName: thread ? (peerNames.get(thread.id) ?? "—") : "—",
      orderId: thread?.orderId ?? null,
      /** متن پس از سانسور — چیزی که طرف مقابل می‌بیند */
      censoredBody: message.body,
      /** پیش‌نمایش متن اصلی — فقط ادمین و فقط برای پایش تخلف */
      originalPreview: meta.originalPreview ?? "",
      matchedPatterns: meta.matchedPatterns ?? [],
      status: message.censorStatus,
      statusLabel: CENSOR_STATUS_FA[message.censorStatus as CensorStatus] ?? message.censorStatus,
      createdAt: message.createdAt.toISOString(),
    };
  });

  const totalCensored = await db.chatMessage.count({ where: { censorStatus: { not: "CLEAN" } } });

  return NextResponse.json({
    ok: true,
    items,
    totalCensored,
    hint: isCensoredStatus("CENSORED_NUMBER") ? "پیش‌نمایش متن اصلی فقط برای پایش تخلف ادمین است." : "",
  });
}
