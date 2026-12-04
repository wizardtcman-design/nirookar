# ──────────────────────────────────────────────────────────────────────
# نیروکار — تصویر Production (بیلد 014 — دستور مالک، بخش ۳)
#
# مسیر استقرار «Render.com / Railway + Docker + SQLite»:
#   - دیتابیس SQLite روی Volume پایدار نگهداری می‌شود (DATABASE_URL را
#     به مسیر داخل Volume اشاره دهید؛ مثال: file:/data/nirookar.db)
#   - روی Vercel از این تصویر استفاده نمی‌شود (SQLite پایدار نیست —
#     docs/DEPLOY.md مسیر Vercel + Postgres را توضیح می‌دهد)
#
# ساخت و اجرا:
#   docker build -t nirookar-web .
#   docker run -p 3000:3000 \
#     -e DATABASE_URL=file:/data/nirookar.db \
#     -e NODE_ENV=production \
#     -v nirookar-data:/data \
#     nirookar-web
# ──────────────────────────────────────────────────────────────────────

# ── مرحله ۱: نصب وابستگی‌ها ──
FROM node:20-alpine AS deps
WORKDIR /app

# فایل‌های قفل npm — نصب قابل بازتولید
COPY package.json package-lock.json ./
RUN npm ci

# ── مرحله ۲: ساخت Next.js (standalone) ──
FROM node:20-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# DATABASE_URL ساخت — Prisma برای generate به مقدار معتبر نیاز دارد
# (دیتابیس واقعی در زمان اجرا روی Volume سرویز خواهد شد)
ENV DATABASE_URL="file:/tmp/build-placeholder.db"
ENV NEXT_TELEMETRY_DISABLED=1

# تولید کلاینت Prisma + ساخت Next.js (خروجی standalone)
RUN npx prisma generate
# دیتابیس ساخت برای schema push در زمان اجرا آماده می‌شود؛ در build فقط کلاینت لازم است
RUN npm run build

# ── مرحله ۳: تصویر نهایی اجرا ──
FROM node:20-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# کاربر غیر-ریشه (اصول امنیتی)
RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs \
  && mkdir -p /data \
  && chown nextjs:nodejs /data

# خروجی standalone Next.js — فقط فایل‌های لازم برای اجرا
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Prisma Engine + Schema برای اجرای مهاجرت/push هنگام راه‌اندازی
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma

# اسکریپت راه‌اندازی: ساخت دیتابیس SQLite روی Volume (اگر نبود) و اجرای سرور
COPY --from=builder --chown=nextjs:nodejs docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh

USER nextjs
EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
