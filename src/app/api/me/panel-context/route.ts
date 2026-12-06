import { NextResponse } from "next/server";
import type { DashboardType, PanelContext } from "@shared/auth-core";
import type { TradeKind } from "@shared/trades";
import { db } from "@/lib/db";
import { getSessionUser, isAdminRole } from "@/server/session";
import { loadPlatformSettings } from "@/server/installer-view";
import { ensureSeed } from "@/server/seed";

/**
 * بیلد 026 — GET /api/me/panel-context
 * نوع داشبورد و قابلیت‌های کاربر لاگین‌شده برای رندر منوی کشویی (Drawer)
 * — یک منبع حقیقت مشترک برای وب و موبایل:
 * dashboardType ∈ CUSTOMER | INSTALLER | VANETBAR | SHOP | ADMIN
 */
export async function GET() {
  await ensureSeed();
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    return NextResponse.json({ ok: false, error: "برای این عملیات باید وارد شوید." }, { status: 401 });
  }

  const settings = await loadPlatformSettings();
  const capabilities: string[] = [];

  let dashboardType: DashboardType;
  let providerKind: TradeKind = "SERVICE";

  if (isAdminRole(sessionUser.role)) {
    dashboardType = "ADMIN";
  } else if (sessionUser.role === "customer") {
    dashboardType = "CUSTOMER";
    capabilities.push("posts", "chat", "notifications");
  } else if (sessionUser.role === "shop") {
    dashboardType = "SHOP";
    const profile = await db.shopProfile.findUnique({
      where: { userId: sessionUser.id },
      select: { inventoryEnabled: true },
    });
    // انبار فقط برای فروشگاه با انبار روشن (بیلد 024)
    if (profile?.inventoryEnabled || settings.shopInventory.enabled) {
      capabilities.push("inventory");
    }
    capabilities.push("products", "chat", "notifications");
  } else if (sessionUser.role === "installer") {
    const profile = await db.installerProfile.findUnique({
      where: { userId: sessionUser.id },
      select: { providerKind: true, mainTrade: true, status: true },
    });
    providerKind = profile?.providerKind === "TRANSPORT" ? "TRANSPORT" : "SERVICE";
    // پنل مستقل وانت بار — فاز اول بیلد 026 (پنل کامل در 027)
    dashboardType = providerKind === "TRANSPORT" ? "VANETBAR" : "INSTALLER";
    capabilities.push("chat", "notifications");
    if (profile?.status === "ACTIVE") capabilities.push("showcase", "availability");
  } else {
    dashboardType = "CUSTOMER";
  }

  if (settings.complaints.enabled) capabilities.push("complaints");
  if (settings.rating.enabled) capabilities.push("ratings");

  const context: PanelContext = {
    role: sessionUser.role,
    providerKind,
    dashboardType,
    capabilities,
  };

  return NextResponse.json({ ok: true, context });
}
