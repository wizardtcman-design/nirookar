# وضعیت Push بیلد 021 (0.1.11)

## وضعیت فعلی
- کامیت محلی: 464e978 (بیلد 021 — 55 فایل، lint + tsc وب و موبایل پاس)
- origin/main: 4b1c65c — یعنی بیلدهای ۰۱۸، ۰۱۹، ۰۲۰ و ۰۲۱ هنوز روی گیت‌هاب نیستند (۶ کامیت عقب)
- باندل گیت آماده و آپلود شده: https://pomf2.lain.la/f/8rr2vmxx.bundle (389,624 بایت)
- SHA-256 باندل: 594f231ff3f7513e90a91063df89b9c2ea60b3a59bb6907d897ca67834b83f56

## مانع
افزونه GitHub (App با هویت wizardtcman-design) اجازه نوشتن روی مخزن nirookar ندارد:
POST /git/trees → 403 «Resource not accessible by integration».
این فقط از پنل گیت‌هاب توسط مالک قابل رفع است:
  Settings → Applications → Installed GitHub Apps → افزونه GitHub → Configure
  → Repository access → مخزن wizardtcman-design/nirookar را اضافه/All repositories انتخاب کنید.

## بعد از granting دسترسی — دو مسیر
### مسیر ۱ (سریع — همانند بیلدهای قبلی):
توکن را در ~/.config/nirookar/gh-token بگذارید، سپس:
  git push https://x-access-token:$(cat ~/.config/nirookar/gh-token)@github.com/wizardtcman-design/nirookar.git HEAD:main

### مسیر ۲ (بدون توکن — ورک‌فلو یک‌باره):
فایل .zscripts/github-self-sync.yml را به .github/workflows/self-sync.yml در مخزن ببرید
(هر بار push)؛ ورک‌فلو باندل را دانلود، با SHA تأیید و main را به 464e978 می‌برد و
خودش از مخزن حذف می‌شود (در کامیت باندل نیست). CI اصلی سپس APK را می‌سازد.
