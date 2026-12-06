/**
 * هسته سرور گزارش‌های جامع — بیلد 025.
 * بازه، فیلتر شهر/نقش، خروجی CSV با UTF-8 BOM و سرستون فارسی و سقف سطر
 * از تنظیمات — همه مسیرها از همین helper استفاده می‌کنند تا خروجی یکسان باشد.
 */

import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { loadPlatformSettings } from "@/server/installer-view";
import {
  buildCsv,
  capExportRows,
  parseReportRange,
  rangeToSince,
  type ReportRange,
} from "@shared/report-core";

export interface ReportRequestContext {
  range: ReportRange;
  since: Date | null;
  until: Date;
  wantCsv: boolean;
  city: string | null;
  role: string | null;
  maxExportRows: number;
}

/** پارس پارامترهای گزارش — range، format، city، role */
export async function parseReportRequest(request: Request): Promise<ReportRequestContext> {
  const settings = await loadPlatformSettings();
  const url = new URL(request.url);
  const range = parseReportRange(url.searchParams.get("range"), settings.reports.defaultRange);
  const wantCsv = String(url.searchParams.get("format") ?? "").toLowerCase() === "csv";
  const city = url.searchParams.get("city")?.trim() || null;
  const role = url.searchParams.get("role")?.trim() || null;
  return {
    range,
    since: rangeToSince(range, new Date(), settings.reports.maxRangeDays),
    until: new Date(),
    wantCsv,
    city,
    role,
    maxExportRows: settings.reports.maxExportRows,
  };
}

/** پاسخ CSV — UTF-8 BOM داخل buildCsv؛ هدر دانلود با نام فایل فارسی */
export function csvResponse(filename: string, headers: readonly string[], rows: readonly (readonly unknown[])[], maxExportRows: number): NextResponse {
  const capped = capExportRows(rows, maxExportRows);
  const csv = buildCsv(headers, capped.rows);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Export-Truncated": capped.truncated ? "1" : "0",
    },
  }) as NextResponse;
}

/** فیلتر بازه سفارش‌ها — پایه کوئری‌های همه گزارش‌ها */
export function orderRangeWhere(ctx: ReportRequestContext): Record<string, unknown> {
  const where: Record<string, unknown> = {};
  if (ctx.since) where.createdAt = { gte: ctx.since };
  return where;
}

export interface ReportKpi {
  labelFa: string;
  value: number | string;
  format: "number" | "toman" | "percent";
}

/** فرمت کی‌پی‌آی برای CSV — مقدار آماده فارسی */
export function kpiValueForCsv(kpi: ReportKpi): string {
  if (kpi.format === "percent") return `${kpi.value}٪`;
  return String(kpi.value);
}
