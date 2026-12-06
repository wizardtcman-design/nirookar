"use client";

import { useEffect } from "react";

import { AdminApp } from "@/components/admin/admin-app";
import { AppHeader } from "@/components/nirookar/app-header";
import { BottomNav } from "@/components/nirookar/bottom-nav";
import { AdsCenterView } from "@/components/nirookar/ads/ads-center-view";
import { AdvertiseView } from "@/components/nirookar/ads/advertise-view";
import { MerchantPushView } from "@/components/nirookar/ads/merchant-push-view";
import { NotificationCenterView } from "@/components/nirookar/ads/notification-center-view";
import { NotifyGuideView } from "@/components/nirookar/ads/notify-guide-view";
import { NotifySettingsView } from "@/components/nirookar/ads/notify-settings-view";
import { PushPermissionBar } from "@/components/nirookar/ads/push-permission-bar";
import { AboutView } from "@/components/nirookar/views/about-view";
import { AuthFlowView } from "@/components/nirookar/views/auth-flow-view";
import { CustomerPanelView } from "@/components/nirookar/views/customer-panel-view";
import { GuideView } from "@/components/nirookar/views/guide-view";
import { HomeView } from "@/components/nirookar/views/home-view";
import { InstallerPanelView } from "@/components/nirookar/views/installer-panel-view";
import { ShopPanelView } from "@/components/nirookar/views/shop-panel-view";
import { VanetbarPanelView } from "@/components/nirookar/views/vanetbar-panel-view";
import { VanetbarOrderView } from "@/components/nirookar/vanetbar/transport-order-view";
import { VanetbarPublicProfileView } from "@/components/nirookar/vanetbar/vanetbar-public-profile";
import { StatusView } from "@/components/nirookar/views/status-view";
import { SandboxPaymentView } from "@/components/nirookar/payments/sandbox-payment-view";
import { AdsGatewayPayView } from "@/components/nirookar/ads/ads-gateway-pay-view";
import { WarrantyCertificateView } from "@/components/nirookar/warranty/warranty-certificate-view";
import { CartView } from "@/components/nirookar/market/cart-view";
import { ProductDetailView } from "@/components/nirookar/market/product-detail-view";
import { LegalView } from "@/components/nirookar/views/legal-view";
import { AuthProvider } from "@/hooks/use-auth";
import { useTelemetry } from "@/hooks/use-telemetry";
import { useAppView } from "@/lib/navigation";

/**
 * ریشه اپلیکیشن نیروکار — تمام نماها روی مسیر «/» با ناوبری hash اجرا می‌شوند.
 *
 * پوسته اپلیکیشن (App Shell) — بیلد 005 طبق دستور صریح مالک، ساختار استاندارد
 * سه‌تکه مثل اپ‌های واقعی (اینستاگرام/دیجی‌کالا):
 *
 *   ۱) هدر ثابت بالا (shrink-0): لوگوی «نیروکار» سمت راست + دکمه «→ بازگشت»
 *      در تمام صفحات غیر از خانه (یا وضعیت کاربر در خانه) سمت چپ.
 *   ۲) محتوای میانی (flex-1 overflow-y-auto): تنها بخشی که اسکرول می‌خورد و
 *      از زیر هدر بالا و از پشت/زیر نوار پایین رد می‌شود؛ padding پایین
 *      (pb-32) تضمین می‌کند آخرین خط متن پشت نوار پنهان نماند.
 *   ۳) تنها نوار ناوبری ۴ دکمه‌ای ثابت پایین (fixed + z-50) که با اسکرول
 *      جابه‌جا نمی‌شود — در تمام نماها (موبایل و دسکتاپ).
 *
 * ریشه با «fixed inset-0 h-[100dvh] overflow-hidden» قفل شده تا ارتفاع کل
 * اپ دقیقاً برابر کادر قابل مشاهده باشد و هدر/نوار پایین هرگز بیرون کادر
 * نروند. پنل مدیریت (#/admin) چیدمان مستقل خودش را دارد اما داخل همین پوسته
 * رندر می‌شود تا نوار پایین و قفل‌شدگی ارتفاع در آن هم برقرار باشد.
 */
export default function Page() {
  const view = useAppView();

  /* بیلد 021 — Telemetry خودکار وب: APP_LAUNCH (یک‌بار در هر session) + SCREEN_VIEW با هر تغییر نما */
  useTelemetry();

  /* بیلد 017 — صفحات مستقل: درگاه سندباکس (بدون هدر اپ) و گواهی گارانتی
     (با هدر اپ) — هر دو بدون نوار پایین تا ظاهر درگاه/گواهی حفظ شود. */
  const isSandboxPayment = view === "sandbox-payment";
  /* بیلد 028 — درگاه سندباکس تبلیغ: کاملاً مستقل، بدون هدر اپ */
  const isAdsGatewayPay = view === "ads-sandbox-pay";
  const isWarranty = view === "warranty";
  const isCart = view === "cart";
  const isProduct = view === "product";
  const isStandaloneView = isSandboxPayment || isAdsGatewayPay || isWarranty || isCart || isProduct;

  // با هر جابه‌جایی بین نماها، اسکرول محتوای میانی به بالای صفحه برمی‌گردد
  useEffect(() => {
    document.getElementById("app-main")?.scrollTo({ top: 0 });
  }, [view]);

  return (
    <AuthProvider>
      <div className="fixed inset-0 flex h-[100dvh] w-full flex-col overflow-hidden bg-brand-bg">
        {view === "admin" ? (
          <AdminApp />
        ) : isAdsGatewayPay ? (
          <AdsGatewayPayView />
        ) : isStandaloneView ? (
          <>
            {!isSandboxPayment ? <AppHeader current={view} /> : null}
            <main
              id="app-main"
              className={cnShellMain(!isSandboxPayment)}
            >
              {isSandboxPayment ? <SandboxPaymentView /> : null}
              {isWarranty ? <WarrantyCertificateView /> : null}
              {isCart ? <CartView /> : null}
              {isProduct ? <ProductDetailView /> : null}
            </main>
          </>
        ) : (
          <>
            <AppHeader current={view} />
            {/* بیلد 028 — نوار درخواست اجازهٔ اعلان در وب (S9): یک‌بار در بالای خانه */}
            {view === "home" ? <PushPermissionBar /> : null}
            <main
              id="app-main"
              className="w-full flex-1 overflow-y-auto overscroll-contain px-4 pb-32 pt-4 sm:px-6"
            >
              {view === "home" ? <HomeView /> : null}
              {view === "guide" ? <GuideView /> : null}
              {view === "about" ? <AboutView /> : null}
              {view === "status" ? <StatusView /> : null}
              {view === "login-customer" ? <AuthFlowView role="customer" /> : null}
              {view === "login-installer" ? <AuthFlowView role="installer" /> : null}
              {view === "login-shop" ? <AuthFlowView role="shop" /> : null}
              {view === "panel-customer" ? <CustomerPanelView /> : null}
              {view === "panel-installer" ? <InstallerPanelView /> : null}
              {view === "panel-shop" ? <ShopPanelView /> : null}
              {/* بیلد 027 — پنل مستقل وانت بار + سفارش حمل + پروفایل عمومی */}
              {view === "panel-vanetbar" ? <VanetbarPanelView /> : null}
              {view === "vanetbar-order" ? <VanetbarOrderView /> : null}
              {view === "vanetbar-profile" ? <VanetbarPublicProfileView /> : null}
              {/* بیلد 028 — تبلیغات + پوش */}
              {view === "advertise" ? <AdvertiseView /> : null}
              {view === "ads-center" ? <AdsCenterView /> : null}
              {view === "notifications" ? <NotificationCenterView /> : null}
              {view === "notify-guide" ? <NotifyGuideView /> : null}
              {view === "notify-settings" ? <NotifySettingsView /> : null}
              {view === "merchant-push" ? <MerchantPushView /> : null}
              {/* بیلد 026 — صفحات قانونی */}
              {view.startsWith("legal-") ? <LegalView view={view} /> : null}
            </main>
          </>
        )}
        {!isStandaloneView ? <BottomNav current={view} /> : null}
      </div>
    </AuthProvider>
  );
}

/** کلاس main برای نماهای مستقل — بدون padding نوار پایین چون نوار نمایش داده نمی‌شود */
function cnShellMain(withHeader: boolean): string {
  return withHeader
    ? "w-full flex-1 overflow-y-auto overscroll-contain px-4 pb-10 pt-4 sm:px-6"
    : "flex w-full flex-1 items-start justify-center overflow-y-auto overscroll-contain px-4 pb-10 pt-6 sm:px-6";
}
