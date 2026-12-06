/**
 * GET|POST /api/admin/ads/packages — CRUD کامل بسته‌ها — بیلد 028 (S7).
 * با پیش‌نمایش قیمت، فعال/غیرفعال، ترتیب position و AuditLog.
 */

import { NextResponse } from "next/server";
import { ensureSeed } from "@/server/seed";
import { requireAdmin } from "@/server/guards";
import { ensureAdPackages } from "@/server/ads";
import { writeAudit } from "@/server/audit";
import { db } from "@/lib/db";

export async function GET() {
  await ensureSeed();
  const guard = await requireAdmin("products.view");
  if (!guard.ok) return guard.response;
  await ensureAdPackages().catch(() => undefined);

  const packages = await db.adPackage.findMany({ orderBy: [{ placement: "asc" }, { position: "asc" }] });
  return NextResponse.json({
    ok: true,
    packages: packages.map((pkg) => ({
      id: pkg.id,
      name: pkg.name,
      placement: pkg.placement,
      position: pkg.position,
      basePriceDaily: pkg.basePriceDaily,
      minDays: pkg.minDays,
      maxDays: pkg.maxDays,
      allowedAdvertiserTypes: JSON.parse(pkg.allowedAdvertiserTypes) as string[],
      isActive: pkg.isActive,
      description: pkg.description,
    })),
  });
}

interface PackageBody {
  id?: string;
  op?: "create" | "update" | "delete";
  name?: string;
  placement?: string;
  position?: number;
  basePriceDaily?: number;
  minDays?: number;
  maxDays?: number;
  allowedAdvertiserTypes?: string[];
  isActive?: boolean;
  description?: string;
}

const PLACEMENTS = ["HOME_SLIDER", "CATEGORY_TOP", "SEARCH_FEATURED", "PRODUCT_GRID_BOOST"];
const ADVERTISER_TYPES = ["PLATFORM", "EXTERNAL", "SHOP", "INSTALLER", "VANETBAR"];

export async function POST(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("products.manage");
  if (!guard.ok) return guard.response;

  const body = (await request.json().catch(() => null)) as PackageBody | null;
  if (!body?.op) return NextResponse.json({ ok: false, error: "عملیات نامعتبر است." }, { status: 400 });

  const audit = async (details: Record<string, unknown>) => {
    await writeAudit({
      actorId: guard.user.id,
      actorName: guard.user.displayName,
      actorRole: "admin",
      action: "AD_PACKAGE_CHANGED",
      entityType: "AdPackage",
      entityId: body.id ?? null,
      details,
    });
  };

  if (body.op === "create") {
    if (!body.name || !body.placement || !PLACEMENTS.includes(body.placement)) {
      return NextResponse.json({ ok: false, error: "نام و جایگاه معتبر الزامی است." }, { status: 400 });
    }
    const types = (body.allowedAdvertiserTypes ?? []).filter((t) => ADVERTISER_TYPES.includes(t));
    const created = await db.adPackage.create({
      data: {
        name: body.name.slice(0, 80),
        placement: body.placement,
        position: Math.max(1, Math.round(Number(body.position ?? 1) || 1)),
        basePriceDaily: Math.max(0, Math.round(Number(body.basePriceDaily ?? 0) || 0)),
        minDays: Math.max(1, Math.round(Number(body.minDays ?? 1) || 1)),
        maxDays: Math.max(1, Math.round(Number(body.maxDays ?? 30) || 30)),
        allowedAdvertiserTypes: JSON.stringify(types.length > 0 ? types : ["SHOP"]),
        isActive: body.isActive ?? true,
        description: body.description?.slice(0, 200) ?? null,
      },
    });
    await audit({ op: "create", id: created.id });
    return NextResponse.json({ ok: true, id: created.id });
  }

  if (!body.id) return NextResponse.json({ ok: false, error: "شناسه بسته الزامی است." }, { status: 400 });

  if (body.op === "update") {
    const existing = await db.adPackage.findUnique({ where: { id: body.id } });
    if (!existing) return NextResponse.json({ ok: false, error: "بسته یافت نشد." }, { status: 404 });
    const data: Record<string, unknown> = {};
    if (body.name) data.name = body.name.slice(0, 80);
    if (body.placement && PLACEMENTS.includes(body.placement)) data.placement = body.placement;
    if (Number.isFinite(Number(body.position))) data.position = Math.max(1, Math.round(Number(body.position)));
    if (Number.isFinite(Number(body.basePriceDaily))) data.basePriceDaily = Math.max(0, Math.round(Number(body.basePriceDaily)));
    if (Number.isFinite(Number(body.minDays))) data.minDays = Math.max(1, Math.round(Number(body.minDays)));
    if (Number.isFinite(Number(body.maxDays))) data.maxDays = Math.max(1, Math.round(Number(body.maxDays)));
    if (Array.isArray(body.allowedAdvertiserTypes)) {
      const types = body.allowedAdvertiserTypes.filter((t) => ADVERTISER_TYPES.includes(t));
      if (types.length > 0) data.allowedAdvertiserTypes = JSON.stringify(types);
    }
    if (typeof body.isActive === "boolean") data.isActive = body.isActive;
    if (typeof body.description === "string") data.description = body.description.slice(0, 200) || null;
    await db.adPackage.update({ where: { id: body.id }, data });
    await audit({ op: "update", fields: Object.keys(data) });
    return NextResponse.json({ ok: true });
  }

  if (body.op === "delete") {
    /* حذف فقط وقتی هیچ کمپینی به بسته وابسته نیست — وابستگی تاریخچه حفظ می‌شود */
    const used = await db.adCampaign.count({ where: { packageId: body.id } });
    if (used > 0) {
      return NextResponse.json(
        { ok: false, error: "این بسته در کمپین‌های ثبت‌شده استفاده شده — فقط غیرفعال‌سازی ممکن است." },
        { status: 409 },
      );
    }
    await db.adPackage.delete({ where: { id: body.id } });
    await audit({ op: "delete" });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false, error: "عملیات نامعتبر است." }, { status: 400 });
}
