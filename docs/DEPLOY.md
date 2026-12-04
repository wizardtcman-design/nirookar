# استقرار نیروکار (Deployment) — بیلد 014

این راهنما دو مسیر استاندارد استقرار وب نیروکار را گام‌به‌گام توضیح می‌دهد.
هر دو مسیر از همین مخزن شروع می‌شوند و فقط تفاوت‌شان در «دیتابیس» و «محیط اجرا» است.

## انتخاب مسیر در یک نگاه

| | مسیر ۱: Vercel + Postgres | مسیر ۲: Render/Railway + Docker + SQLite |
|---|---|---|
| مناسب برای | انتشار عمومی سریع، مقیاس جهانی | کنترل کامل، هزینه کمتر، داده روی Volume |
| دیتابیس | Postgres (Supabase یا Neon) — **الزامی** | SQLite روی Volume پایدار |
| نکته مهم | ⚠️ **SQLite روی Vercel پایدار نیست** — فایل‌سیستم Vercel دائمی نیست و داده‌ها بین اجراها از بین می‌روند؛ بنابراین در Vercel حتماً باید `DATABASE_URL` به یک Postgres واقعی (Supabase/Neon) اشاره کند و Prisma Schema با `provider = "postgresql"` ساخته شود | SQLite به‌صورت فایل روی Volume نگه‌داری می‌شود و با ری‌استارت Container از بین نمی‌رود |

---

## مسیر ۱: Vercel + Postgres (Supabase / Neon)

### گام ۱ — ساخت دیتابیس Postgres
1. در [Supabase](https://supabase.com) یا [Neon](https://neon.tech) یک پروژه بسازید.
2. Connection String را کپی کنید (شکل `postgresql://user:pass@host/db?sslmode=require`).

### گام ۲ — تغییر Provider در Prisma
در `prisma/schema.prisma` خط datasource را به این شکل ویرایش کنید:

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

سپس Push اسکیما:

```bash
DATABASE_URL="postgresql://..." npx prisma db push
```

### گام ۳ — تنظیم متغیرهای محیطی در Vercel
در پنل Vercel (Settings → Environment Variables) این متغیرها را ست کنید:

| کلید | مقدار |
|---|---|
| `DATABASE_URL` | Connection String Postgres از گام ۱ |
| `SESSION_SECRET` | رشته تصادفی ۶۴ کاراکتری (`openssl rand -hex 32`) |
| `NIROOKAR_DEMO_MODE` | `false` (تولید) یا `true` (محیط آزمایشی) |
| `NEXT_PUBLIC_APP_URL` | آدرس نهایی سایت، مثلاً `https://nirookar.vercel.app` |

### گام ۴ — دیپلوی
1. مخزن را به Vercel وصل کنید (Import Project) — تنظیمات `vercel.json` آماده است و Framework به‌صورت خودکار «Next.js» تشخیص داده می‌شود.
2. Deploy بزنید. پس از دیپلوی، اولین درخواست، Seed اولیه (حساب‌های آزمایشی و فروشگاه‌های ویترین) را اجرا می‌کند.

### ⚠️ یادآوری مهم
- روی Vercel هرگز `DATABASE_URL=file:...` نگذارید — دیتابیس فایلِ SQLite در فایل‌سیستم موقت Vercel با هر اجرا پاک می‌شود و داده‌های کاربران از بین می‌رود.
- برای تغییر مسیر دیتابیس بعداً (مثلاً رفتن روی Postgres دیگر)، فقط `DATABASE_URL` را عوض کنید و `db push` بزنید.

---

## مسیر ۲: Render.com / Railway + Docker + SQLite (Volume پایدار)

### گام ۱ — ساخت Volume
- **Render:** در تنظیمات Web Service بخش «Disks» یک Disk بسازید و Mount Path را `/data` بگذارید.
- **Railway:** در سرویس یک Volume با Mount Path `/data` اضافه کنید.

### گام ۲ — تنظیم متغیرهای محیطی

| کلید | مقدار |
|---|---|
| `DATABASE_URL` | `file:/data/nirookar.db` (داخل Volume) |
| `NODE_ENV` | `production` |
| `SESSION_SECRET` | رشته تصادفی ۶۴ کاراکتری |
| `NIROOKAR_DEMO_MODE` | `false` (تولید) |

### گام ۳ — دیپلوی با Dockerfile
- **Render:** «New → Web Service» → مخزن را وصل کنید → Environment را «Docker» بگذارید. Render خودش `Dockerfile` ریشه را می‌سازد و اجرا می‌کند.
- **Railway:** «New Service → Deploy from Repo» — Railway Dockerfile را خودکار پیدا می‌کند.

`docker-entrypoint.sh` داخل تصویر، در اولین اجرا اسکیمای Prisma را روی دیتابیس Volume می‌سازد و سرور را روی پورت `PORT` بالا می‌آورد.

### گام ۴ — تست سلامت
بعد از دیپلوی، این آدرس باید پاسخ بدهد:

```
GET https://your-domain/api/health
→ { "ok": true, "version": "0.1.4", "build": "014", ... }
```

---

## اجرای محلی با Docker (تست استقرار)

```bash
docker build -t nirookar-web .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL=file:/data/nirookar.db \
  -e NODE_ENV=production \
  -v nirookar-data:/data \
  nirookar-web
```

سپس `http://localhost:3000/api/health` را باز کنید.

---

## متغیرهای محیطی کامل — `.env.example`

همه متغیرهای شناخته‌شده پروژه در `.env.example` مستند شده است:

| متغیر | مصرف |
|---|---|
| `DATABASE_URL` | اتصال دیتابیس (SQLite محلی / Postgres Vercel / Volume Docker) |
| `NEXT_PUBLIC_APP_URL` | آدرس عمومی اپ وب |
| `SESSION_SECRET` | کلید امضای نشست (تولید تصادفی) |
| `NIROOKAR_DEMO_MODE` | سوئیچ محیط آزمایشی سرور |
| `EXPO_PUBLIC_API_BASE_URL` | آدرس API داخل APK موبایل (در زمان build باندل می‌شود) |

## اپ موبایل و آدرس سرور

APK اندروید آدرس API را از این ترتیب می‌خواند:

1. **متغیر ساخت `EXPO_PUBLIC_API_BASE_URL`** — در GitHub Actions از Secret هم‌نام خوانده می‌شود (`.github/workflows/ci.yml`). اگر ست نشده باشد خالی می‌ماند.
2. **صفحه پنهان «تنظیمات توسعه‌دهنده»** — در اپ: «درباره ما» → نگه‌داشتن ۳ ثانیه روی شماره نسخه → وارد کردن آدرس سرور → «تست اتصال» (GET `/api/health`) → «ذخیره» (ذخیره در SecureStore). این آدرس همیشه بر متغیر ساخت اولویت دارد.

## چک‌لیست پس از استقرار

- [ ] `GET /api/health` پاسخ `{ ok: true }` می‌دهد
- [ ] ورود با حساب Seed (مثلاً `09120000010 / 123456`) کار می‌کند
- [ ] `NIROOKAR_DEMO_MODE=false` ست شده (برای تولید واقعی)
- [ ] پنل مدیریت با نقش `super_admin` باز می‌شود و Audit Log ثبت می‌گردد
- [ ] در مسیر Vercel: تایید کنید `DATABASE_URL` به Postgres اشاره می‌کند (نه فایل)
- [ ] در مسیر Docker: تایید کنید بعد از ری‌استارت Container، داده‌ها باقی مانده‌اند
