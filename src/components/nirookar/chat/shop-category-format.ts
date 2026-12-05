/** فرمت لیست برچسب‌ها با «و» فارسی — کارت فروشگاه مکمل */
export function formatTradeLabelList(labels: readonly string[]): string {
  if (labels.length === 0) return "—";
  if (labels.length === 1) return `«${labels[0]}»`;
  return labels.map((label) => `«${label}»`).join("، ");
}
