import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import { getSessionUser } from "@/server/session";
import { writeAudit } from "@/server/audit";
import { sessionRoleToWalletRole } from "@shared/wallet-core";
import { validateWithdrawalRequest } from "@shared/wallet-core";
import { getOrCreateWallet } from "@/server/wallet";
import { consumeRateLimit, consumeIdempotency, rememberIdempotency } from "@/server/rate-limit";

/**
 * POST /api/wallet/withdrawals — ثبت درخواست تسویه شبا (بیلد 023 — بخش ۲.۲).
 *
 * فقط INSTALLER و SHOP (مشتری نمی‌تواند برداشت کند — فقط BNPL).
 * قانون صریح سند مادر: ثبت درخواست = قفل مبلغ در availableBalance تا
 * کاربر نتواند دو بار درخواست دهد؛ برگشت فقط با رد ادمین.
 * امنیت: rate limit ۳ در روز + X-Idempotency-Key (نگه‌داری ۵ دقیقه) + Audit.
 */
export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  const walletRole = sessionRoleToWalletRole(session.role);
  if (walletRole !== "INSTALLER" && walletRole !== "SHOP") {
    return NextResponse.json(
      { ok: false, error: "درخواست تسویه فقط برای حساب نصاب یا فروشگاه فعال است." },
      { status: 403 },
    );
  }

  /* Idempotency — double submit با همان کلید پاسخ همان می‌گیرد */
  const idempotencyKey = request.headers.get("x-idempotency-key") ?? "";
  if (idempotencyKey) {
    const prior = consumeIdempotency(`${session.id}:${idempotencyKey}`);
    if (prior) {
      return NextResponse.json(prior.body, { status: prior.status });
    }
  }

  /* Rate limit — ۳ درخواست موفق در روز (قبل از مصرف، اعتبارسنجی انجام می‌شود) */
  if (!consumeRateLimit(`withdrawal-check:${session.id}`, 12, 86_400_000)) {
    return NextResponse.json(
      { ok: false, error: "تعداد تلاش‌های امروز شما زیاد است — بعداً دوباره تلاش کنید." },
      { status: 429 },
    );
  }

  let body: { amount?: number };
  try {
    body = (await request.json()) as { amount?: number };
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const amount = Math.round(Number(body.amount ?? 0));
  const settings = await loadPlatformSettings();

  const wallet = await getOrCreateWallet(session.id, walletRole);
  const pendingCount = await db.withdrawalRequest.count({
    where: { userId: session.id, status: { in: ["PENDING", "APPROVED"] } },
  });

  /* اعتبارسنجی کامل با پیام دقیق فارسی — از هسته مشترک */
  const validation = validateWithdrawalRequest(
    {
      amount,
      availableBalance: wallet.availableBalance,
      shebaVerified: wallet.shebaVerified,
      pendingRequestsCount: pendingCount,
    },
    {
      enabled: settings.withdrawal.enabled,
      minAmount: settings.withdrawal.minAmount,
      roundToToman: settings.withdrawal.roundToToman,
      maxPerRequest: settings.withdrawal.maxPerRequest,
      maxPendingPerUser: settings.withdrawal.maxPendingPerUser,
    },
  );
  if (!validation.ok) {
    const failBody = { ok: false, error: validation.error };
    if (idempotencyKey) rememberIdempotency(`${session.id}:${idempotencyKey}`, 422, failBody);
    return NextResponse.json(failBody, { status: 422 });
  }
  if (!wallet.shebaNumber || !wallet.shebaHolderName) {
    return NextResponse.json({ ok: false, error: "شماره شبا ثبت نشده است — ابتدا از تب کیف پول شبا را وارد کنید." }, { status: 422 });
  }

  /* Rate limit واقعی ثبت — فقط درخواست‌های معتبر ۳ در روز می‌شمارند */
  if (!consumeRateLimit(`withdrawal:${session.id}`, 3, 86_400_000)) {
    return NextResponse.json(
      { ok: false, error: "سهمیه درخواست تسویه امروز شما پر شده است — حداکثر ۳ درخواست در روز." },
      { status: 429 },
    );
  }

  const previousAvailable = wallet.availableBalance;

  const created = await db.$transaction(async (tx) => {
    const updated = await tx.wallet.update({
      where: { id: wallet.id },
      data: {
        availableBalance: { decrement: amount },
        pendingBalance: { increment: amount },
      },
    });
    const wr = await tx.withdrawalRequest.create({
      data: {
        walletId: wallet.id,
        userId: session.id,
        role: walletRole,
        amount,
        shebaSnapshot: wallet.shebaNumber ?? "",
        shebaHolderSnapshot: wallet.shebaHolderName ?? "",
        status: "PENDING",
      },
    });
    await tx.walletLedger.create({
      data: {
        walletId: wallet.id,
        userId: session.id,
        role: walletRole,
        kind: "WITHDRAWAL_REQUEST",
        direction: "DEBIT",
        amount,
        description: `درخواست تسویه شبا — قفل مبلغ تا تصمیم ادمین (شبا: ${wallet.shebaNumber})`,
        balanceAfter: updated.availableBalance,
      },
    });
    return { withdrawal: wr, availableAfter: updated.availableBalance };
  });

  await writeAudit({
    actorId: session.id,
    actorName: session.displayName,
    actorRole: session.role,
    action: "WITHDRAWAL_REQUESTED",
    entityType: "WithdrawalRequest",
    entityId: created.withdrawal.id,
    details: { amount, role: walletRole, shebaMasked: `IR••${(wallet.shebaNumber ?? "").slice(-6)}` },
  });

  /* اعلان ادمین‌ها — با نقش‌های مدیریتی */
  const adminUsers = await db.user.findMany({ where: { role: { in: ["super_admin", "finance_manager"] } }, select: { id: true, role: true } });
  const { notify } = await import("@/server/escrow");
  for (const admin of adminUsers) {
    await notify({
      userId: admin.id,
      role: admin.role,
      type: "WITHDRAWAL_REQUEST_SUBMITTED",
      title: "درخواست تسویه جدید ثبت شد",
      body: `${session.displayName} (${walletRole === "INSTALLER" ? "نصاب" : "فروشگاه"}) مبلغ ${amount.toLocaleString("fa-IR")} تومان درخواست تسویه داده است.`,
    });
  }

  const okBody = {
    ok: true,
    withdrawal: {
      id: created.withdrawal.id,
      amount,
      status: created.withdrawal.status,
      requestedAt: created.withdrawal.requestedAt.toISOString(),
    },
    availableBalanceAfter: created.availableAfter,
    notice: `درخواست شما ثبت شد. زمان پرداخت: ${settings.withdrawal.processingDays}`,
  };
  if (idempotencyKey) rememberIdempotency(`${session.id}:${idempotencyKey}`, 201, okBody);
  return NextResponse.json(okBody, { status: 201 });
}

/** GET /api/wallet/withdrawals — فهرست درخواست‌های تسویه من */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  const walletRole = sessionRoleToWalletRole(session.role);
  if (walletRole !== "INSTALLER" && walletRole !== "SHOP") {
    return NextResponse.json({ ok: false, error: "فقط نقش نصاب یا فروشگاه." }, { status: 403 });
  }

  const requests = await db.withdrawalRequest.findMany({
    where: { userId: session.id },
    orderBy: { requestedAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    ok: true,
    withdrawals: requests.map((w) => ({
      id: w.id,
      amount: w.amount,
      status: w.status,
      requestedAt: w.requestedAt.toISOString(),
      decidedAt: w.decidedAt?.toISOString() ?? null,
      sentAt: w.sentAt?.toISOString() ?? null,
      bankRefId: w.bankRefId,
      rejectionReason: w.rejectionReason,
    })),
  });
}
