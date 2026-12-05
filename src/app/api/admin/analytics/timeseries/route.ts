import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin } from "@/server/guards";
import { ensureSeed } from "@/server/seed";
import { ADMIN_ROLES } from "@/server/session";

/**
 * GET /api/admin/analytics/timeseries — داده نمودار خطی داشبورد (بیلد 021، بخش ۲.۲).
 *
 * پارامترها: metric (users | installs | orders | dau | posts | revenue) + range (7d | 30d).
 * خروجی: آرایه [{ date: '2025-01-15', value: 42 }] — تاریخ میلادی؛ UI به شمسی تبدیل می‌کند.
 * همه اعداد از دیتابیس واقعی — بدون هیچ عدد ساختگی.
 */

type Metric = "users" | "installs" | "orders" | "dau" | "posts" | "revenue";

const METRICS: readonly Metric[] = ["users", "installs", "orders", "dau", "posts", "revenue"];

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** آرایه روزهای بازه — از قدیم به جدید؛ روزهای بدون داده صفر می‌شوند (صادقانه) */
function buildDayBuckets(days: number): string[] {
  const keys: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    keys.push(dayKey(d));
  }
  return keys;
}

export async function GET(request: Request) {
  await ensureSeed();
  const guard = await requireAdmin("dashboard.view");
  if (!guard.ok) return guard.response;

  const url = new URL(request.url);
  const metricParam = url.searchParams.get("metric") ?? "users";
  const metric = (METRICS as readonly string[]).includes(metricParam) ? (metricParam as Metric) : "users";
  const range = url.searchParams.get("range") === "30d" ? 30 : 7;

  const dayKeys = buildDayBuckets(range);
  const firstDay = dayKeys[0];
  const startTime = new Date(`${firstDay}T00:00:00`);
  const endTime = new Date(Date.now());

  // داده‌های خام بر اساس متریک
  let raw: { day: string; value: number }[] = [];

  if (metric === "users") {
    const users = await db.user.findMany({
      where: {
        createdAt: { gte: startTime, lte: endTime },
        role: { notIn: [...ADMIN_ROLES] },
        deletedAt: null,
      },
      select: { createdAt: true },
    });
    raw = users.map((u) => ({ day: dayKey(u.createdAt), value: 1 }));
  } else if (metric === "installs") {
    const installs = await db.deviceInstall.findMany({
      where: { firstSeenAt: { gte: startTime, lte: endTime } },
      select: { firstSeenAt: true },
    });
    raw = installs.map((i) => ({ day: dayKey(i.firstSeenAt), value: 1 }));
  } else if (metric === "orders") {
    const orders = await db.order.findMany({
      where: { createdAt: { gte: startTime, lte: endTime } },
      select: { createdAt: true },
    });
    raw = orders.map((o) => ({ day: dayKey(o.createdAt), value: 1 }));
  } else if (metric === "posts") {
    const posts = await db.customerPost.findMany({
      where: { createdAt: { gte: startTime, lte: endTime } },
      select: { createdAt: true },
    });
    raw = posts.map((p) => ({ day: dayKey(p.createdAt), value: 1 }));
  } else if (metric === "revenue") {
    const ledger = await db.walletLedger.findMany({
      where: { userId: null, createdAt: { gte: startTime, lte: endTime } },
      select: { amount: true, createdAt: true },
    });
    raw = ledger.map((l) => ({ day: dayKey(l.createdAt), value: l.amount }));
  } else {
    // dau — شمارش کاربران یکتا در هر روز با groupBy روزانه
    const events = await db.appEvent.findMany({
      where: { createdAt: { gte: startTime, lte: endTime }, userId: { not: null } },
      select: { createdAt: true, userId: true },
    });
    const seen = new Map<string, Set<string>>();
    for (const event of events) {
      const key = dayKey(event.createdAt);
      const set = seen.get(key) ?? new Set<string>();
      set.add(event.userId as string);
      seen.set(key, set);
    }
    raw = [...seen.entries()].map(([day, set]) => ({ day, value: set.size }));
  }

  // تجمیع روزانه + پر کردن روزهای خالی با صفر
  const byDay = new Map<string, number>();
  for (const item of raw) {
    byDay.set(item.day, (byDay.get(item.day) ?? 0) + item.value);
  }

  const series = dayKeys.map((date) => ({ date, value: byDay.get(date) ?? 0 }));
  return NextResponse.json({ ok: true, metric, range, series });
}
