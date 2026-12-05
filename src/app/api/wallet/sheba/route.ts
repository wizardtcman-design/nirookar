import { NextResponse } from "next/server";
import { validateSheba } from "@shared/validation";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { writeAudit } from "@/server/audit";
import { sessionRoleToWalletRole } from "@shared/wallet-core";
import { getOrCreateWallet } from "@/server/wallet";
import { consumeRateLimit } from "@/server/rate-limit";

/**
 * PATCH /api/wallet/sheba — ثبت/تغییر شماره شبا (بیلد 023 — بخش ۲.۲).
 *
 * اعتبارسنجی Mod-97 از هسته مشترک. هر تغییر شبا shebaVerified=false می‌شود —
 * فقط ادمین از «مالی → تأیید شباها» verify می‌کند (خودکار نیست).
 * Rate limit: حداکثر ۵ تغییر در روز. ثبت در Audit.
 */
export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  const walletRole = sessionRoleToWalletRole(session.role);
  if (walletRole !== "INSTALLER" && walletRole !== "SHOP") {
    return NextResponse.json(
      { ok: false, error: "ثبت شبا فقط برای حساب نصاب یا فروشگاه فعال است." },
      { status: 403 },
    );
  }

  /* Rate limit — ۵ تغییر در روز */
  if (!consumeRateLimit(`sheba:${session.id}`, 5, 86_400_000)) {
    return NextResponse.json(
      { ok: false, error: "سقف تغییر شبا امروز پر شده است — حداکثر ۵ تغییر در روز." },
      { status: 429 },
    );
  }

  let body: { shebaNumber?: string; holderName?: string };
  try {
    body = (await request.json()) as { shebaNumber?: string; holderName?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const shebaRaw = String(body.shebaNumber ?? "").trim();
  const holderName = String(body.holderName ?? "").trim();

  /* اعتبارسنجی شبا Mod-97 */
  const shebaCheck = validateSheba(shebaRaw);
  if (!shebaCheck.ok) {
    return NextResponse.json({ ok: false, error: shebaCheck.message }, { status: 422 });
  }
  if (!holderName || holderName.length < 3) {
    return NextResponse.json({ ok: false, error: "نام صاحب شبا الزامی است." }, { status: 422 });
  }

  /* نرمال‌سازی: IR + ۲۴ رقم بدون فاصله */
  const normalized = shebaRaw.replace(/\s/g, "").toUpperCase();

  const wallet = await getOrCreateWallet(session.id, walletRole);
  const changed = wallet.shebaNumber !== normalized || wallet.shebaHolderName !== holderName;

  await db.wallet.update({
    where: { id: wallet.id },
    data: {
      shebaNumber: normalized,
      shebaHolderName: holderName,
      shebaVerified: false,
      shebaVerifiedAt: null,
    },
  });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: changed ? "SHEBA_UPDATED" : "SHEBA_SAVED_UNCHANGED",
    entityType: "Wallet",
    entityId: wallet.id,
    details: {
      role: walletRole,
      shebaMasked: `IR••${normalized.slice(-6)}`,
      holderName,
      previousVerified: wallet.shebaVerified,
    },
  });

  return NextResponse.json({
    ok: true,
    notice: "شماره شبا ذخیره شد و پس از تأیید ادمین قابل استفاده خواهد بود.",
    sheba: {
      configured: true,
      shebaNumber: normalized,
      holderName,
      verified: false,
    },
  });
}
