import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { parseAudiencePayload } from "@/server/broadcasts";
import { summarizeAudience, BROADCAST_STATUS_FA, type BroadcastAudienceType, type BroadcastStatus } from "@shared/broadcast-core";

/**
 * GET /api/admin/broadcasts/export — گزارش CSV همه اعلان‌ها با آمار (بیلد 021 بخش ۹).
 */

function csvEscape(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("users.manage");
  if (!guard.ok) return guard.response;

  const broadcasts = await db.broadcastNotification.findMany({
    orderBy: { createdAt: "desc" },
    include: { creator: { select: { displayName: true } } },
  });

  const header = "شناسه,عنوان,مخاطب,وضعیت,زمان ارسال,تعداد مخاطب,نرخ باز شدن (٪),تعداد باز شدن,تعداد کلیک,سازنده";
  const lines = broadcasts.map((item) => {
    const openRate = item.recipientCount > 0 ? Math.round((item.openedCount / item.recipientCount) * 100) : 0;
    return [
      item.id,
      item.title,
      summarizeAudience(item.audienceType as BroadcastAudienceType, parseAudiencePayload(item.audiencePayload)),
      BROADCAST_STATUS_FA[item.status as BroadcastStatus] ?? item.status,
      item.sentAt?.toISOString() ?? "",
      item.recipientCount,
      openRate,
      item.openedCount,
      item.clickedCount,
      item.creator.displayName,
    ]
      .map(csvEscape)
      .join(",");
  });

  const csv = `\uFEFF${header}\n${lines.join("\n")}`;
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nirookar-broadcasts-${Date.now()}.csv"`,
    },
  });
}
