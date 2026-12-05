import { NextResponse } from "next/server";
import {
  isValidIranianPostalCode,
  isValidIranianSheba,
  normalizeDigits,
  validateRequiredText,
} from "@shared/validation";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { membershipFromCreatedAt } from "@/server/installer-view";
import { writeAudit } from "@/server/audit";

/**
 * GET /api/shop/me — پرونده فروشگاه لاگین‌شده (بیلد 014 — دستور مالک).
 *
 * همه داده‌های پنل فروشگاه در یک پاسخ: هویت، وضعیت احراز هویت
 * (INCOMPLETE→PENDING_VERIFICATION→ACTIVE)، روزشمار عضویت، مدارک و
 * شمارنده‌های تب‌ها (نصاب‌های وابسته، درخواست‌های باز).
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "این بخش فقط برای حساب فروشگاه فعال است." }, { status: 403 });
  }

  const profile = await db.shopProfile.findUnique({
    where: { userId: session.id },
    include: { user: { select: { phone: true, createdAt: true } } },
  });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل فروشگاه یافت نشد." }, { status: 404 });
  }

  const [affiliatedCount, pendingRequests] = await Promise.all([
    db.installerProfile.count({ where: { affiliatedShopName: profile.shopName } }),
    db.affiliationRequest.count({ where: { shopId: profile.id, status: "PENDING" } }),
  ]);

  const membership = membershipFromCreatedAt(profile.user.createdAt);

  return NextResponse.json({
    ok: true,
    profile: {
      id: profile.id,
      shopName: profile.shopName,
      ownerName: profile.ownerName,
      nationalId: profile.nationalId,
      phone: profile.user.phone,
      contactPhone: profile.contactPhone,
      postalCode: profile.postalCode,
      address: profile.address,
      sheba: profile.sheba,
      logoUrl: profile.logoUrl,
      nationalCardUrl: profile.nationalCardUrl,
      status: profile.status,
      /** بیلد ۰۱۸ — دسته فروشگاه (فروشگاه مکمل هر شغل) */
      categoryCode: profile.categoryCode,
      /** بیلد ۰۱۹ — توضیح عمومی فروشگاه (پروفایل عمومی + ایندکس جستجو) */
      bio: profile.bio ?? "",
      contractSignedAt: profile.contractSignedAt ? profile.contractSignedAt.toISOString() : null,
      verifiedByName: profile.verifiedByName,
    },
    membership: {
      memberSinceText: membership.durationText,
      memberSinceJalali: membership.jalaliDate,
      days: membership.totalDays,
    },
    counters: {
      affiliatedInstallers: affiliatedCount,
      pendingAffiliationRequests: pendingRequests,
    },
  });
}

/**
 * PATCH /api/shop/me — تکمیل/ویرایش مدارک فروشگاه (بیلد 014).
 *
 * کد پستی ۱۰ رقمی + آدرس دقیق فروشگاه + شبا Mod-97 + لوگو (+ کارت ملی مالک).
 * پس از ارسال کامل: INCOMPLETE → PENDING_VERIFICATION تا ادمین پس از دریافت
 * حضوری قرارداد و سفته، پرونده را ACTIVE کند. تا ACTIVE ویرایش آزاد است.
 */
export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }
  if (session.role !== "shop") {
    return NextResponse.json({ ok: false, error: "این عملیات فقط برای حساب فروشگاه فعال است." }, { status: 403 });
  }

  const profile = await db.shopProfile.findUnique({ where: { userId: session.id } });
  if (!profile) {
    return NextResponse.json({ ok: false, error: "پروفایل فروشگاه یافت نشد." }, { status: 404 });
  }
  if (profile.status === "ACTIVE") {
    return NextResponse.json(
      { ok: false, error: "پرونده شما فعال است؛ برای تغییر مدارک با پشتیبانی تماس بگیرید." },
      { status: 409 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  // ── کد پستی (الزامی) ──
  const postalCode = normalizeDigits(typeof body.postalCode === "string" ? body.postalCode : "").replace(/\D/g, "");
  if (!isValidIranianPostalCode(postalCode)) {
    return NextResponse.json(
      { ok: false, error: "کد پستی معتبر نیست (۱۰ رقم؛ پنج رقم اول بدون ۰ و ۲ طبق استاندارد پستی ایران)." },
      { status: 400 },
    );
  }

  // ── آدرس دقیق فروشگاه (الزامی) ──
  const address = typeof body.address === "string" ? body.address.trim() : "";
  const addressCheck = validateRequiredText(address, 10);
  if (!addressCheck.ok) {
    return NextResponse.json({ ok: false, error: "آدرس دقیق فروشگاه باید کامل وارد شود." }, { status: 400 });
  }

  // ── شبا Mod-97 (الزامی) ──
  const shebaRaw = normalizeDigits(typeof body.sheba === "string" ? body.sheba : "").replace(/\s/g, "").toUpperCase();
  if (!isValidIranianSheba(shebaRaw)) {
    return NextResponse.json({ ok: false, error: "شماره شبا معتبر نیست (IR + ۲۴ رقم)." }, { status: 400 });
  }

  // ── لوگو (الزامی) + کارت ملی مالک (الزامی) ──
  const isImageDataUrl = (raw: unknown): raw is string =>
    typeof raw === "string" && raw.startsWith("data:image/") && raw.length <= 800_000;
  if (!isImageDataUrl(body.logoUrl)) {
    return NextResponse.json({ ok: false, error: "لوگو یا تصویر سردر فروشگاه الزامی است." }, { status: 400 });
  }
  if (!isImageDataUrl(body.nationalCardUrl)) {
    return NextResponse.json({ ok: false, error: "تصویر کارت ملی مالک الزامی است." }, { status: 400 });
  }

  // ── شماره تماس فروشگاه ──
  const contactPhone = normalizeDigits(typeof body.contactPhone === "string" ? body.contactPhone : "").replace(/\D/g, "");
  if (!/^09\d{9}$/.test(contactPhone)) {
    return NextResponse.json({ ok: false, error: "شماره تماس فروشگاه معتبر نیست." }, { status: 400 });
  }

  const updated = await db.shopProfile.update({
    where: { id: profile.id },
    data: {
      postalCode,
      address,
      sheba: shebaRaw,
      logoUrl: body.logoUrl,
      nationalCardUrl: body.nationalCardUrl,
      contactPhone,
      status: profile.status === "INCOMPLETE" || profile.status === "REJECTED" ? "PENDING_VERIFICATION" : profile.status,
    },
  });

  await writeAudit({
    actorId: session.id,
    actorName: updated.shopName,
    actorRole: "shop",
    action: "SHOP_DOCUMENTS_SUBMITTED",
    entityType: "ShopProfile",
    entityId: updated.id,
    details: { status: updated.status },
  });

  return NextResponse.json({ ok: true, status: updated.status });
}
