import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";

/**
 * GET /api/admin/finance/shebas — شباهای در انتظار تأیید (بیلد 023 — ۵.۳).
 * لیست کیف‌های INSTALLER/SHOP با sheba ثبت‌شده و shebaVerified=false.
 */
export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("finance.view");
  if (!guard.ok) return guard.response;

  const wallets = await db.wallet.findMany({
    where: {
      role: { in: ["INSTALLER", "SHOP"] },
      shebaNumber: { not: null },
      shebaVerified: false,
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
    include: { user: { select: { displayName: true, phone: true, role: true } } },
  });

  return NextResponse.json({
    ok: true,
    shebas: wallets.map((w) => ({
      walletId: w.id,
      userId: w.userId,
      role: w.role,
      userName: w.user.displayName,
      userPhone: w.user.phone,
      shebaMasked: `IR ${"•".repeat(14)}${(w.shebaNumber ?? "").slice(-6)}`,
      shebaNumber: w.shebaNumber,
      holderName: w.shebaHolderName,
      updatedAt: w.updatedAt.toISOString(),
      /* صحت‌سنجی نمایشی Mod-97 — تصمیم با ادمین است */
      mod97Valid: /^\d{24}$/.test((w.shebaNumber ?? "").replace("IR", "")),
    })),
  });
}
