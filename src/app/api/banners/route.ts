import { NextResponse } from "next/server";
import { loadPlatformSettings } from "@/server/installer-view";
import { ensureSeed } from "@/server/seed";
import type { BannerItem } from "@shared/platform-settings";

/**
 * GET /api/banners — بنرهای فعال اسلایدشو — بیلد 020 (دستور مالک، بخش ۵).
 *
 * عمومی (بدون نشست)، فقط isActive=true و داخل بازه تاریخ (اگر ست شده باشد)،
 * مرتب با sortOrder صعودی. کش عمومی کوتاه — پس از تغییر پنل ادمین حداکثر ۶۰
 * ثانیه بعد روی همه کلاینت‌ها می‌آید.
 * اگر بنر فعالی نبود آرایه خالی برمی‌گردد — سکشن اسلایدشو در UI مخفی می‌شود.
 */

const CACHE_HEADER = "public, max-age=60, stale-while-revalidate=600";

export async function GET() {
  await ensureSeed();
  const settings = await loadPlatformSettings();

  const now = Date.now();
  const activeBanners: BannerItem[] = settings.banners
    .filter((banner) => {
      if (!banner.isActive) return false;
      if (banner.startDate && Number.isFinite(Date.parse(banner.startDate)) && Date.parse(banner.startDate) > now) return false;
      if (banner.endDate && Number.isFinite(Date.parse(banner.endDate)) && Date.parse(banner.endDate) < now) return false;
      return true;
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return NextResponse.json(
    {
      ok: true,
      banners: activeBanners.map((banner) => ({
        id: banner.id,
        title: banner.title,
        subtitle: banner.subtitle,
        imageUrl: banner.imageUrl,
        linkType: banner.linkType,
        linkTarget: banner.linkTarget,
      })),
    },
    { headers: { "Cache-Control": CACHE_HEADER } },
  );
}
