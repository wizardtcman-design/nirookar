import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { writeAudit } from "@/server/audit";
import { refreshProductRowSafely } from "@/server/search-indexer";
import { productStockStatus } from "@shared/shop-products";
import { requireAdmin } from "@/server/guards";

/**
 * GET /api/admin/products — مشاهده جهانی محصولات همه فروشگاه‌ها (بیلد 022، بخش ۱۱.۱).
 * فیلتر: q، shopId، categoryCode، isActive، stockStatus، page/pageSize.
 * PATCH — غیرفعال‌کردن ادمین ارشد با دلیل + Audit.
 */
export async function GET(request: Request) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const shopId = (searchParams.get("shopId") ?? "").trim();
  const categoryCode = (searchParams.get("categoryCode") ?? "").trim();
  const isActiveParam = (searchParams.get("isActive") ?? "all").trim();
  const stockStatusParam = (searchParams.get("stockStatus") ?? "all").trim();
  const page = Math.max(1, Math.min(1000, Number(searchParams.get("page") ?? 1) || 1));
  const pageSize = Math.max(1, Math.min(50, Number(searchParams.get("pageSize") ?? 20) || 20));

  const { loadPlatformSettings } = await import("@/server/installer-view");
  const settings = await loadPlatformSettings();

  const where: Record<string, unknown> = { deletedAt: null };
  if (q) where.title = { contains: q };
  if (shopId) where.shopId = shopId;
  if (categoryCode && categoryCode !== "all") where.categoryCode = categoryCode;
  if (isActiveParam === "true") where.isActive = true;
  if (isActiveParam === "false") where.isActive = false;

  const allRows = await db.product.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: { shop: { select: { shopProfile: { select: { shopName: true, status: true } } } } },
  });

  const filtered = stockStatusParam === "all"
    ? allRows
    : allRows.filter((row) => productStockStatus(row.stock, settings.product.lowStockThreshold) === stockStatusParam);

  const total = filtered.length;
  const rows = filtered.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize);

  const products = rows.map((row) => {
    let photos: string[] = [];
    try {
      const parsed = JSON.parse(row.photos) as unknown;
      if (Array.isArray(parsed)) photos = parsed.map(String).filter(Boolean);
    } catch {
      photos = [];
    }
    return {
      id: row.id,
      title: row.title,
      price: row.price,
      comparePrice: row.comparePrice,
      photoCover: photos[0] ?? null,
      stock: row.stock,
      stockStatus: productStockStatus(row.stock, settings.product.lowStockThreshold),
      isActive: row.isActive,
      isFeatured: row.isFeatured,
      salesCount: row.salesCount,
      viewsCount: row.viewsCount,
      categoryCode: row.categoryCode,
      shopId: row.shopId,
      shopName: row.shop.shopProfile?.shopName ?? "—",
      shopStatus: row.shop.shopProfile?.status ?? "—",
      createdAt: row.createdAt.toISOString(),
    };
  });

  const [totalProducts, activeProducts, shopsWithProducts] = await Promise.all([
    db.product.count({ where: { deletedAt: null } }),
    db.product.count({ where: { deletedAt: null, isActive: true } }),
    db.product.groupBy({ by: ["shopId"], where: { deletedAt: null, isActive: true } }),
  ]);

  /* آمار داشبورد — بیلد 022 بخش ۱۱.۲ */
  const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const productOrders24h = await db.order.count({
    where: { orderType: "PRODUCT", createdAt: { gte: last24h } },
  });

  return NextResponse.json({
    ok: true,
    products,
    total,
    page,
    pageSize,
    stats: {
      totalProducts,
      activeProducts,
      shopsWithProducts: shopsWithProducts.length,
      productOrders24h,
    },
  });
}

/** PATCH /api/admin/products — غیرفعال‌سازی محصول با دلیل (فقط ادمین ارشد) + Audit */
export async function PATCH(request: Request) {
  const guard = await requireAdmin("products.manage");
  if (!guard.ok) return guard.response;

  let body: { productId?: string; reason?: string; isActive?: boolean };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "درخواست نامعتبر است." }, { status: 400 });
  }

  const productId = String(body.productId ?? "").trim();
  const reason = String(body.reason ?? "").trim();
  const isActive = Boolean(body.isActive);
  if (!productId) {
    return NextResponse.json({ ok: false, error: "شناسه محصول الزامی است." }, { status: 400 });
  }
  if (!isActive && reason.length < 5) {
    return NextResponse.json({ ok: false, error: "دلیل غیرفعال‌سازی الزامی است (حداقل ۵ کاراکتر)." }, { status: 400 });
  }

  const product = await db.product.findFirst({ where: { id: productId, deletedAt: null } });
  if (!product) {
    return NextResponse.json({ ok: false, error: "محصول یافت نشد." }, { status: 404 });
  }

  await db.product.update({
    where: { id: product.id },
    data: { isActive, ...(isActive ? {} : { isFeatured: false }) },
  });
  await refreshProductRowSafely(product.id);

  await writeAudit({
    actorId: guard.user.id,
    actorName: guard.user.displayName,
    actorRole: guard.user.role,
    action: isActive ? "ADMIN_PRODUCT_ACTIVATED" : "ADMIN_PRODUCT_DEACTIVATED",
    entityType: "Product",
    entityId: product.id,
    details: { title: product.title, reason: reason || null },
  });

  return NextResponse.json({ ok: true });
}
