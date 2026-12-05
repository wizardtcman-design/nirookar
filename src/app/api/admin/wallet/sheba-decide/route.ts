import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { writeAudit } from "@/server/audit";
import { maskShebaFA } from "@shared/wallet-core";
import { isValidIranianSheba } from "@shared/validation";

/**
 * POST /api/admin/wallet/sheba-decide — تأیید/رد شبای کاربر (بیلد 023 — ۲.۲).
 * تأیید: shebaVerified=true + shebaVerifiedAt + اعلان SHEBA_VERIFIED.
 * رد: پاک کردن شبا + اعلان با دلیل — کاربر باید دوباره ثبت کند.
 * صحت Mod-97 پیش از تأیید دوباره چک می‌شود (قانون سخت امنیتی).
 */
export async function POST(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("finance.manage");
  if (!guard.ok) return guard.response;

  let body: { walletId?: string; action?: string; reason?: string };
  try {
    body = (await request.json()) as { walletId?: string; action?: string; reason?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const walletId = String(body.walletId ?? "").trim();
  const action = String(body.action ?? "").toUpperCase();
  const wallet = await db.wallet.findUnique({ where: { id: walletId }, include: { user: { select: { displayName: true } } } });
  if (!wallet || !wallet.shebaNumber) {
    return NextResponse.json({ ok: false, error: "کیف پول یا شبا یافت نشد." }, { status: 404 });
  }

  const { notify } = await import("@/server/escrow");
  const notifyRole = wallet.role.toLowerCase();

  if (action === "VERIFY") {
    /* صحت‌سنجی نهایی Mod-97 از هسته مشترک — شبا ذخیره‌شده IR+۲۴ رقم است */
    const mod97Valid = isValidIranianSheba(wallet.shebaNumber);
    if (!mod97Valid) {
      return NextResponse.json({ ok: false, error: "شماره شبا الگوریتم Mod-97 را رد می‌کند — قابل تأیید نیست." }, { status: 422 });
    }
    await db.wallet.update({
      where: { id: wallet.id },
      data: { shebaVerified: true, shebaVerifiedAt: new Date() },
    });
    await notify({
      userId: wallet.userId,
      role: notifyRole,
      type: "SHEBA_VERIFIED",
      title: "شماره شبا تأیید شد",
      body: "شماره شبا شما توسط ادمین تأیید شد — از این پس می‌توانید درخواست تسویه ثبت کنید.",
    });
    await writeAudit({
      actorId: guard.user.id,
      actorName: guard.user.displayName,
      actorRole: guard.user.role,
      action: "SHEBA_VERIFIED",
      entityType: "Wallet",
      entityId: wallet.id,
      details: { role: wallet.role, shebaMasked: maskShebaFA(wallet.shebaNumber) },
    });
    return NextResponse.json({ ok: true, status: "VERIFIED" });
  }

  if (action === "REJECT") {
    const reason = String(body.reason ?? "").trim();
    if (!reason || reason.length < 5) {
      return NextResponse.json({ ok: false, error: "دلیل رد الزامی است (حداقل ۵ کاراکتر)." }, { status: 422 });
    }
    await db.wallet.update({
      where: { id: wallet.id },
      data: { shebaNumber: null, shebaHolderName: null, shebaVerified: false, shebaVerifiedAt: null },
    });
    await notify({
      userId: wallet.userId,
      role: notifyRole,
      type: "SHEBA_REJECTED",
      title: "شماره شبا تأیید نشد",
      body: `شماره شبا شما تأیید نشد. دلیل: ${reason} — لطفاً شبا را با اصلاح، دوباره ثبت کنید.`,
    });
    await writeAudit({
      actorId: guard.user.id,
      actorName: guard.user.displayName,
      actorRole: guard.user.role,
      action: "SHEBA_REJECTED",
      entityType: "Wallet",
      entityId: wallet.id,
      details: { role: wallet.role, reason },
    });
    return NextResponse.json({ ok: true, status: "REJECTED", notice: "شبا پاک شد؛ کاربر باید دوباره ثبت کند." });
  }

  return NextResponse.json({ ok: false, error: "عملیات نامعتبر است — action باید VERIFY یا REJECT باشد." }, { status: 400 });
}
