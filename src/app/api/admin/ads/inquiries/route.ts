/**
 * GET|POST /api/admin/ads/inquiries — صف استعلام‌ها — بیلد 028 (S4/S7).
 * تغییر وضعیت به CONTACTED/CONVERTED/REJECTED + AuditLog.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { requireAdmin } from "@/server/guards";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";

export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("orders.view");
  if (!guard.ok) return guard.response;

  const inquiries = await db.adInquiry.findMany({ orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 200 });
  return NextResponse.json({
    ok: true,
    inquiries: inquiries.map((inquiry) => ({
      id: inquiry.id,
      businessName: inquiry.businessName,
      contactName: inquiry.contactName,
      phone: inquiry.phone,
      email: inquiry.email,
      placement: inquiry.placement,
      daysIntended: inquiry.daysIntended,
      budget: inquiry.budget,
      message: inquiry.message,
      status: inquiry.status,
      createdAt: inquiry.createdAt.toISOString(),
    })),
  });
}

interface HandleBody {
  inquiryId?: string;
  status?: "CONTACTED" | "CONVERTED" | "REJECTED";
}

export async function POST(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("orders.manage");
  if (!guard.ok) return guard.response;

  const body = (await request.json().catch(() => null)) as HandleBody | null;
  if (!body?.inquiryId || !body.status) {
    return NextResponse.json({ ok: false, error: "شناسه و وضعیت الزامی است." }, { status: 400 });
  }
  const inquiry = await db.adInquiry.findUnique({ where: { id: body.inquiryId } });
  if (!inquiry) return NextResponse.json({ ok: false, error: "استعلام یافت نشد." }, { status: 404 });

  await db.adInquiry.update({
    where: { id: body.inquiryId },
    data: { status: body.status, handledByAdminId: guard.user.id },
  });
  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: "admin",
    action: "AD_INQUIRY_HANDLED",
    entityType: "AdInquiry",
    entityId: body.inquiryId,
    details: { from: inquiry.status, to: body.status },
  });
  return NextResponse.json({ ok: true });
}
