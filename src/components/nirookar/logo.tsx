import { cn } from "@/lib/utils";

/**
 * نشان لوگوی نیروکار — بیلد 009: لوگوی اختصاصی برند.
 * مونوگرام N (دو ستون سفید) با صاعقه انرژی فیروزه‌ای به‌جای خط مورب N،
 * روی گرادیان سرمه‌ای برند + جرقه کهربایی. یک منبع واحد با favicon.svg
 * و آیکون‌های اپ موبایل (assets/icon.svg).
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      role="img"
      aria-hidden="true"
      focusable="false"
      className={cn("size-11 shrink-0 drop-shadow-sm", className)}
    >
      <defs>
        <linearGradient id="nkLogoBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#183A5B" />
          <stop offset="0.55" stopColor="#0F2A43" />
          <stop offset="1" stopColor="#0A1C2E" />
        </linearGradient>
        <linearGradient id="nkLogoBolt" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2DD4BF" />
          <stop offset="1" stopColor="#0D9488" />
        </linearGradient>
        <radialGradient id="nkLogoGlow" cx="0.5" cy="0.42" r="0.62">
          <stop offset="0" stopColor="#14B8A6" stopOpacity="0.22" />
          <stop offset="1" stopColor="#14B8A6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#nkLogoBg)" />
      <rect width="64" height="64" rx="16" fill="url(#nkLogoGlow)" />
      <rect x="14" y="14" width="7.5" height="36" rx="3.75" fill="#FFFFFF" />
      <rect x="42.5" y="14" width="7.5" height="36" rx="3.75" fill="#FFFFFF" />
      <g transform="translate(31.75 31) rotate(-33.1) scale(1.18 2.22) translate(-12 -12)">
        <path d="M13 10V3L4 14h7v7l9-11h-7z" fill="url(#nkLogoBolt)" />
      </g>
      <path d="M53.5 6.5 L55 9.5 L58 11 L55 12.5 L53.5 15.5 L52 12.5 L49 11 L52 9.5 Z" fill="#F59E0B" />
    </svg>
  );
}

/** لوگوی کامل با نام و شعار برند */
export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="flex flex-col leading-tight">
        <span className="text-xl font-black text-brand-navy">نیروکار</span>
        <span className="text-[11px] font-medium text-slate-500">بازار خدمات فنی و نصب</span>
      </span>
    </span>
  );
}

/** لوگوی فشرده هدر — فقط نشان و نام «نیروکار»؛ طبق دستور مالک با shrink-0 در هدر باریک */
export function CompactLogo() {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <LogoMark className="size-9" />
      <span className="text-lg font-black text-brand-navy">نیروکار</span>
    </span>
  );
}
