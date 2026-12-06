import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { runRentSweep } from "@/server/rent";
import { computeInvoiceStatus, RENT_INVOICE_STATUS_FA, type RentInvoiceStatus } from "@shared/rent-core";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * GET /api/admin/rent/invoices — فهرست فاکتورهای اجارهٔ غرفه (S9).
 * وضعیت lazy: OVERDUE بر اساس سررسید محاسبه می‌شود (computed on read).
 */
export async function GET(request: Request) {
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  await runRentSweep();

  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status") ?? "all";

  const invoices = await db.rentInvoice.findMany({
    where: statusFilter === "all" ? {} : { status: statusFilter },
    include: { shop: { select: { shopProfile: { select: { shopName: true } } } } },
    orderBy: { createdAt: "desc" },
    take: 200,
  });

  return NextResponse.json({
    ok: true,
    invoices: invoices.map((invoice) => {
      const status = computeInvoiceStatus(invoice.status as RentInvoiceStatus, invoice.dueAt);
      return {
        id: invoice.id,
        shopId: invoice.shopId,
        shopName: invoice.shop.shopProfile?.shopName ?? "—",
        periodStart: invoice.periodStart.toISOString(),
        periodEnd: invoice.periodEnd.toISOString(),
        amount: invoice.amount,
        discount: invoice.discount,
        total: invoice.total,
        status,
        statusLabel: RENT_INVOICE_STATUS_FA[status],
        dueAt: invoice.dueAt?.toISOString() ?? null,
        paidAt: invoice.paidAt?.toISOString() ?? null,
        waiverReason: invoice.waiverReason,
      };
    }),
    display: { countFa: toPersianDigits(invoices.length) },
  });
}
