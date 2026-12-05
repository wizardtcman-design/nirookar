import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { AppShell } from "../src/ui";
import { MarketCartSection } from "../src/market-cart";

/**
 * صفحه سبد خرید بازار — بیلد ۰۲۲.
 * همان سکشن تب «🛒 سبد» پنل مشتری؛ به‌صورت مستقل از نوار پایین یا لینک محصول باز می‌شود.
 */
export default function CartScreen() {
  /* بیلد 022 — Telemetry خودکار صفحه */
  useScreenTelemetry("/cart");

  return (
    <AppShell active="panel-cart" title="سبد خرید">
      <MarketCartSection />
    </AppShell>
  );
}
