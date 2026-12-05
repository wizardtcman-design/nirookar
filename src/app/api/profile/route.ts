import { NextResponse } from "next/server";
import { validateInstallerTrades, isAvailableTradeKey } from "@shared/trades";
import { VANETBAR_TRADE_KEY } from "@shared/order-core";
import { db } from "@/lib/db";
import { getSessionUser } from "@/server/session";
import { loadPlatformSettings, membershipFromCreatedAt, parseSecondaryTrades, parseSpecialties, ratingForProfile } from "@/server/installer-view";
import { writeAudit } from "@/server/audit";
import { refreshSearchRowSafely } from "@/server/search-indexer";

/**
 * GET /api/profile — پروفایل کامل کاربر لاگین‌شده (فقط خودش).
 *
 * نصاب/فروشگاه: داده‌های پرونده خودش (از جمله مدارک ارسال‌شده) برای پر بودن
 * کارت «تکمیل احراز هویت و مدارک» در پنل شخصی؛ بیلد 013: شغل اصلی/فرعی،
 * سه شاخص اعتبار با ستاره موتور مشترک، روزشمار عضویت و تعداد نمونه‌کار.
 * مشتری: داده‌های سبک حساب.
 * داده دیگر کاربران هرگز از این مسیر برنمی‌گردد.
 *
 * PATCH (0.1.4) — به‌روزرسانی عکس پروفایل مشتری (اختیاری): body { photoUrl }
 * PATCH (0.1.4 بیلد 013) — به‌روزرسانی شغل اصلی/فرعی نصاب از رجیستری مشاغل.
 */
export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  const user = await db.user.findUnique({
    where: { id: session.id },
    include: {
      installerProfile: true,
      shopProfile: true,
      customerProfile: true,
    },
  });
  if (!user) {
    return NextResponse.json({ ok: false, error: "کاربر یافت نشد." }, { status: 404 });
  }

  if (user.role === "installer" && user.installerProfile) {
    const p = user.installerProfile;
    const settings = await loadPlatformSettings();
    const rating = ratingForProfile(p, settings);
    const membership = membershipFromCreatedAt(user.createdAt);
    const portfolioCount = await db.portfolioItem.count({ where: { installerProfileId: p.id } });
    return NextResponse.json({
      ok: true,
      role: "installer",
      status: p.status,
      profile: {
        fullName: p.fullName,
        phone: user.phone,
        nationalId: p.nationalId,
        city: p.city,
        workHistory: p.workHistory,
        specialties: parseSpecialties(p.specialties),
        // بیلد 013 — مشاغل ساختمانی + شاخص‌های اعتبار + روزشمار عضویت
        mainTrade: p.mainTrade,
        secondaryTrades: parseSecondaryTrades(p.secondaryTrades),
        punctualityScore: p.punctualityScore,
        satisfactionScore: p.satisfactionScore,
        qualityScore: p.qualityScore,
        trustScore: rating.score,
        trustLabel: rating.label,
        trustStars: rating.stars,
        memberSince: {
          jalaliDate: membership.jalaliDate,
          durationText: membership.durationText,
          totalDays: membership.totalDays,
        },
        portfolioCount,
        postalCode: p.postalCode,
        residenceAddress: p.residenceAddress,
        sheba: p.sheba,
        photoUrl: p.photoUrl,
        nationalCardUrl: p.nationalCardUrl,
        /** بیلد ۰۱۸ — فیلدهای تخصصی وانت بار */
        vanetbar: {
          vehicleType: p.vanetbarVehicleType,
          loadCapacityKg: p.vanetbarLoadCapacityKg,
          hasHelper: p.vanetbarHasHelper,
        },
      },
      verifiedByName: p.verifiedByName,
    });
  }

  if (user.role === "shop" && user.shopProfile) {
    const p = user.shopProfile;
    return NextResponse.json({
      ok: true,
      role: "shop",
      status: p.status,
      profile: {
        shopName: p.shopName,
        ownerName: p.ownerName,
        phone: user.phone,
        nationalId: p.nationalId,
        contactPhone: p.contactPhone,
        postalCode: p.postalCode,
        address: p.address,
        sheba: p.sheba,
        logoUrl: p.logoUrl,
        nationalCardUrl: p.nationalCardUrl,
      },
      verifiedByName: p.verifiedByName,
    });
  }

  if (user.role === "customer" && user.customerProfile) {
    const p = user.customerProfile;
    return NextResponse.json({
      ok: true,
      role: "customer",
      status: "ACTIVE",
      profile: {
        displayName: user.displayName,
        phone: user.phone,
        nationalId: user.nationalId,
        city: p.city,
        neighborhood: p.neighborhood,
        photoUrl: p.photoUrl,
      },
    });
  }

  // نقش‌های مدیریتی — پروفایل شخصی ندارند
  return NextResponse.json({
    ok: true,
    role: user.role,
    status: "ACTIVE",
    profile: { displayName: user.displayName, phone: user.phone },
  });
}

/** حداکثر طول dataURL عکس پروفایل — فشرده‌سازی سمت کلاینت قبلاً انجام می‌شود */
const MAX_PHOTO_DATA_URL_LENGTH = 1_500_000;

export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  // ── بیلد 013: به‌روزرسانی شغل اصلی/فرعی نصاب از رجیستری مشاغل ──
  if (session.role === "installer") {
    const hasTrades = typeof body.mainTrade === "string" || Array.isArray(body.secondaryTrades);
    if (hasTrades) {
      const profile = await db.installerProfile.findUnique({ where: { userId: session.id } });
      if (!profile) {
        return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
      }
      const mainTrade = typeof body.mainTrade === "string" ? body.mainTrade.trim() : (profile.mainTrade ?? "");
      const secondaryTrades = Array.isArray(body.secondaryTrades)
        ? body.secondaryTrades.map((key) => String(key))
        : parseSecondaryTrades(profile.secondaryTrades);
      const tradesCheck = validateInstallerTrades(mainTrade, secondaryTrades);
      if (!tradesCheck.ok) {
        return NextResponse.json({ ok: false, error: tradesCheck.error }, { status: 400 });
      }
      await db.installerProfile.update({
        where: { id: profile.id },
        data: {
          mainTrade: tradesCheck.mainTrade,
          secondaryTrades: JSON.stringify(tradesCheck.secondaryTrades),
        },
      });
      await writeAudit({
        actorId: session.id,
        actorRole: "installer",
        action: "INSTALLER_TRADES_UPDATED",
        entityType: "InstallerProfile",
        entityId: profile.id,
        details: { mainTrade: tradesCheck.mainTrade, secondaryTrades: tradesCheck.secondaryTrades },
      });
      // بیلد ۰۱۹ — شغل‌های نصاب در ستون tradeTitles ایندکس جستجو نقش دارند
      void refreshSearchRowSafely(session.id);
      return NextResponse.json({ ok: true, mainTrade: tradesCheck.mainTrade, secondaryTrades: tradesCheck.secondaryTrades });
    }

    /* ── بیلد ۰۱۸ — فیلدهای تخصصی وانت بار (فقط برای شغل وانت بار) ── */
    const hasVanetbar =
      typeof body.vanetbarVehicleType === "string" ||
      body.vanetbarLoadCapacityKg !== undefined ||
      body.vanetbarHasHelper !== undefined;
    if (hasVanetbar) {
      const profile = await db.installerProfile.findUnique({ where: { userId: session.id } });
      if (!profile) {
        return NextResponse.json({ ok: false, error: "پروفایل نصاب یافت نشد." }, { status: 404 });
      }
      /* شغل وانت بار باید فعال باشد؛ در غیر این‌صورت فیلدها پاک می‌شوند */
      if (!isAvailableTradeKey(VANETBAR_TRADE_KEY)) {
        return NextResponse.json({ ok: false, error: "خدمت وانت بار در حال حاضر فعال نیست." }, { status: 409 });
      }
      const vehicleTypes = ["وانت", "کامیونت", "نیسان"] as const;
      const vehicleTypeRaw = typeof body.vanetbarVehicleType === "string" ? body.vanetbarVehicleType.trim() : "";
      if (!vehicleTypes.includes(vehicleTypeRaw as (typeof vehicleTypes)[number])) {
        return NextResponse.json({ ok: false, error: "نوع خودرو باید یکی از وانت، کامیونت یا نیسان باشد." }, { status: 400 });
      }
      const loadCapacityKg = Math.round(Number(body.vanetbarLoadCapacityKg ?? 0));
      if (!Number.isFinite(loadCapacityKg) || loadCapacityKg < 100 || loadCapacityKg > 50_000) {
        return NextResponse.json({ ok: false, error: "ظرفیت بار باید بین ۱۰۰ تا ۵۰٬۰۰۰ کیلوگرم باشد." }, { status: 400 });
      }
      const hasHelper = Boolean(body.vanetbarHasHelper);
      const vanetbarMain = profile.mainTrade === VANETBAR_TRADE_KEY || parseSecondaryTrades(profile.secondaryTrades).includes(VANETBAR_TRADE_KEY);
      if (!vanetbarMain) {
        return NextResponse.json(
          { ok: false, error: "برای ثبت اطلاعات وانت بار، ابتدا شغل «وانت بار» را در شغل اصلی یا فرعی خود فعال کنید." },
          { status: 409 },
        );
      }
      await db.installerProfile.update({
        where: { id: profile.id },
        data: {
          vanetbarVehicleType: vehicleTypeRaw,
          vanetbarLoadCapacityKg: loadCapacityKg,
          vanetbarHasHelper: hasHelper,
        },
      });
      await writeAudit({
        actorId: session.id,
        actorRole: "installer",
        action: "INSTALLER_VANETBAR_PROFILE_UPDATED",
        entityType: "InstallerProfile",
        entityId: profile.id,
        details: { vanetbarVehicleType: vehicleTypeRaw, vanetbarLoadCapacityKg: loadCapacityKg, vanetbarHasHelper: hasHelper },
      });
      return NextResponse.json({
        ok: true,
        vanetbar: { vehicleType: vehicleTypeRaw, loadCapacityKg, hasHelper },
      });
    }
  }

  if (session.role !== "customer") {
    return NextResponse.json(
      { ok: false, error: "ویرایش عکس پروفایل در این گام فقط برای مشتری فعال است." },
      { status: 403 },
    );
  }

  const rawPhoto = body.photoUrl;
  let photoUrl: string | null = null;
  if (typeof rawPhoto === "string" && rawPhoto.length > 0) {
    if (!rawPhoto.startsWith("data:image/")) {
      return NextResponse.json({ ok: false, error: "قالب تصویر معتبر نیست." }, { status: 400 });
    }
    if (rawPhoto.length > MAX_PHOTO_DATA_URL_LENGTH) {
      return NextResponse.json({ ok: false, error: "حجم تصویر زیاد است؛ تصویر کوچکتری انتخاب کنید." }, { status: 413 });
    }
    photoUrl = rawPhoto;
  }

  const customerProfile = await db.customerProfile.findUnique({ where: { userId: session.id } });
  if (!customerProfile) {
    return NextResponse.json({ ok: false, error: "پروفایل مشتری یافت نشد." }, { status: 404 });
  }

  await db.customerProfile.update({ where: { id: customerProfile.id }, data: { photoUrl } });

  return NextResponse.json({ ok: true, photoUrl });
}
