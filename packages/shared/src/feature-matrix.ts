/**
 * ماتریس تطبیق امکانات (Feature Parity Matrix).
 *
 * هدف: هیچ قابلیتی در اپ موبایل یا وب «فراموش» نشود. برای هر قابلیت مشخص است
 * در کدام پلتفرم وجود دارد، در چه فازی ساخته می‌شود و به Backend نیاز دارد یا نه.
 * این ماتریس باید در پایان هر فاز به‌روزرسانی شود.
 *
 * همین داده در صفحه «وضعیت توسعه» وب نمایش داده می‌شود تا وضعیت پروژه همیشه
 * شفاف و قابل بررسی باشد.
 */

export type PlatformAvailability = "yes" | "no";
export type BuildStatus = "done" | "planned" | "backend";
export type MatrixPhase = "۱" | "۲" | "۳" | "آینده";

export interface FeatureMatrixRow {
  id: string;
  feature: string;
  /** وجود در اپ موبایل (Expo / React Native) */
  mobile: PlatformAvailability;
  /** وجود در وب‌سایت (Next.js) */
  web: PlatformAvailability;
  phase: MatrixPhase;
  status: BuildStatus;
  needsBackend: boolean;
  note?: string;
}

export const FEATURE_MATRIX: readonly FeatureMatrixRow[] = [
  {
    id: "home-entries",
    feature: "صفحه آغازین — دروازه انتخاب نقش‌ها (مشتری / نصاب / فروشگاه) + دروازه اتاق فرمان",
    mobile: "yes",
    web: "yes",
    phase: "۱",
    status: "done",
    needsBackend: false,
    note: "بیلد 009 (دستور مالک): خانه پاکسازی شد — فقط کارت‌های ورود نقش‌ها و دروازه «پنل مدیریت (اتاق فرمان)»؛ هیچ ویترین یا بنری در خانه نیست",
  },
  {
    id: "login-forms",
    feature: "فرم‌های ورود سه نقش + اعتبارسنجی اولیه",
    mobile: "yes",
    web: "yes",
    phase: "۱",
    status: "done",
    needsBackend: false,
  },
  {
    id: "navigation",
    feature: "ناوبری واقعی بین صفحات (پشتیبانی از بازگشت)",
    mobile: "yes",
    web: "yes",
    phase: "۱",
    status: "done",
    needsBackend: false,
  },
  {
    id: "guide-about",
    feature: "صفحات راهنما و درباره ما با محتوای صادقانه",
    mobile: "yes",
    web: "yes",
    phase: "۱",
    status: "done",
    needsBackend: false,
  },
  {
    id: "responsive",
    feature: "طراحی واکنش‌گرا (موبایل / تبلت / دسکتاپ) — هیچ دکمه‌ای در موبایل مخفی نیست",
    mobile: "yes",
    web: "yes",
    phase: "۱",
    status: "done",
    needsBackend: false,
    note: "0.1.3: جراحی کامل موبایل ۳۶۰ تا ۴۳۰px — نوار پایین ۴ تب (خانه/راهنما/وضعیت/درباره ما)، هدر دونقطه‌ای ادمین، چیپ وضعیت زیر اطلاعات پنل‌ها؛ همه دکمه‌ها و لینک‌ها قابل دسترس",
  },
  {
    id: "vazirmatn-font",
    feature: "فونت سراسری وزیرمتن (Vazirmatn) با وزن‌های متغیر و اعداد خوانا",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.3: next/font سلف‌هاست (subset عربی + لاتین، وزن ۱۰۰ تا ۹۰۰) روی همه صفحات وب، پنل‌های کاربری و پنل مدیریت؛ اپ موبایل در گام اتصال به API",
  },
  {
    id: "multi-role-uniqueness",
    feature: "یکتایی کد ملی/موبایل به‌ازای هر نقش (چندنقشی) + ورود نقش‌آگاه",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.3: قفل ترکیبی (nationalId, role) و (phone, role) در دیتابیس؛ هشدار ادمین فقط برای تکرار در همان نقش؛ ورود با رمز/OTP اولویت نقش فرم را اعمال می‌کند",
  },
  {
    id: "seed-password",
    feature: "رمز پیش‌فرض ۱۲۳۴۵۶ برای حساب‌های Seed و مدیران Sandbox",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.3: با خاموش بودن otpEnabled بدون تغییر تنظیمات می‌توان با موبایل + رمز ۱۲۳۴۵۶ وارد شد (وب و پنل ادمین)",
  },
  {
    id: "admin-structure",
    feature: "ساختار، طراحی اولیه و مسیرهای پنل مدیریت + RBAC",
    mobile: "no",
    web: "yes",
    phase: "۱",
    status: "done",
    needsBackend: true,
    note: "طبق معماری، پنل مدیریت وب مستقل است و داخل اپ عمومی قرار نمی‌گیرد",
  },
  {
    id: "dev-status",
    feature: "صفحه وضعیت توسعه و ماتریس امکانات (شفافیت)",
    mobile: "no",
    web: "yes",
    phase: "۱",
    status: "done",
    needsBackend: false,
    note: "صفحه اطلاع‌رسانی است؛ در اپ عمومی جایی ندارد",
  },
  {
    id: "auth-real",
    feature: "ورود دوحالته (رمز عبور پیش‌فرض / OTP با سوئیچ ادمین) + احراز هویت واقعی سمت سرور",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.2: سوئیچ otpEnabled (پیش‌فرض خاموش) — ورود با موبایل + رمز (scrypt سمت سرور)؛ روشن کردن آن جریان کد تأیید (الان Sandbox) را برمی‌گرداند — اپ موبایل: گام بعدی فاز ۲",
  },
  {
    id: "registration",
    feature: "ثبت‌نام اولیه سه نقش (موبایل + کد ملی یکتا + نام + رمز عبور + فیلد اختصاصی نقش)",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.2: ثبت‌نام مینیمال و ورود بلافاصله به پنل شخصی؛ وضعیت اولیه نصاب/فروشگاه INCOMPLETE — کد ملی برای همه نقش‌ها الزامی و یکتا است",
  },
  {
    id: "profile-verification",
    feature: "کارت «تکمیل احراز هویت و مدارک» در پنل شخصی نصاب/فروشگاه",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.2: کد پستی ۱۰ رقمی (استاندارد ایران: پنج رقم اول بدون ۰ و ۲) + آدرس + شبا + عکس پروفایل/کارت ملی — ارسال/ویرایش تا ACTIVE؛ پس از ارسال PENDING_VERIFICATION",
  },
  {
    id: "personal-panels",
    feature: "پنل شخصی سه نقش (#/panel/...) با ورود بلافاصله پس از ثبت‌نام/ورود",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.2: نصاب/فروشگاه: کارت مدارک + خلاصه پرونده؛ مشتری: حساب + اعلام صادقانه گام بعدی",
  },
  {
    id: "postal-code",
    feature: "اعتبارسنجی کد پستی ایران (۱۰ رقم، پنج رقم اول بدون ۰ و ۲)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "در packages/shared مشترک — فرم پنل شخصی و سرور یکی است",
  },
  {
    id: "national-id",
    feature: "صحت‌سنجی ریاضی کد ملی + جلوگیری از ثبت تکراری (به‌ازای هر نقش)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "الگوریتم در packages/shared مشترک است؛ تکراری بودن در همان نقش سمت سرور + هشدار به ادمین (Audit Log) — نقش‌های دیگر آزادند (0.1.3)",
  },
  {
    id: "admin-ops",
    feature: "پنل مدیریت متصل به داده واقعی + تأیید قرارداد و سفته نصاب",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "نصاب‌ها/فروشگاه‌ها/کاربران/داشبورد/Audit زنده از دیتابیس؛ سفارش‌ها و مالی هنوز نمایشی (برچسب‌دار)",
  },
  {
    id: "platform-settings",
    feature: "تنظیمات پویا (PlatformSettings) — قانون صفر درصد هاردکد",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "کمیسیون، سهم معرف، غرفه، بیعانه، گارانتی، زمان‌بندی‌ها، BNPL و شهرها از پنل قابل ویرایش زنده است",
  },
  {
    id: "showcase-leaderboard",
    feature: "ویترین نصاب‌ها + جدول رقابت ستاره‌ای + فیلتر تخصص‌ها (داخل پنل مشتری)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.4: در بیلد 011 در خانه بود؛ طبق دستور مالک در بیلد 009 به داخل پنل مشتری منتقل شد تا خانه فقط دروازه ورود باشد — رتبه‌بندی بر اساس امتیاز و کار موفق، نشان سفته و برچسب فروشگاه منتخب",
  },
  {
    id: "installer-public-profile",
    feature: "پروفایل عمومی نصاب با قفل ضد تبانی + نمونه‌کار و نظرات",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.4 (بیلد 011): شماره تماس و آدرس فقط پس از ثبت سفارش و پرداخت امانی باز می‌شود؛ دکمه انتخاب نصاب و افزودن به منتخب‌ها",
  },
  {
    id: "customer-panel-dashboard",
    feature: "پنل مشتری تب‌بندی‌شده: ویترین و انتخاب نصاب، منتخب‌های من، سفارش‌ها و کیف پول، پروفایل",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "0.1.4 (بیلد 009): همه امکانات ویترین با تب‌بندی داخل پنل مشتری؛ منتخب‌ها و کیف پول در وب متصل به دیتابیس؛ موبایل تا اتصال API حالت نمایشی صادقانه دارد",
  },
  {
    id: "trades-registry",
    feature: "رجیستری کامل مشاغل ساختمانی — شغل اصلی + تا ۲ شغل فرعی (Dropdown پویا از رجیستری)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "بیلد 013: ۴ شغل فعال + ۲۶ «🔒 به‌زودی» — فعال‌سازی شغل جدید بدون تغییر کد در فرم‌ها و ویترین اعمال می‌شود",
  },
  {
    id: "membership-duration",
    feature: "روزشمار عضویت با تاریخ شمسی + عبارت پویای «عضو نیروکار از ... روز پیش»",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "بیلد 013: الگوریتم جلالی مشترک — نمایش در ویترین، پنل نصاب و پنل ادمین",
  },
  {
    id: "trust-score",
    feature: "موتور شاخص‌های اعتبار و ستاره (خوش‌قولی/رضایت/کیفیت با وزن‌های ادمین)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "بیلد 013: calculateInstallerRating مشترک — وزن‌ها و آستانه‌ها از PlatformSettings؛ ویرایش زنده از پنل ادمین → تنظیمات → مدل رتبه‌بندی",
  },
  {
    id: "portfolio-management",
    feature: "مدیریت نمونه‌کار نصاب با فشرده‌ساز تضمینی ۲۰۰KB + گالری در پروفایل عمومی",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "بیلد 013: وب با Canvas و موبایل با expo-image-manipulator — بیلد 014: ذخیره موبایل هم واقعی شد (POST/DELETE /api/installer/portfolio با Bearer)؛ حداکثر تعداد از تنظیمات ادمین",
  },
  {
    id: "shop-affiliation",
    feature: "درخواست اتصال نصاب به فروشگاه + تأیید ادمین یا خود فروشگاه + برچسب «نصاب منتخب فروشگاه»",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "بیلد 013: مدل AffiliationRequest + بخش ادمین + Audit Log — بیلد 014: فروشگاه هم تأیید/رد می‌کند (GET/POST /api/shop/affiliation-requests/[id]/approve|reject) در وب و موبایل؛ تصمیم‌گیری مشترک (src/server/affiliation.ts)",
  },
  {
    id: "orders",
    feature: "ثبت سفارش خدمت با سه روش قیمت‌گذاری (ماشین‌حساب هوشمند / بازدید تصویری رایگان / بازدید حضوری با بیعانه)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 015 (گام ۵): موتور سفارش واقعی روی دیتابیس + قیمت لحظه‌ای از تنظیمات ادمین (صفر هاردکد) + فشرده‌ساز ۲۰۰KB و ویدئوی ۱۵ ثانیه‌ای + snapshot کمیسیون لحظه ثبت + قفل بیعانه حضوری؛ پرداخت واقعی امانی در بیلد 016",
  },
  {
    id: "order-tracking",
    feature: "سفارش‌های من مشتری: تب فعال/تاریخی + کارت سفارش + جزئیات با تایم‌لاین وضعیت (Append-Only) + لغو تا قبل از پذیرش",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 015: تاریخچه وضعیت در جدول Append-Only OrderEvent ثبت می‌شود (وضعیت قبلی/جدید، شخص، زمان) و در جزئیات سفارش مشتری و ادمین نمایش داده می‌شود؛ لغو فقط تا قبل از INSTALLER_ACCEPTED ممکن است",
  },
  {
    id: "installer-orders-inbox",
    feature: "کارتابل پایه نصاب: لیست سفارش‌های در انتظار پذیرش (اختصاصی + عمومی همان شغل) + قبول/رد + قفل آدرس و شماره تماس",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 015: قبول → INSTALLER_ACCEPTED؛ قفل صادقانه «🔒 پس از پرداخت امانی باز می‌شود» (اعمال سمت سرور هم)؛ بیلد 016: پذیرش مستقیم با انتخاب شیفت الزامی از تقویم ظرفیت — بدون شیفت آزاد پیام هدایت به تقویم",
  },
  {
    id: "orders-admin",
    feature: "پنل ادمین سفارش‌ها: لیست همه سفارش‌ها با فیلتر (وضعیت، شغل، روش قیمت‌گذاری، بازه تاریخ) + شمارنده‌های داشبورد",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 015: همه داده‌ها از دیتابیس واقعی؛ ادمین آدرس را بدون قفل می‌بیند + تنظیمات «مدل قیمت‌گذاری و BNPL» در تب تنظیمات",
  },
  {
    id: "bnpl-display",
    feature: "نمایش خرید اقساطی BNPL: toggle «۴ قسط بدون چک و ضامن» در تأیید سفارش + برچسب «💳 اقساطی» روی کارت سفارش مشتری و نصاب",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 015: فقط bnplRequested=true ثبت می‌شود؛ واجد شرط فقط وقتی bnpl.enabled و مبلغ تخمینی بین min/max تنظیمات باشد (تسویه واقعی در گام ۹ با اتصال تارا/اسنپ‌پی/دیجی‌پی)",
  },
  {
    id: "escrow-payment",
    feature: "پرداخت امانی (Escrow + سندباکس) و باز شدن قفل آدرس/شماره پس از پرداخت",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 017 (گام ۷): لایه انتزاعی درگاه (سندباکس کامل + stub زارین‌پال/آیدی‌پی/نکست‌پی با پیام «درگاه پیکربندی نشده») + EscrowHold با Snapshot کمیسیون لحظه پرداخت + باز شدن آدرس/شماره تماس طرفین فقط با HELD|RELEASED (helper مشترک maskOrderContact — اعمال سرور) + دکمه تماس/مسیریابی/کپی آدرس در وب و موبایل",
  },
  {
    id: "photos-before-after",
    feature: "عکس قبل/بعد با فشرده‌ساز ۲۰۰KB + گالری مقایسه‌ای",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 017: بدون عکس قبل، ورود به «در حال انجام» با ۴۲۲ رد می‌شود؛ بدون عکس بعد، تحویل با ۴۲۲؛ حداقل تعداد از escrow.photoRequirements تنظیمات؛ گالری مقایسه‌ای با تایم‌استمپ در جزئیات سفارش مشتری",
  },
  {
    id: "approval-timer",
    feature: "تایمر ۲۴ ساعته تأیید خودکار (computed-on-read بدون cron)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 017: مهلت از escrow.approvalWindowHours تنظیمات؛ checkAndAutoApprove در هر خواندن سفارش؛ اعتراض OPEN تایمر را متوقف می‌کند؛ شمارش معکوس زنده «⏳ تأیید خودکار در ۲۳:۱۵:۴۲» در وب و موبایل",
  },
  {
    id: "supplementary-invoice",
    feature: "فاکتور متمم در محل با پرداخت مابه‌التفاوت",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 017: سقف فعال per سفارش از escrow.maxSupplementaryInvoices؛ دلیل ۱۰-۵۰۰ کاراکتر + عکس شاهد ۲۰۰KB اختیاری؛ تأیید مشتری → پرداخت SUPPLEMENTARY + EscrowHold.amountCaptured += amount؛ رد → «نیاز به داوری» بیلد 020",
  },
  {
    id: "warranty-certificate",
    feature: "گواهی گارانتی با سریال یکتا + صفحه عمومی /#/warranty/[serial]",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 017: صدور پس از RELEASED اگر warranty.enabled و مدت شغل > ۰ (perTradeMonths از تنظیمات)؛ سریال {serialPrefix}-{YYYY}-{5رقم}؛ گواهی عمومی بدون لاگین با تاریخ شمسی + لینک کپی‌شدنی",
  },
  {
    id: "wallet-view",
    feature: "کیف پول مشاهده‌ای نصاب + دفتر تراکنش Append-Only + تاریخچه پرداخت مشتری",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 017: سه کارت (قابل برداشت/در انتظار تأیید/درآمد کل) + WalletLedger با تایم‌استمپ شمسی؛ «تسویه شبا» رزرو صادقانه 🚧 بیلد 019؛ کیف پول مشتری: مبلغ بازگشتی + تاریخچه پرداخت سندباکس",
  },
  {
    id: "in-app-notifications",
    feature: "اعلان درون‌برنامه‌ای با زنگ شمارش‌دار (وب و موبایل)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 017: جدول Notification با انواع ESCROW_HELD/PHOTOS_*/AUTO_APPROVED/SUPPLEMENTARY_*/WARRANTY_ISSUED/... — بدون SMS (بیلد 019)؛ فهرست با فیلتر و علامت‌گذاری خوانده‌شده",
  },
  {
    id: "two-hour-rule",
    feature: "قانون ۲ ساعته اولویت فروشگاه + رقابت شفاف (سفارش فروشگاه‌محور ۲ ساعت اول فقط برای نصاب‌های منتخب، سپس آزاد برای شهر)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 016: پنجره shopPriorityMinutes از تنظیمات ادمین (پیش‌فرض ۱۲۰ دقیقه)؛ آزادسازی خودکار CITY_WIDE computed-at-read با رویداد Append-Only PRIORITY_EXPIRED (بدون cron)؛ Badge 🎯 اولویت فروشگاه برای نصاب وابسته و 🌐 سفارش آزادشده برای بقیه + فیلتر مخصوص فروشگاه من در کارتابل + خط راهنمای پنل مشتری",
  },
  {
    id: "installer-availability-calendar",
    feature: "تقویم ظرفیت خالی نصاب: شیفت سریع صبح/عصر/شب با یک کلیک + شیفت دلخواه + ویرایش/مسدود/حذف (حذف شیفت BOOKED ممنوع)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 016: مدل AvailabilitySlot با یکتایی (نصاب، تاریخ، ساعت شروع)؛ سقف‌ها (شیفت در روز/مدت شیفت/روزهای آینده) همه از تنظیمات ادمین + نمای هفتگی شنبه تا جمعه + ادمین تقویم هر نصاب را فقط-خواندنی می‌بیند با آمار «X نصاب این هفته شیفت دارند، Y بدون شیفت»",
  },
  {
    id: "price-proposal",
    feature: "پیشنهاد قیمت جایگزین (Counter-Offer) برای بازدید تصویری + رقابت شفاف مشتری بین پیشنهادها",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 016: مدل PriceProposal (یک پیشنهاد فعال از هر نصاب؛ سقف maxActivePerOrder و مهلت validityHours از تنظیمات)؛ ارسال پیشنهاد با شیفت آزاد الزامی (شیفت hold می‌شود و در پذیرش BOOKED می‌شود) + پیام معرفی با پلیس ضد تبانی (شماره تلفن/آیدی شبکه‌های اجتماعی ممنوع) + پس گرفتن تا انتخاب مشتری + کارت پیشنهاد مشتری با ستاره/روزشمار عضویت/خوش‌قولی/رضایت/کیفیت و برچسب «نصاب منتخب فروشگاه» + پذیرش → INSTALLER_ACCEPTED و رد بقیه پیشنهادها (رویدادهای PROPOSAL_* در تایم‌لاین)؛ ضد قیمت‌شکنی minAmountSpreadPercent از تنظیمات",
  },
  {
    id: "secure-chat",
    feature: "چت امن با پلیس سانسور شماره و آیدی — گفتگوهای من سه نقش + آزادسازی با پرداخت امانی",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد 018 (گام ۸): موتور سانسور مشترک censor.ts (شماره ایران همه ارقام + جداکننده + نوشتار حرف‌به‌حرف + آیدی تلگرام/واتساپ/اینستاگرام/ایتا/روبیکا + ایمیل + آدرس فیزیکی) — متن پس از سانسور ذخیره می‌شود و متن اصلی هرگز برای طرف مقابل نمی‌ماند؛ thread.unlockedAt با امانی HELD/RELEASED (unlockOnEscrow از تنظیمات) + polling پویا + عکس ۲۰۰KB + اعلان CHAT_MESSAGE + پنل ادمین «پیام‌های سانسور شده»",
  },
  {
    id: "shop-products",
    feature: "مدیریت محصولات و خدمات فروشگاه‌ها",
    mobile: "no",
    web: "no",
    phase: "۲",
    status: "backend",
    needsBackend: true,
    note: "بیلد 014: تب «محصولات فروشگاه» با رزرو صادقانه «🚧 در گام ۹ (غرفه محصولات + لینک معرف ۳۰ روزه) فعال می‌شود» در وب و موبایل",
  },
  {
    id: "notifications",
    feature: "اعلان‌ها (درون‌اپ و پیامک)",
    mobile: "no",
    web: "no",
    phase: "۲",
    status: "backend",
    needsBackend: true,
  },
  {
    id: "ratings",
    feature: "امتیازدهی و نظرات",
    mobile: "no",
    web: "no",
    phase: "۳",
    status: "planned",
    needsBackend: true,
  },
  {
    id: "chat-archived",
    feature: "گفتگوی مشتری / نصاب / فروشگاه + پلیس خودکار شماره و آیدی",
    mobile: "yes",
    web: "yes",
    phase: "۳",
    status: "done",
    needsBackend: true,
    note: "بیلد 018 — در فاز ۲ کامل شد؛ این ردیف برای هم‌ترازی ردیف‌های فاز ۳ حفظ شده است",
  },
  {
    id: "search-fts5",
    feature: "جستجوی هوشمند FTS5 (SQLite Full-Text Search) با نرمال‌سازی فارسی",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۱۹ (دستور مالک): دو جدول مجازی installer_search / shop_search با unicode61 remove_diacritics 2 + تابع مشترک normalizeForSearch (ی/ك عربی، ارقام فارسی، نیم‌فاصله) روی کوئری و درج + تطابق پیشوندی با bm25 + ایندکس‌سازی خودکار در راه‌اندازی سرور و endpointهای پروفایل + بازسازی دستی ادمین",
  },
  {
    id: "unified-search",
    feature: "صفحه «کشف و جستجو» مشتری — جستجوی یکپارچه نصاب و فروشگاه با فیلتر و مرتب‌سازی",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۱۹: تب اول پنل مشتری (وب و موبایل) — نوار سه‌دکمه (همه/نصاب‌ها/فروشگاه‌ها) + چیپ دسته‌ها از رجیستری‌های مشترک + مرتب‌سازی (پیشنهاد نیروکار/امتیاز/نصب موفق/جدیدترین/دارای نشان ضمانت) + حالت برگزیده بدون کوئری + empty state با پیشنهاد «شاید منظورتان این بود؟»",
  },
  {
    id: "shop-categories-discovery",
    feature: "دسته‌بندی مشاغل و فروشگاه‌ها در صفحه کشف (چیپ‌های پویا از رجیستری)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: false,
    note: "بیلد ۰۱۹: چیپ‌های شغل از TRADES_REGISTRY (۵ شغل فعال) و دسته فروشگاه از SHOP_CATEGORIES_REGISTRY (۱۷ دسته) — هیچ لیستی در UI هاردکد نیست",
  },
  {
    id: "shop-public-profile",
    feature: "پروفایل عمومی فروشگاه (نسخه سبک) — بدون هیچ داده تماسی",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۱۹: GET /api/shops/[id] عمومی (فقط نام/بیو/لوگو/دسته/روزشمار/نصاب‌های وابسته) + بخش محصولات با بنر صادقانه 🚧 بیلد ۰۲۰ + باکس قفل تماس و دکمه چت (اتصال به چت بیلد ۰۱۸)",
  },
  {
    id: "complement-suggestions",
    feature: "پیشنهاد «فروشگاه‌های مکمل این خدمت» در صفحه کشف + فروشگاه‌های مرتبط در پروفایل",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۱۹: GET /api/search/recommendations از تابع مشترک getComplementShops(tradeCode) بیلد ۰۱۸ + فروشگاه‌های واقعی همان دسته + فروشگاه‌های مرتبط در پروفایل فروشگاه",
  },
  {
    id: "vanetbar",
    feature: "وانت بار (خدمت حمل دکوراسیون) — کارت ویژه خانه + ماشین‌حساب پایه + هر کیلومتر",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۱۸ (دستور مالک): فعال‌سازی شغل pickup_truck_driver در رجیستری + کارت ویژه «🚚 وانت بار دارم» در بخش سرویس‌ها وب و موبایل + فرمول perKm (قیمت پایه شروع + perKmPrice×کیلومتر + extras ثابت: طبقه/پله، کمک‌کار، زمان شب، بار حجیم) از تنظیمات + فیلدهای تخصصی پروفایل راننده (خودرو/ظرفیت/کمک‌کار) + شعاع پوشش از تنظیمات",
  },
  {
    id: "shop-complement-registry",
    feature: "رجیستری جامع «فروشگاه مکمل هر شغل» — ۱۷ دسته + نگاشت شغل→فروشگاه",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۱۸: SHOP_CATEGORIES_REGISTRY + trade-to-shop-map.ts با تابع مشترک getComplementShops(tradeCode) (پایه بیلد ۰۱۹) + ShopProfile.categoryCode اجباری در ثبت‌نام و قابل ویرایش در پنل + API عمومی کش‌شده /api/shop-categories + کارت «فروشگاه‌های مکمل کسب‌وکار شما» در پنل فروشگاه وب و موبایل",
  },
  {
    /* بیلد 020 — ردیف‌های جدید سرچ یکپارچه سه‌ستونی */
    id: "blended-search",
    feature: "سرچ یکپارچه سه‌ستونی — آگهی‌ها + نصاب‌ها + فروشگاه‌ها با رتبه‌بندی ترکیبی (blending)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۲۰ (دستور مالک): GET /api/search با type=posts/blended + ایندکس FTS5 سوم customer_post_search + نرمال‌سازی bm25 به ۰..۱ × وزن گروه از settings.search.blendingWeights + تب‌های شمارش‌دار نتایج (همه گروه‌ها/آگهی‌ها/نصاب‌ها/فروشگاه‌ها) + sort جدید «بودجه بالاتر»",
  },
  {
    id: "customer-posts",
    feature: "آگهی مشتری با تگ (CustomerPost) — عنوان/توضیح/تگ رجیستری/بودجه/عکس/شهر + گفتگو",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۲۰ (دستور مالک): مدل CustomerPost با تگ‌های TRADES_REGISTRY/SHOP_CATEGORIES_REGISTRY (حداکثر ۵) + عکس فشرده ۲۰۰KB (حداکثر ۵ از تنظیمات) + CRUD کامل فقط مالک + FTS5 sync + POST /[id]/chat متصل به چت امن ۰۱۸ + اعلام آمادگی (AuditLog POST_READY_DECLARED) + سقف maxActivePerCustomer از تنظیمات",
  },
  {
    id: "banner-slideshow",
    feature: "اسلایدشو تبلیغات — بنرهای پویا از PlatformSettings با auto-play و کلیک هوشمند",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۲۰ (دستور مالک): PlatformSettings.banners (حداکثر ۱۰) + GET /api/banners عمومی کش‌شده با فیلتر بازه تاریخ + CRUD کامل ادمین (ترتیب با فلش/فعال‌سازی/حذف/ویرایش + عکس فشرده ۲۰۰KB) + auto-play ۵ ثانیه با مکث hover (وب) و snap موبایل + کلیک SHOP/INSTALLER/POST/EXTERNAL با تأیید + سکشن مخفی بدون بنر فعال",
  },
  {
    id: "rich-customer-home",
    feature: "خانه Rich مشتری — Hero گرادیان + اسلایدشو + chips + سکشن‌های افقی + کارت وانت بار",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "بیلد ۰۲۰ (دستور مالک): GET /api/customer/home با یک درخواست + هدر گرادیان سرمه‌ای-فیروزه‌ای با سلام اختصاصی و موج SVG + کارت مستقل وانت بار (گرادیان نارنجی-کهربایی، قبل از سکشن فروشگاه‌ها — رفع پنهان‌بودن) + سکشن‌های برترین نصاب‌ها/فروشگاه‌های منتخب/آگهی‌ها با snap و اسکلتون shimmer + همه سکشن‌ها با سوئیچ ادمین",
  },
  {
    id: "auto-stats",
    feature: "آمار خودکار عملکرد (Telemetry + KPI + نمودار + DAU/WAU/MAU)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "✅ بیلد ۰۲۱: زیرساخت Telemetry (AppEvent append-only + DeviceInstall یکتا) با ۱۶ نوع رویداد استاندارد + POST /api/telemetry/event و batch (rate-limit ۶۰/دقیقه) + صف موبایل AsyncStorage flush هر ۳۰ ثانیه + SCREEN_VIEW خودکار دو پلتفرم + API آمار (overview با بازه today/7d/30d/90d/all و timeseries) + داشبورد بازطراحی‌شده وب (KPI با growth + recharts + جدول رویدادها + auto-refresh) + داشبورد موبایل تک‌ستونه با نمودار ستونی سبک View خالص + backfill تاریخی + پاک‌سازی خودکار retentionDays",
  },
  {
    id: "group-notifications",
    feature: "ارسال اعلان گروهی دستی ادمین به گروه‌های هدف (Broadcast)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "✅ بیلد ۰۲۱: مدل BroadcastNotification با مخاطب ALL/ROLE/CITY/TRADE/SHOP_CATEGORY/CUSTOM + ارسال فوری/زمان‌دار با lazy cron در GET /api/notifications (بدون cron خارجی) + estimate-audience پیش‌نمایش زنده + آمار openedCount/clickedCount + فرم چندمرحله‌ای وب ۴ مرحله + موبایل هم‌ساخت + توسعه Notification با broadcastId/imageUrl/linkType/linkTarget + اعلان خودکار NEW_CUSTOMER_POST به اعضای هم‌تگ آگهی از بیلد ۰۲۰",
  },
  {
    id: "central-users",
    feature: "مدیریت متمرکز کاربران (فیلتر، عملیات گروهی، پروفایل کامل، رمز/مسدود/حذف نرم)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "✅ بیلد ۰۲۱: GET /api/admin/users با جستجو/فیلتر نقش/وضعیت/شهر/سفته/تست + صفحه‌بندی + GET/PATCH /api/admin/users/[id] با فعالیت کامل (سفارش/آگهی/نمونه‌کار/چت/کیف پول/امانی/Audit) + reset-password (پیش‌فرض 123456) + block/unblock با دلیل اجباری + حذف نرم User.deletedAt فقط مدیر ارشد + bulk actions + خروجی CSV — جدول وب و کارت‌های موبایل هم‌ساخت",
  },
  {
    id: "csv-export",
    feature: "خروجی CSV (کاربران + گزارش اعلان‌ها)",
    mobile: "no",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "✅ بیلد ۰۲۱: /api/admin/users/export و /api/admin/broadcasts/export با BOM UTF-8 سازگار اکسل فارسی — خروجی CSV در موبایل به پنل وب واگذار شده (صادقانه در HonestNotice توضیح داده می‌شود)",
  },
  {
    id: "shop-products-cart",
    feature: "پنل فروشگاه باسلامی — محصولات + مدیریت موجودی (فشرده‌ساز ۲۰۰KB) + تخفیف (خودکار و کوپن) + سبد خرید و چک‌اوت مشتری + سفارش محصول با پرداخت امانی Sandbox + ویترین عمومی + مدیریت سفارش فروشگاه",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "✅ بیلد 022 (نسخه 0.1.12): بازار کامل با پنل فروشگاه، موتور تخفیف «بهترین تخفیف — بدون جمع»، سبد گروه‌بندی فروشگاه، چک‌اوت امانی سندباکس، ویترین عمومی با FTS5 و تایم‌لاین ارسال با شماره پیگیری — داوری مرجوعی 🚧 بیلد 024 و درگاه واقعی 🚧 بیلد 023",
  },
  {
    id: "unified-wallet",
    feature: "کیف پول یکپارچه هر ۳ نقش (مشتری، نصاب، فروشگاه) + تسویه شبا + لینک معرف ۳۰ روزه + داشبورد مالی ادمین",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "✅ بیلد 023 (نسخه 0.1.13): مدل Wallet یکپارچه با یونیک (userId, role) + مهاجرت یک‌بارمصرف از CustomerWallet/InstallerWallet (backup نگه‌داری می‌شود) + WalletLedger با walletId/direction/۱۷ نوع ردیف + ثبت شبا Mod-97 با تأیید ادمین + درخواست تسویه با قفل مبلغ و تصمیم ادمین (تأیید/رد با دلیل/mark-sent با bankRefId) + لینک معرف /r/{code} با کوکی ۳۰ روزه، انتساب در ثبت‌نام و واریز سهم ۵٪ از کمیسیون هنگام آزادسازی امانی + QR معرف + داشبورد مالی ادمین با ۶ تب و KPI واقعی + پنل کیف پول در وب و موبایل هر ۳ نقش — همه آستانه‌ها از تنظیمات پویا",
  },
  {
    id: "shop-inventory",
    feature: "انبار اختیاری فروشگاه + همگام‌سازی ویترین (کاردکس فقط-افزودنی، رزرو ضد فروش بیش از موجودی، reconcile ادمین)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "✅ بیلد 024 (نسخه 0.1.14): قانون طلایی — ویترین/سبد/تخفیف/پرداخت امانی/سفارش‌ها برای همه فروشگاه‌ها یکسان؛ انبار ابزار اختیاری پشت‌صحنه. InventoryItem (کش onHand/reserved؛ available = max(0, onHand−reserved)) + InventoryMovement فقط-افزودنی (۷ نوع، بدون ویرایش/حذف) + StockReservation با انقضا lazy sweep + مهاجرت idempotent از stock بیلد 022 با MIGRATION_BASELINE + helper مشترک getProductAvailability در هسته مشترک (وب و موبایل فقط از همین) + تنظیمات shopInventory ۱۴ کلیدی صفر-هاردکد + APIهای فروشگاه/ادمین + commit در HELD و release در ناموفق/لغو/انقضا + restock در لغو/مرجوعی + reconcile + اعلان LOW_STOCK با throttle/OUT_OF_STOCK/STOCK_RESTORED + پنل فروشگاه ویترین|انبار|کاردکس با lazy-load در موبایل — فیلد قدیمی stock فقط برای مهاجرت",
  },
  {
    id: "arbitration-rating",
    feature: "داوری و امتیازدهی عملیاتی (امتیازدهی چندمعیاره + شکایات و داوری کامل + اقدام مالی)",
    mobile: "yes",
    web: "yes",
    phase: "۲",
    status: "done",
    needsBackend: true,
    note: "✅ بیلد 025 (نسخه 0.1.15 — نسخه آزمایشی): امتیازدهی چندمعیاره — رجیستری معیارها در هسته مشترک (نصاب/فروشگاه/محصول) با فعال/غیرفعال و برچسب از ادمین + فرمول computeOverallRating (ترکیب وزنی معیارها و شاخص‌های اعتبار بیلد ۰۱۳) + فقط مشتری و فقط سفارش COMPLETED با escrow RELEASED، یک امتیاز به‌ازای هر سفارش + ویرایش در پنجره + پاسخ یک‌بار + بازمحاسبه تجمیعی idempotent + حداقل تعداد برای نمایش («امتیاز کافی ثبت نشده») + ناشناس کامل در خروجی عمومی + شکایت و داوری روی مدل Objection گسترش‌یافته (جدول موازی نساخته شد) با type/priority/SLA/اسکیلیشن lazy + پیام فقط-افزودنی با یادداشت داخلی ادمین + قفل امانی طبق تنظیمات + اقدام مالی REFUND/PARTIAL/PENALTY در تراکنش با دفتر کیف پول و تأیید دوم مدیر ارشد برای مبالغ بالای سقف + گزارش‌های هفت‌گانه با CSV فارسی BOM — همگام‌سازی کامل وب و موبایل؛ نوار پایین موبایل بدون تغییر",
  },
  {
    id: "bnpl",
    feature: "نمایش برچسب خرید اقساطی (BNPL — ۴ قسط بدون چک و ضامن)",
    mobile: "no",
    web: "no",
    phase: "۳",
    status: "planned",
    needsBackend: true,
    note: "مدل محاسبه قسط (calculateInstallment) و سوئیچ ادمین آماده است؛ نمایش واقعی با وجود محصولات/سفارش‌ها",
  },
  {
    id: "payment",
    feature: "پرداخت واقعی و تسویه‌حساب (درگاه بانکی LIVE)",
    mobile: "yes",
    web: "yes",
    phase: "۳",
    status: "backend",
    needsBackend: true,
    note: "✅ بیلد 023: درگاه واقعی زرین‌پال v4 (request/verify با idempotency code=101؛ refund فقط از پنل زرین‌پال) + فلو کامل redirect با GET callback و صفحات /payments/success و /payments/failed + webhook نگه‌دار + پنل ادمین با تست اتصال ۱۰ هزار تومانی و نمایش/مخفی merchantId — فعال‌سازی تراکنش واقعی با merchantId ادمین و mode=LIVE — تسویه شبا هم از بیلد 023 با تأیید ادمین فعال است",
  },
  {
    id: "commission",
    feature: "سیستم عملیاتی کمیسیون و مدل‌های درآمدی",
    mobile: "no",
    web: "no",
    phase: "۳",
    status: "backend",
    needsBackend: true,
    note: "کمیسیون سفارش، اشتراک ماهانه، خدمات ویژه — معماری از فاز ۱ در نظر گرفته شده",
  },
  {
    id: "violations-ops",
    feature: "رسیدگی عملیاتی به شکایت و جبران خسارت مشتری",
    mobile: "no",
    web: "no",
    phase: "۳",
    status: "planned",
    needsBackend: true,
    note: "سازوکار نهایی نیازمند بررسی حقوقی و تأیید مالک است",
  },
  {
    id: "driver-role",
    feature: "نقش راننده وانت‌بار / شرکت حمل‌ونقل",
    mobile: "no",
    web: "no",
    phase: "آینده",
    status: "planned",
    needsBackend: true,
    note: "فقط در سطح معماری ثبت شده (FUTURE_ROLES) — بدون UI",
  },
] as const;

/** اقلام انجام‌شده فاز ۱ — منبع: گزارش واقعی توسعه */
export const PHASE1_DONE: readonly string[] = [
  "وب‌سایت Next.js: صفحه اصلی، سه مسیر ورود، راهنما، درباره ما — با ناوبری واقعی hash",
  "طراحی واکنش‌گرا وب برای موبایل، تبلت و دسکتاپ",
  "اعتبارسنجی اولیه فرم‌ها (موبایل 09xxxxxxxxx، ایمیل، رمز ≥۶ کاراکتر، ارقام فارسی)",
  "ساختار و طراحی اولیه پنل مدیریت (ورود، داشبورد، ۹ منو، ماتریس RBAC)",
  "اپ موبایل Expo / React Native با همان صفحات و فرم‌های فاز ۱",
  "پکیج مشترک packages/shared (نقش‌ها، RBAC، اعتبارسنجی، ماتریس امکانات)",
  "مستندات معماری، نسخه‌بندی، امنیت و نقشه راه + GitHub Actions (وب و موبایل)",
];

/** اقلام انجام‌شده فاز ۲ گام ۱ (نسخه 0.1.1 — بیلد 002) */
export const PHASE2_STEP1_DONE: readonly string[] = [
  "ورود OTP آزمایشی (Sandbox — کد 12345) با نشست کوکی امن سمت سرور",
  "ثبت‌نام سه نقش: مشتری (ساده) / نصاب و فروشگاه (کامل + کد ملی، شبا، عکس الزامی، PENDING_VERIFICATION)",
  "صحت‌سنجی ریاضی کد ملی ایران + جلوگیری از ثبت تکراری + هشدار ادمین",
  "API Routes واقعی (auth + admin) با کنترل دسترسی RBAC سمت سرور",
  "پنل ادمین متصل به دیتابیس: نصاب‌ها، فروشگاه‌ها، کاربران، داشبورد و Audit Log زنده",
  "تأیید حضوری «قرارداد و سفته» نصاب توسط ادمین با ثبت در Audit Log",
  "تنظیمات پویا ۱۰۰٪ عملیاتی: کمیسیون، سهم معرف، غرفه، بیعانه، گارانتی، زمان‌بندی‌ها، BNPL، شهرها",
  "حذف میراث Flutter طبق تأیید مالک — معماری موبایل قطعی: Expo / React Native",
];

/** اقلام انجام‌شده فاز ۲ گام ۲ (نسخه 0.1.2 — بیلد 003) */
export const PHASE2_STEP2_DONE: readonly string[] = [
  "سوئیچ otpEnabled در تنظیمات پنل (پیش‌فرض خاموش): ورود/ثبت‌نام بدون نیاز به کد پیامکی تا خرید پنل پیامک",
  "ورود با شماره موبایل + رمز عبور — هش scrypt با salt اختصاصی و مقایسه زمان‌ایمن (بدون ذخیره رمز خام)",
  "ثبت‌نام اولیه همه نقش‌ها: موبایل + کد ملی (الزامی و یکتا در سراسر پلتفرم) + نام + رمز + تخصص/سابقه نصاب یا نام فروشگاه",
  "ورود بلافاصله به پنل شخصی پس از ثبت‌نام (#/panel/customer | installer | shop)",
  "کارت مرحله‌ای «تکمیل احراز هویت و مدارک» در پنل نصاب/فروشگاه: کد پستی، آدرس محرمانه، شبا، عکس پروفایل و کارت ملی — ثبت/ویرایش تا ACTIVE",
  "اعتبارسنجی کد پستی ایران (۱۰ رقم؛ پنج رقم اول بدون ۰ و ۲) در packages/shared مشترک بین UI و سرور",
  "API پروفایل شخصی (/api/profile) و ارسال مدارک (/api/profile/documents) با Audit Log کامل",
  "وضعیت جدید INCOMPLETE در پنل ادمین: چیپ ناقص، شمارنده داشبورد و قفل تأیید حضوری تا تکمیل مدارک",
];

/** اقلام انجام‌شده فاز ۲ گام ۳ (نسخه 0.1.3 — بیلد 004) */
export const PHASE2_STEP3_DONE: readonly string[] = [
  "فونت سراسری وزیرمتن (Vazirmatn) — سلف‌هاست با next/font، وزن متغیر ۱۰۰ تا ۹۰۰، روی همه صفحات وب و پنل‌ها",
  "جراحی کامل ریسپانسیو موبایل (۳۶۰ تا ۴۳۰px): نوار پایین ۴ تب (افزودن «وضعیت توسعه»)، هدر دونقطه‌ای پنل ادمین، چیپ وضعیت زیر اطلاعات پنل‌های شخصی — هیچ دکمه/لینکی در موبایل مخفی نیست",
  "قانون یکتایی به‌ازای هر نقش: قفل ترکیبی (nationalId, role) و (phone, role)؛ یک نفر در هر نقش یک حساب ولی می‌تواند نقش‌های دیگر هم داشته باشد",
  "هشدار ادمین (Audit Log) فقط برای تلاش ثبت تکراری در «همان نقش» با برچسب scope=SAME_ROLE",
  "ورود نقش‌آگاه: رمز عبور و کد تأیید اولویت نقش فرم را اعمال می‌کنند (حساب‌های چندنقشی روی یک موبایل)",
  "رمز پیش‌فرض ۱۲۳۴۵۶ برای همه حساب‌های Seed و مدیران Sandbox (ورود مستقیم با خاموش بودن OTP — وب و پنل مدیریت)",
  "راهنمای اسکرول افقی جدول‌های عریض (ماتریس امکانات و RBAC) در موبایل",
];

/** اقلام زیرساختی بیلد 007 (0.1.3 — بهینه‌سازی انتشار) */
export const BUILD007_INFRA_DONE: readonly string[] = [
  "امضای دیجیتال ثابت و دائمی (Keystore واحد در مخزن) — از بیلد 007 به بعد همه APKها با یک گواهی امضا می‌شوند و نسخه جدید بدون حذف نسخه قبلی، به‌صورت به‌روزرسانی نصب می‌شود",
  "کاهش حجم APK با محدودسازی معماری به arm64-v8a (حذف armeabi-v7a و x86/x86_64 شبیه‌ساز)",
  "فشرده‌سازی کتابخانه‌های Native داخل APK (useLegacyPackaging)",
  "کوچک‌سازی کد با R8/ProGuard (Minify) و حذف منابع بلااستفاده (Shrink Resources)",
  "فشرده‌سازی باندل Hermes داخل APK و ارتقای versionCode به 7 با قانون افزایش خودکار در هر بیلد CI",
];

/** اقلام اصلاحی بیلد 008 (0.1.3 — اصلاح رابط کاربری ورود و خانه موبایل) */
export const BUILD008_UI_FIXES: readonly string[] = [
  "استقلال کامل ورودی‌های فرم به‌ازای هر نقش: هر تب (مشتری/نصاب/فروشگاه) وضعیت فرم مخصوص خودش را دارد؛ تایپ در یک تب هرگز در تب دیگر ظاهر نمی‌شود (حذف اشتراک حالت بین نقش‌ها)",
  "حذف کامل بخش «ورود سریع Sandbox» و حساب‌های نمونه از صفحه ورود اپ موبایل",
  "حذف کامل بخش «ورود سریع Sandbox» و حساب‌های نمونه (شامل دکمه آزمایش همه نقش‌ها) از صفحه خانه اپ موبایل",
];

/** اقلام هویت بصری بیلد 009 (0.1.3 — لوگوی اختصاصی نیروکار) */
export const BUILD009_BRANDING_DONE: readonly string[] = [
  "طراحی نشان اختصاصی نیروکار: مونوگرام N (دو ستون سفید) با صاعقه انرژی فیروزه‌ای به‌جای خط مورب، روی گرادیان سرمه‌ای برند + جرقه کهربایی — یک منبع واحد برداری برای وب و موبایل",
  "آیکون لانچر اندروید با نشان جدید + Adaptive Icon (لایه پیش‌زمینه شفاف با حاشیه امن و زمینه سرمه‌ای برند)",
  "صفحه اسپلش اپ موبایل با نشان برند روی زمینه سرمه‌ای",
  "به‌روزرسانی نشان وب: favicon و کامپوننت‌های لوگو (LogoMark در هدر و پنل‌ها) با همان مارک جدید",
];

/** اقلام اصلاحی بیلد 010 (0.1.3 — رفع باگ ورود طبق بازخورد مالک) */
export const BUILD010_LOGIN_FLOW_FIXES: readonly string[] = [
  "حذف کامل تب‌های انتخاب نقش (حالت سریع سه‌تایی معیوب) از بالای صفحه ورود اپ موبایل — هر ورودی از خانه فقط و فقط فرم همان نقش را باز می‌کند",
  "نام‌گذاری کارت‌های ورود از زبان کاربر: «مشتری هستم» / «نصاب هستم» / «فروشگاه دارم» — برچسب مشترک وب و موبایل از هسته مشترک roles-core",
  "اصلاح پیام خطای ورود با شماره ثبت‌شده در نقش دیگر: کاربر به انتخاب کارت نقش درست از صفحه خانه هدایت می‌شود (ارجاع به تب حذف‌شده برداشته شد)",
];

/**
 * اقلام بازیابی حساب — بیلد 010 ادامه (دستور مالک):
 * شهر پیش‌فرض بم + فراموشی رمز عبور در وب و موبایل.
 */
export const BUILD010_ACCOUNT_RECOVERY_DONE: readonly string[] = [
  "شهر پیش‌فرض ثبت‌نام از تهران به «بم» تغییر کرد — بدون هیچ هاردکد شهر؛ افزودن شهرهای جدید از پنل مدیریت (تنظیمات → «شهرهای فعال پلتفرم») یا آرایه cities در هسته مشترک، بلافاصله در فرم‌های ثبت‌نام وب و موبایل اعمال می‌شود",
  "مهاجرت خودکار مقدار اولیه قدیمی [تهران] به [بم] در اجرای اول سرور — تنظیمات شخصی‌سازی‌شده ادمین دست‌نخورده می‌ماند",
  "فراموشی رمز عبور وب: لینک «رمز عبور را فراموش کرده‌اید؟» در فرم ورود → تأیید هویت با «موبایل + کد ملی» → تعیین رمز جدید؛ همه حساب‌های همان هویت (تا ۳ نقش) با رمز جدید وارد می‌شوند",
  "محافظ سمت سرور: حداکثر ۵ تلاش در ۱۵ دقیقه برای هر شماره + پیام خطای یکسان برای «حساب ندارد» و «کد ملی ناهمخوان» (بدون افشای وجود حساب) + ثبت رویداد در Audit Log",
  "فراموشی رمز عبور موبایل: همان جریان دو مرحله‌ای (تأیید هویت → رمز جدید) روی حساب‌های Sandbox و ثبت‌نام‌شده‌های نشست، همگام با جریان وب",
];

/**
 * اقلام محیط آزمایشی — بیلد 011 (دستور مالک):
 * «من باید بارها تست کنم اپ رو یا محیط آزمایشی قرار بده... یا کاری کن بتونم
 * هر بار اطلاعاتم رو پاک کنم و دوباره ثبت‌نام کنم» + «آخر بار میگم داده‌های
 * آزمایشی رو حذف کنی».
 */
export const BUILD011_TEST_SANDBOX_DONE: readonly string[] = [
  "سوئیچ «حالت آزمایشی (محیط تست)» در فرم ثبت‌نام وب (پیش‌فرض روشن، فقط در حالت نمایشی سرور): حساب ساخته‌شده با این سوئیچ در ثبت‌نام دوباره با همان شماره یا کد ملی در همان نقش، خودکار حذف و جایگزین می‌شود — بدون خطای «کد ملی تکراری»؛ برای تست مکرر نسخه‌های جدید",
  "محافظ حساب‌های واقعی: فقط حساب‌های آزمایشی (isTest=true) جایگزین می‌شوند؛ حساب‌های واقعی، حساب‌های Sandbox ثابت، ویترین و مدیران هرگز خودکار حذف نمی‌شوند",
  "کارت «حذف حساب من و ثبت‌نام مجدد» در پنل شخصی مشتری/نصاب/فروشگاه وب: حذف کامل حساب خود کاربر (پروفایل + منتخب‌ها + کیف پول + نشست‌ها) با تأیید دومرحله‌ای + ثبت رویداد در Audit Log؛ بلافاصله ثبت‌نام مجدد با همان شماره و کد ملی ممکن است",
  "دکمه «حذف حساب من و ثبت‌نام مجدد» در پنل موبایل + دکمه «پاک‌سازی داده‌های آزمایشی این نشست» در صفحه آزمایش نقش‌ها — حساب‌های ثابت Sandbox با پیام صادقانه محافظت می‌شوند",
  "دکمه «پاک‌سازی داده‌های آزمایشی» در نوار ابزار نمایشی وب: حذف یک‌جای همه حساب‌های isTest برای «آخر بار» طبق دستور مالک — فقط در حالت نمایشی فعال است و در استقرار عملیاتی ۴۰۴ می‌شود",
  "ثبت کامل رویدادها در Audit Log: TEST_ACCOUNT_REPLACED / ACCOUNT_SELF_DELETED / TEST_DATA_PURGED — همه حذف‌ها قابل ردیابی هستند",
];

/** اقلام گام ۴ بخش اول — بیلد 011 (0.1.4 — تجربه مشتری: ویترین و پنل) */
export const PHASE2_STEP4_CUSTOMER_DONE: readonly string[] = [
  "داده‌های پایه ویترین نصاب‌های نمونه و فروشگاه‌های دکوراسیون در هسته مشترک + Seed دیتابیس (۱۰ نصاب و ۳ فروشگاه با تخصص‌های واقعی، امتیاز ستاره‌ای، تعداد کار موفق و نمونه‌کار)",
  "نوار فیلتر تخصص‌ها در صفحه خانه (همه خدمات، پرده پانچ، کناف و تایل، ماربل‌شیت و ترمووال، ام‌دی‌اف و کابینت، برق و تأسیسات) — وب و موبایل",
  "جدول رقابت ستاره‌ای برترین نصاب‌ها با رتبه، امتیاز، تعداد نصب موفق، نشان طلایی «دارای ضمانت سفته در انبار» و برچسب «نصاب منتخب فروشگاه»",
  "بنر شرایط ویژه مشتری صدردصد پویا از تنظیمات ادمین (BNPL + گارانتی نصب) — بدون هیچ عدد هاردکد",
  "پروفایل عمومی نصاب با قفل ضد تبانی: شماره و آدرس مخفی + بیوگرافی، نمونه‌کارها و نظرات مشتریان",
  "دکمه «انتخاب این نصاب / درخواست نصب» و «افزودن به نصاب‌های منتخب من» در پروفایل عمومی",
  "ارتقای پنل مشتری: پروفایل با عکس اختیاری + نصاب‌های منتخب من + سفارش‌های من (آماده گام ۵) + کیف پول و اعتبار اقساطی (پویا)",
  "قانون شهر پویا: هیچ شهر روی شهر خاصی هاردکد نشده — برچسب «شهر شما» یا شهر واقعی کاربر",
];

/**
 * اقلام اصلاح چیدمان — بیلد 009 نقشه راه (0.1.4 — دستور مالک):
 * خانه خلوت و انتقال ویترین به پنل مشتری.
 */
export const PHASE2_STEP4_LAYOUT_FIX_DONE: readonly string[] = [
  "پاکسازی کامل صفحه اصلی (خانه): فقط کارت‌های انتخاب نقش («مشتری هستم»، «نصاب هستم»، «فروشگاه دارم») و دروازه «پنل مدیریت (اتاق فرمان)» — جدول رقابت ستاره‌ای، فیلتر تخصص‌ها، بنرها و لیست نصاب‌ها به‌طور کامل از خانه حذف شد",
  "انتقال همه امکانات ویترین و انتخاب نصاب به داخل پنل مشتری: جدول رقابت ستاره‌ای، نوار فیلتر تخصص‌ها و بنر پویای اقساط/گارانتی اکنون در تب «ویترین نصاب‌ها» پنل مشتری است",
  "پنل مشتری تب‌بندی شد: ویترین نصاب‌ها / نصاب‌های منتخب من / سفارش‌ها و کیف پول / پروفایل من — وب و موبایل یکسان",
  "پروفایل عمومی نصاب با قفل ضد تبانی (شماره تماس فقط پس از ثبت سفارش و پرداخت امانی) اکنون از داخل ویترین پنل مشتری باز می‌شود",
  "دروازه اتاق فرمان در خانه موبایل: با اعلام صادقانه «مدیریت فقط در نسخه وب» (طبق معماری تأییدشده)",
  "تکمیل و انتشار بخش‌های آماده‌نشده بیلد قبل (پروفایل عمومی وب، ویترین و پنل‌های موبایل) در همین نسخه برای همگام‌سازی کامل وب و اپ",
];

/**
 * اقلام لقمه دوم گام ۴ — بیلد 013 (دستور مالک):
 * تکمیل پنل حرفه‌ای نصاب — رجیستری مشاغل + روزشمار + اعتبار + پورتفولیو + اتصال فروشگاه.
 */
export const BUILD013_PRO_INSTALLER_DONE: readonly string[] = [
  "رجیستری کامل مشاغل ساختمانی (packages/shared/trades.ts): ۴ شغل فعال (کناف‌کار، کاغذ دیواری‌کار، نصاب پرده، نصاب دیوار تی‌وی) + ۲۶ شغل با برچسب صادقانه «🔒 به‌زودی» — Dropdown فرم‌ها و فیلتر ویترین از همین رجیستری خوانده می‌شود؛ فعال‌سازی شغل جدید بدون تغییر کد کار می‌کند",
  "فیلد شغل اصلی (الزامی) + تا ۲ شغل فرعی (اختیاری) در ثبت‌نام و پروفایل نصاب — وب و موبایل + اعتبارسنجی مشترک UI/سرور (validateInstallerTrades)",
  "روزشمار عضویت (packages/shared/membership.ts): تاریخ شمسی ثبت‌نام با الگوریتم استاندارد جلالی + عبارت پویای «⏳ عضو نیروکار از ۴۷ روز پیش» (روز/ماه/سال، فارسی صحیح) — نمایش در کارت ویترین، پنل نصاب و پنل ادمین",
  "موتور شاخص‌های اعتبار و ستاره (Trust Score Engine — packages/shared/rating.ts): سه فیلد جدید punctualityScore/satisfactionScore/qualityScore در پرونده نصاب + تابع calculateInstallerRating با میانگین وزن‌دار — همه وزن‌ها و آستانه‌ها از PlatformSettings خوانده می‌شود (صفر هاردکد)",
  "پنل ادمین → تنظیمات → «مدل رتبه‌بندی نصاب»: ویرایش زنده وزن سه شاخص، آستانه‌های برچسب اعتبار (عالی/خوب/قابل قبول)، ستاره بیشینه و حداکثر نمونه‌کار",
  "نمایش ستاره + سه شاخص به شکل نوار پیشرفت روی کارت ویترین، پروفایل عمومی و پنل نصاب (وب و موبایل)",
  "مدیریت نمونه‌کارها: بخش «📸 نمونه‌کارهای من» در پنل نصاب با فرم افزودن (عنوان، شغل مرتبط از رجیستری، توضیح، عکس) و حذف — حداکثر تعداد از PlatformSettings.maxPortfolioItems (بدون هاردکد)",
  "موتور فشرده‌ساز تضمینی ۲۰۰KB: وب با Canvas (packages/shared/image-compressor.ts) و موبایل با expo-image-manipulator (apps/mobile/src/image-compressor.ts) — الگوریتم یکسان + نشانگر شفاف «حجم اصلی ← فشرده‌شده ✅»",
  "گالری نمونه‌کارها در پروفایل عمومی نصاب (ویترین مشتری وب و موبایل) از داده واقعی دیتابیس نمایش داده می‌شود",
  "درخواست اتصال نصاب به فروشگاه: مدل جدید AffiliationRequest در Prisma (PENDING/APPROVED/REJECTED) + تب «🏪 فروشگاه وابسته» در پنل نصاب + بخش «اتصال نصاب‌ها» در پنل ادمین با تأیید/رد + Audit Log کامل — تا وقتی APPROVED نشده، پروفایل عمومی برچسب فروشگاه ندارد",
  "بازطراحی کامل پنل نصاب با ۵ تب در وب و موبایل: پروفایل من / نمونه‌کارهای من / فروشگاه وابسته / درخواست‌های مشتری (صادقانه: 🚧 بیلد 015) / کیف پول و تسویه (صادقانه: 🚧 گام ۹) + کارت احراز هویت حفظ شد",
  "Seed هم‌تراز شد: ۱۰ نصاب نمونه به ۴ شغل فعال متصل، شاخص‌های اعتبار و تاریخ عضویت واقعی‌نما + درخواست‌های اتصال APPROVED برای برچسب فروشگاه‌ها",
];

/**
 * اقلام لقمه سوم گام ۴ — بیلد 014 (دستور مالک):
 * پنل کامل فروشگاه ۶ تب + اتصال واقعی موبایل به API + زیرساخت استقرار.
 */
export const BUILD014_SHOP_PANEL_MOBILE_API_DONE: readonly string[] = [
  "پنل فروشگاه ۶ تب در وب و موبایل (هم‌ساخت): پروفایل فروشگاه (نام، روزشمار عضویت، وضعیت احراز INCOMPLETE→PENDING→ACTIVE، کارت تکمیل مدارک کد پستی ۱۰ رقمی/شبا Mod-97/آدرس محرمانه/لوگو) / نصاب‌های وابسته من (نام، شغل اصلی، ستاره، وضعیت سفته) / درخواست‌های اتصال (تأیید/رد توسط فروشگاه + ادمین — Audit Log) / ویترین فروشگاه (پیش‌نمایش عمومی با برچسب «🏪 نصاب منتخب این فروشگاه») / محصولات فروشگاه (صادقانه: 🚧 گام ۹) / کیف پول و تسویه (صادقانه: 🚧 گام ۹)",
  "APIهای فروشگاه با RBAC سمت سرور (نقش SHOP): GET /api/shop/me، PATCH /api/shop/me، GET /api/shop/installers، GET /api/shop/affiliation-requests، POST /api/shop/affiliation-requests/[id]/approve، POST /api/shop/affiliation-requests/[id]/reject — الگوی احراز از /api/admin/* و منطق تصمیم مشترک در src/server/affiliation.ts",
  "احراز هویت موبایل با توکن (Bearer): POST /api/auth/mobile/login ({phone,password,role}→{token,user,role}) با نشست ۳۰ روزه و userAgent=mobile در جدول Session + GET /api/auth/mobile/me + POST /api/auth/mobile/logout (خروج کامل سمت سرور) — کاملاً جدا از کوکی httpOnly وب",
  "خواندن توکن دوکاناله در سرور: getSessionUser هر دو هدر Authorization: Bearer (موبایل) و کوکی httpOnly (وب) را می‌پذیرد — همه endpointهای موجود (ویترین، پنل نصاب، portfolio، affiliation، منتخب‌ها، کیف پول، پنل مدیریت) بدون تغییر کد درخواست موبایل را می‌پذیرند",
  "کلاینت API موبایل (apps/mobile/src/lib/api-client.ts): apiGet/apiPost/apiPatch/apiPut/apiDelete با توکن Bearer از expo-secure-store (کلیدهای nirookar_token / nirookar_role)، timeout ۱۵ ثانیه، خطاهای استاندارد (NETWORK/TIMEOUT/SERVER_CONFIG/HTTP) و مدیریت آدرس سرور",
  "جایگزینی کامل داده نمایشی موبایل با API واقعی: ویترین مشتری، منتخب‌ها، کیف پول واقعی، پنل نصاب (پروفایل/شغل‌ها/نمونه‌کار/فروشگاه وابسته)، پنل فروشگاه ۶ تب و پنل مدیریت (آمار واقعی GET /api/admin/overview)",
  "بنر قرمز صادقانه «⚠️ اتصال به سرور برقرار نیست — تلاش مجدد» + اسکلت بارگذاری (SkeletonList) در همه لیست‌های موبایل — هیچ داده جعلی به کاربر نشان داده نمی‌شود",
  "آپلود واقعی نمونه‌کار از موبایل: POST /api/installer/portfolio با فشرده‌ساز ۲۰۰KB سمت کلاینت (expo-image-manipulator) و نشانگر شفاف حجم + حذف واقعی (DELETE)",
  "ارسال واقعی مدارک احراز از موبایل: PUT /api/profile/documents با انتخاب عکس از گالری و فشرده‌سازی ۲۰۰KB — حذف دکمه «شبیه‌سازی تأیید مدیر» (در حالت واقعی بی‌معنا بود)",
  "صفحه پنهان «تنظیمات توسعه‌دهنده» در موبایل: در «درباره ما» نگه‌داشتن ۳ ثانیه روی شماره نسخه → فیلد API Base URL + دکمه تست اتصال (GET /api/health با نتیجه سبز/قرمز و کد خطا) + دکمه ذخیره در SecureStore + دکمه پاک کردن توکن و خروج کامل + نمایش وضعیت ورود",
  "GET /api/health — بررسی سلامت بدون احراز هویت: { ok, version, build, time } برای تست اتصال موبایل و مانیتورینگ استقرار",
  "زیرساخت استقرار: Dockerfile سه‌مرحله‌ای (standalone) با docker-entrypoint.sh برای SQLite روی Volume + vercel.json + docs/DEPLOY.md (دو مسیر گام‌به‌گام فارسی: Vercel+Postgres و Render/Railway+Docker+SQLite با هشدار صریح ناپایداری SQLite روی Vercel) + .env.example کامل + EXPO_PUBLIC_API_BASE_URL از GitHub Secret در CI",
];

/** اقلامی که عمداً در فاز ۱ ساخته نشده‌اند — نیازمند تأیید مالک برای فاز بعد */
export const PHASE1_EXCLUDED: readonly string[] = [
  "Backend عملیاتی و پایگاه داده واقعی",
  "احراز هویت / ثبت‌نام واقعی متصل به سرور",
  "ثبت و پیگیری سفارش، پرداخت، تسویه و سیستم واقعی کمیسیون",
  "ارسال پیامک و اتصال به سرویس‌های خارجی",
  "ذخیره اطلاعات کاربران واقعی",
  "سیستم عملیاتی رسیدگی به شکایت‌ها و جبران خسارت",
];

/**
 * اقلام گام ۵ — بیلد 015 (دستور مالک):
 * موتور ثبت سفارش مشتری + سه روش قیمت‌گذاری + نمایش اقساط BNPL + پذیرش پایه نصاب.
 */
export const BUILD015_ORDER_ENGINE_DONE: readonly string[] = [
  "مدل داده Order در Prisma: orderNumber خودکار یکتا، دو شاخص (customerId,status) و (installerId,status)، snapshot commissionPercent لحظه ثبت (تغییر تنظیمات سفارش قبلی را عوض نمی‌کند — سند مادر) + جدول تایم‌لاین Append-Only OrderEvent",
  "تنظیمات پویا جدید (صفر هاردکد): pricing.calculator به‌ازای هر شغل (unitType/basePrice/extras با مبلغ هر واحد)، pricing.photoVisit (maxPhotos/maxVideoSeconds)، pricing.inPersonVisit (بازه بیعانه + تقسیم بیعانه سوخته) و bnpl (تعداد اقساط، بازه مبلغ، برچسب) — همه در پنل ادمین → تنظیمات → «مدل قیمت‌گذاری و BNPL» قابل ویرایش زنده",
  "روش ۱ — ماشین‌حساب هوشمند: فرم مرحله‌به‌مرحله شغل → متراژ/تعداد → extras → گرید قیمت لحظه‌ای (مبلغ پایه + extras = تخمین) با اعداد فارسی و تومان؛ قیمت فقط از PlatformSettings خوانده می‌شود",
  "روش ۲ — بازدید تصویری رایگان: توضیح ≤۵۰۰ کاراکتر + تا ۵ عکس با فشرده‌ساز تضمینی ۲۰۰KB (ماژول مشترک وب/موبایل) + ویدئوی اختیاری ≤۱۵ ثانیه؛ estimatedAmount خالی می‌ماند تا قیمت‌دهی نصاب",
  "روش ۳ — بازدید حضوری با قفل بیعانه: ثبت سفارش با آدرس محرمانه، بازه زمانی و depositAmount از تنظیمات؛ پیام هشدار مالک پیش از ثبت؛ پرداخت واقعی امانی در بیلد 016",
  "قفل ضد تبانی در API: GET سفارش‌های نصاب آدرس و شماره مشتری را هرگز نمی‌فرستد — «🔒 آدرس پس از پرداخت امانی باز می‌شود»؛ ادمین بدون قفل می‌بیند",
  "toggle خرید اقساطی: فقط وقتی bnpl.enabled و مبلغ تخمینی در بازه min/max تنظیمات باشد، با توضیح «با اتصال به تارا، اسنپ‌پی، دیجی‌پی»؛ در این بیلد فقط bnplRequested=true ثبت می‌شود (گام ۹ تسویه واقعی) + برچسب «💳 اقساطی» روی کارت سفارش مشتری و نصاب",
  "سفارش‌های من مشتری (وب و موبایل): دو تب فعال/تاریخی + کارت (شماره، شغل، نصاب، تخمین، Badge رنگی وضعیت) + جزئیات با پاسخ متناسب هر روش قیمت‌گذاری + تایم‌لاین + لغو سفارش تا قبل از پذیرش نصاب",
  "کارتابل نصاب (وب و موبایل): لیست AWAITING_INSTALLER با قانون ۲ ساعته + فیلترها (همه/مخصوص فروشگاه من/با نمونه‌کار فوری) + قبول با شیفت + پیشنهاد قیمت بازدید تصویری + پس گرفتن پیشنهاد",
  "پنل ادمین: بخش «سفارش‌ها» واقعی با فیلتر وضعیت/شغل/روش/بازه تاریخ + تایم‌لاین + شمارنده‌های واقعی داشبورد (در انتظار پذیرش/پذیرفته‌شده/انجام‌شده) از دیتابیس",
  "هسته مشترک order-core.ts: وضعیت‌ها و برچسب‌های فارسی، payload سه روش، موتور ماشین‌حساب (total = تعداد × (پایه + extras))، واجد شرط BNPL و پیام‌های قفل — وب، موبایل و سرور همه از یک منبع می‌خوانند",
  "API سفارش: POST /api/orders + /api/customer/orders(+/[id]+/cancel) + /api/installer/orders(+/[id]+/accept|reject) + /api/admin/orders(+/[id]) — RBAC کامل و Audit Log همه تغییرها",
];

/**
 * اقلام گام ۶ — بیلد 016 (دستور مالک):
 * قانون ۲ ساعته اولویت فروشگاه + تقویم ظرفیت خالی نصاب + پیشنهاد قیمت جایگزین
 * (Counter-Offer) برای بازدید تصویری + رقابت شفاف مشتری.
 */
export const BUILD016_PRIORITY_CALENDAR_DONE: readonly string[] = [
  "مدل داده بیلد 016 در Prisma: فیلدهای جدید Order (referringShopId / shopPriorityUntil / priorityStatus ALL|SHOP_EXCLUSIVE|CITY_WIDE / scheduledSlotId / acceptedProposalId) + جدول PriceProposal (مبلغ، مدت تخمینی، شیفت، پیام معرفی ≤۳۰۰ کاراکتر، PENDING|ACCEPTED|REJECTED|EXPIRED|WITHDRAWN با expiresAt از تنظیمات) + جدول AvailabilitySlot (date YYYY-MM-DD، HH:mm، AVAILABLE|BOOKED|BLOCKED، یکتایی نصاب+تاریخ+ساعت شروع) + توسعه OrderEvent با eventType و metadata JSON — همه Append-Only",
  "تنظیمات پویا جدید (صفر هاردکد): orderPriority.shopPriorityMinutes و customerCanOverridePriority + proposal.enabled / maxActivePerOrder / validityHours / minAmountSpreadPercent + availability.maxSlotsPerDay / slotDurationMinutes / advanceBookingDays — سه کارت جدید در پنل ادمین → تنظیمات، ویرایش زنده",
  "قانون ۲ ساعته (مسیر API — بدون cron): هر سفارش با فروشگاه معرف SHOP_EXCLUSIVE می‌شود؛ در GET کارتابل نصاب، هر سفارش داخل پنجره فقط برای نصاب وابسته به همان فروشگاه می‌آید و بعد از پنجره در همان لحظه خواندن به CITY_WIDE آزاد می‌شود با رویداد PRIORITY_EXPIRED؛ Badge 🎯 فیروزه‌ای و 🌐 سبز + فیلتر «مخصوص فروشگاه من» + خط راهنمای پنل مشتری",
  "تقویم ظرفیت نصاب (وب و موبایل): نمای هفتگی شنبه تا جمعه + دکمه سریع «صبح (۸-۱۲) / عصر (۱۴-۱۸) / شب (۱۹-۲۲)» با یک کلیک + شیفت دلخواه (تاریخ تا advanceBookingDays روز آینده + ساعت ۲۴ ساعته + حداقل مدت slotDurationMinutes) + ویرایش/مسدود/حذف (حذف شیفت BOOKED ممنوع با پیام «⛔ این شیفت برای سفارش [شماره] رزرو شده») + هشدار صادقانه «برای قبول سفارش حداقل یک شیفت آزاد در ۷ روز آینده داشته باشید» + ادمین تقویم هر نصاب را فقط-خواندنی می‌بیند با آمار «X نصاب این هفته شیفت دارند، Y بدون شیفت هستند»",
  "پیشنهاد قیمت جایگزین (Counter-Offer) نصاب: فقط سفارش‌های بازدید تصویری؛ مبلغ با جداکننده هزارگان + مدت تخمینی + انتخاب شیفت آزاد الزامی (شیفت لحظه ارسال hold می‌شود) + پیام معرفی ≤۳۰۰ کاراکتر با پلیس ضد تبانی (فیلتر شماره تلفن فارسی/انگلیسی و آیدی تلگرام/واتساپ/اینستاگرام/ایتا/روبیکا و ...) + پس گرفتن پیشنهاد تا انتخاب مشتری (شیفت آزاد می‌شود) + ضد قیمت‌شکنی با minAmountSpreadPercent",
  "رقابت شفاف مشتری: بخش «📬 پیشنهادهای دریافتی» در جزئیات سفارش هر دو پلتفرم — کارت هر پیشنهاد با نام نصاب + ستاره + روزشمار عضویت + شاخص‌های خوش‌قولی/رضایت/کیفیت (بیلد 013) + برچسب «🏪 نصاب منتخب [فروشگاه]» + مبلغ و مدت + «📅 شنبه ۱۲ آبان — صبح ۸ تا ۱۲» + پیام معرفی + دکمه‌های «✅ انتخاب این پیشنهاد» و «👁️ مشاهده پروفایل کامل» و «رد کردن»؛ پذیرش در تراکنش: بقیه پیشنهادها REJECTED، سفارش INSTALLER_ACCEPTED با acceptedProposalId (finalAmount خالی برای بیلد 017)، شیفت BOOKED و گره به سفارش + پیام تأیید «مرحله بعد: پرداخت امانی (بیلد 017 — به‌زودی)»",
  "پذیرش مستقیم با شیفت (ماشین‌حساب و حضوری): بدون انتخاب شیفت آزاد پذیرش رد می‌شود با پیام هدایت به تقویم؛ شیفت BOOKED می‌شود و رویداد SLOT_ASSIGNED در تایم‌لاین ثبت می‌شود",
  "تایم‌لاین زنده سفارش از OrderEvent با eventType (CREATED / PROPOSAL_SUBMITTED / PROPOSAL_ACCEPTED / INSTALLER_ACCEPTED / PRIORITY_EXPIRED / SLOT_ASSIGNED / CANCELLED ...) + نمایش پاسخ ۲ ساعته فروشگاه در پنل مشتری",
  "گزارش‌های زنده ادمین (پنل → گزارش‌ها): تعداد پیشنهادهای ارسالی ۲۴ ساعت، میانگین قیمت پیشنهادی هر شغل، تعداد سفارش‌های آزادشده از اولویت فروشگاه (کل و ۲۴ ساعت)، سفارش‌های داخل پنجره + آمار داشبورد جدید + فیلتر «در اولویت فروشگاه / آزاد شده» در بخش سفارش‌ها",
  "APIهای بیلد 016: GET/POST /api/installer/availability + PATCH/DELETE /api/installer/availability/[id] + GET /api/admin/availability(+?installerId) + POST /api/installer/orders/[id]/proposal + POST /api/proposals/[id]/withdraw + POST /api/customer/proposals/[id]/accept|reject + /api/admin/reports — همه با RBAC و Audit Log؛ پیشنهاد منقضی و پنجره اولویت همگی computed-at-read",
];

/**
 * اقلام گام ۹ج — بیلد 021 (دستور مالک):
 * زیرساخت Telemetry آمار خودکار + داشبورد مدیریت پیشرفته + مدیریت متمرکز
 * کاربران + سیستم اعلان گروهی (Broadcast) با زمان‌بندی lazy-cron.
 */
export const BUILD021_TELEMETRY_ADMIN_DONE: readonly string[] = [
  "زیرساخت Telemetry: مدل AppEvent (append-only، ۱۶ نوع رویداد استاندارد در packages/shared/src/telemetry.ts با برچسب فارسی) + DeviceInstall یکتای هر دستگاه (deviceId وب از localStorage uuid، موبایل از UUID پایدار AsyncStorage) با شاخص‌های (eventType,createdAt)/(userId,createdAt)/(deviceId,eventType)/(platform,firstSeenAt) — بیلد و نسخه سمت سرور از version-core مشترک نوشته می‌شود (کلاینت نمی‌تواند جعل کند)",
  "API ورود رویداد: POST /api/telemetry/event (public با rate-limit ۶۰ در دقیقه هر deviceId در حافظه سرور) + POST /api/telemetry/batch (حداکثر ۵۰ رویداد برای صف موبایل) — با اولین رویداد هر deviceId رکورد DeviceInstall با firstSeenAt ساخته می‌شود (نصب جدید) و همیشه lastSeenAt/version/build به‌روز می‌شود؛ User.lastActiveAt از رویدادهای کاربر لاگین به‌روز می‌شود",
  "ماژول موبایل apps/mobile/src/lib/telemetry.ts: trackEvent در صف AsyncStorage، flush هر ۳۰ ثانیه یا رسیدن صف به ۲۰، ارسال دسته‌ای ۵۰تایی با retry؛ APP_LAUNCH یک‌بار در _layout + APP_FOREGROUND/APP_BACKGROUND با AppState listener + SCREEN_VIEW در هر صفحه با هوک useScreenTelemetry (نصب روی ۱۰ صفحه expo-router) — هوک useTelemetry وب در ریشه صفحه با APP_LAUNCH per-session + SCREEN_VIEW per-view",
  "API آمار ادمین: GET /api/admin/analytics/overview?range=today|7d|30d|90d|all (نصب‌ها به تفکیک پلتفرم با growth دوره قبل، کاربران به تفکیک نقش، DAU/WAU/MAU از groupBy کاربران یکتا، سفارش/امانی/چت/آگهی/نمونه‌کار، نرخ تبدیل ثبت‌نام→سفارش و نرخ تکمیل، درآمد سندباکس از دفتر پلتفرم) + GET /api/admin/analytics/timeseries?metric=users|installs|orders|dau|posts|revenue&range=7d|30d با پر کردن روزهای خالی با صفر (صادقانه)",
  "داشبورد ادمین بازسازی کامل (وب): ۷ کارت KPI با growth صادقانه (نصب/کاربران/DAU/درآمد + سفارش فعال/گفتگو امروز/آگهی باز) + نمودار خطی recharts روند ۷ روزه با ۶ متریک انتخابی + نمودار ستونی ترکیب نقش‌ها + جدول ۱۰ رویداد آخر با نام کاربر و مسیر + انتخاب بازه segmented + auto-refresh ۶۰ ثانیه با toggle + tooltip «داده‌ای برای این بازه ثبت نشده» برای صفرها (بخش ۶ — هیچ عدد ساختگی)",
  "داشبورد موبایل هم‌ساخت: سه تب جدید «📊 آمار / 👥 کاربران / 📨 اعلان» در پنل مدیریت موبایل؛ آمار تک‌ستونه با KPI ۲×۲ + نمودار ستونی سبک با View خالص (بدون react-native-svg برای حجم APK ~۲۱MB) + ترکیب نقش‌ها + آخرین رویدادها + نرخ تبدیل",
  "مدیریت متمرکز کاربران: GET /api/admin/users بازنویسی با q (نام/موبایل/کدملی)/role/status/city/verified/isTest/sort و صفحه‌بندی ۲۵/۱۰۰ + موبایل ماسک‌شده در لیست + GET /api/admin/users/[id] پروفایل کامل با فعالیت‌ها (سفارش/آگهی/نمونه‌کار/چت/امانی/کیف پول/نشست/Audit) + PATCH تغییر وضعیت/نام + reset-password پیش‌فرض 123456 با حذف نشست‌ها + block/unblock با دلیل اجباری + DELETE حذف نرم User.deletedAt فقط مدیر ارشد + Audit همه عملیات",
  "UI کاربران وب: فیلترهای sticky با debounce ۳۰۰ms + جدول با انتخاب گروهی و Bulk Actions (اعلان گروهی → بخش ارسال اعلان، مسدود گروهی با دلیل، CSV) + Dialog پروفایل با ۵ تب (اطلاعات پایه ویرایش/سفارش‌ها/کیف پول/فعالیت‌ها/Audit) + صفحه‌بندی؛ موبایل کارت‌های لیستی با همان فیلترهای collapsible + مودال مسدود با دلیل اجباری + مودال پروفایل",
  "سیستم اعلان گروهی: مدل BroadcastNotification (title≤۶۰/body≤۲۰۰/imageUrl/linkType/linkTarget/audienceType ALL|ROLE|CITY|TRADE|SHOP_CATEGORY|CUSTOM/audiencePayload JSON/scheduledAt/status ۶ حالتی/recipientCount snapshot/openedCount/clickedCount) + توسعه Notification با broadcastId/imageUrl/linkType/linkTarget",
  "APIهای Broadcast: GET/POST /api/admin/broadcasts + GET/PATCH/DELETE [id] (فقط draft/scheduled) + POST [id]/send (فقط DRAFT/SCHEDULED) + POST [id]/cancel + GET estimate-audience پیش‌نمایش زنده مخاطب + /export گزارش CSV — همه با RBAC users.manage و Audit؛ مخاطبین فقط کاربران ACTIVE با پروفایل فعال (سقف از broadcast.maxRecipientsPerSend)",
  "زمان‌بندی بدون cron خارجی (الگوی lazy از auto-approve بیلد ۰۱۷): fireDueScheduledBroadcasts در GET /api/notifications و GET /api/admin/broadcasts — هر SCHEDULED با scheduledAt گذشته در اولین فراخوانی ارسال می‌شود؛ openedCount با POST /api/notifications/read (هر broadcast فقط یک‌بار) + رویداد NOTIFICATION_OPENED در Telemetry",
  "فرم چندمرحله‌ای ارسال اعلان وب: محتوا (عنوان/متن با counter/عکس ۲۰۰KB فشرده‌ساز مشترک/لینک با ۶ نوع) → مخاطب (radio + multi-select نقش/شهر/شغل با جستجو/دسته فروشگاه + پیش‌نمایش زنده «این اعلان برای X کاربر ارسال می‌شود») → زمان‌بندی (فوری/زمان‌دار) → پیش‌نمایش واقعی کارت اعلان + خلاصه + دکمه‌های ذخیره/ارسال؛ موبایل فرم ساده‌شده هم‌ساخت با همان estimate",
  "اعلان‌های گیرنده کامل شد: وب زنگ اعلان با کارت عکس‌دار و کلیک لینک EXTERNAL → window.open؛ موبایل زنگ با polling ۳۰ ثانیه + Image اعلان + Linking.openURL با Alert تأیید + POST /read + trackEvent(NOTIFICATION_OPENED) + تازه‌سازی دستی",
  "تنظیمات جدید PlatformSettings (صفر هاردکد): analytics.retentionDays (۳۶۵) / analytics.autoRefreshSeconds (۶۰) / broadcast.maxRecipientsPerSend (۱۰٬۰۰۰) / broadcast.maxImageSizeKb (۲۰۰ سقف ۵۰۰) / broadcast.requireConfirmationOver (۵٬۰۰۰) — کارت جدید «آمار و اعلان‌ها (بیلد ۰۲۱)» در تنظیمات ادمین وب با بازه‌های clamp مشترک",
  "پاک‌سازی خودکار نگهداری (بخش ۸): runRetentionCleanupIfDue lazy حداکثر هر ۲۴ ساعت در endpointهای ادمین — AppEventهای قدیمی‌تر از analytics.retentionDays حذف؛ DeviceInstall برای آمار بلندمدت نگه داشته می‌شود؛ زمان آخرین پاک‌سازی در تنظیمات ثبت می‌شود",
  "backfill تاریخی یک‌باره (بخش ۷): bootstrapTelemetryOnce در اولین فراخوانی داشبورد — اگر AppEvent/DeviceInstall خالی بودند، برای هر کاربر یک APP_LAUNCH از createdAt + DeviceInstall مصنوعی با deviceId هش‌شده ساخته می‌شود تا نمودار روند ثبت‌نام از روز اول داده داشته باشد؛ پرچم انجام در PlatformSettings",
  "خروجی CSV (بخش ۹): /api/admin/users/export (۹ ستون با BOM UTF-8 سازگار اکسل فارسی) + /api/admin/broadcasts/export (گزارش کامل با نرخ باز شدن) — دکمه‌های دانلود در هر دو بخش پنل وب",
  "صادقانه (بخش ۶): هر عدد بدون داده = 0 با tooltip «داده‌ای برای این بازه ثبت نشده»؛ مخاطب صفر اعلان → بنر قرمز «⛔ این اعلان به هیچ‌کس ارسال نشد» در لیست و جزئیات و فرم؛ growth دوره قبل بدون داده = «—»؛ هیچ عدد ساختگی در هیچ صفحه",
  "بدون وابستگی جدید (deviceId یکتا از UUID پایدار AsyncStorage — معیار DeviceInstall؛ نمودارها: recharts وب / View خالص موبایل برای حجم APK هدف ~۲۱MB)؛ versionCode اندروید: ۴۴ + نسخه 0.1.11 — بیلد 021",
];

/**
 * اقلام گام ۹چ — بیلد 022 (دستور مالک):
 * پنل فروشگاه کامل باسلامی + مدیریت محصولات + سیستم تخفیف + سبد خرید مشتری +
 * چک‌اوت و سفارش محصول با پرداخت امانی Sandbox + ویترین عمومی محصولات +
 * مدیریت سفارش فروشگاه (بازار — بیلد 023 درگاه واقعی، بیلد 024 داوری).
 */
export const BUILD022_SHOP_MARKET_DONE: readonly string[] = [
  "مدل داده بازار در Prisma: توسعه Order با orderType SERVICE|PRODUCT + فیلدهای ارسال (shippingAddress/Phone/Notes + trackingNumber + shippedAt/deliveredAt + productSubtotal/Shipping/Discount/Total + internalNote یادداشت داخلی فروشگاه) + tradeCode nullable در PRODUCT؛ مدل Product (قیمت/موجودی/SKU یونیک فروشگاه/photos JSON فشرده‌ساز ۲۰۰KB/categoryCode رجیستری/tags/isFeatured با سقف تنظیمات/viewsCount/salesCount/حذف نرم) + Discount (PERCENTAGE|FIXED، خودکار یا کوپن با کد لاتین A-Z0-9 حداکثر ۱۶، appliesTo ALL|SELECTED، minSpend، maxUses/usedCount فقط پس از پرداخت، بازه زمانی شمسی) + CartItem یکتای (مشتری،محصول) با جمع quantity + OrderItem اسنپ‌شات کامل قیمت (تغییر قیمت محصول هرگز سفارش قبلی را عوض نمی‌کند) + EscrowHold.orderType=PRODUCT با snapshot کارمزد فروشگاه (shopRevenueModel) و installerId=null",
  "موتور تخفیف مشترک packages/shared/src/discount-engine.ts: computeBestDiscount با قانون طلایی «فقط بهترین تخفیف روی هر محصول — هرگز جمع نمی‌شوند» + فیلتر فعال/بازه/سهمیه + کوپن فقط با کد معتبر + minSpend روی subtotal فروشگاه + خروجی appliedDiscounts/subtotal/discountTotal/finalSubtotal؛ اعتبارسنجی فرم محصول و تخفیف مشترک سرور/کلاینت (validateProductForm / validateDiscountForm / generateCouponCode)",
  "API پنل فروشگاه: GET/POST /api/shop/products (فیلتر q/دسته/وضعیت/موجودی + sort پرفروش و کم‌موجودی + ۶ شمارنده KPI) + GET/PATCH/DELETE /api/shop/products/[id] (حذف نرم با ممنوعِ «محصول در سفارش فعال» و پاک‌سازی خودکار از سبدها) + toggle-active با چک سقف maxActivePerShop + bulk (فعال/غیرفعال/حذف/تغییر دسته گروهی) + POST /api/shop/products/photo (multipart یا dataURL فشرده‌ساز؛ سقف settings.product.maxPhotoSizeKb؛ ذخیره public/uploads/products/{shopId}/؛ rate-limit ۲۰ آپلود در دقیقه) + Audit همه تغییرها — RBAC نقش SHOP + owner check + ممنوع ساخت برای فروشگاه غیرACTIVE",
  "API تخفیف‌ها: GET/POST /api/shop/discounts (فیلتر active/scheduled/expired + ۳ کارت شمارنده) + GET/PATCH/DELETE [id] + toggle-active — یونیک بودن کد کوپن در فروشگاه + تعلق همه productIds به همین فروشگاه + حذف تخفیف فعال با اثر فوری ویترین در Audit",
  "API سفارش‌های فروشگاه: GET /api/shop/orders (تب جدید/آماده‌سازی/ارسال‌شده/تحویل‌شده/لغو + جستجو + بازه تاریخ) + GET [id] جزئیات با قانون ضد زد و بند «آدرس و شماره گیرنده فقط پس از escrowStatus=HELD — حتی در JSON خطا» + POST [id]/status با انتقال‌های مجاز (PAID→PREPARING→SHIPPED با شماره پیگیری اجباری→DELIVERED) + internalNote + POST [id]/cancel با دلیل (برگرداندن موجودی رزرو، کوچک‌کردن usedCount، بازگشت امانی سندباکس، اعلان مشتری) + lazy cron سفارش‌های پرداخت‌نشده منقضی (لغو + آزادسازی موجودی)",
  "داشبورد خانه فروشگاه GET /api/shop/dashboard: KPI محصولات فعال/سفارش‌های جدید/درآمد ماه/موجودی کم + آخرین ۵ سفارش + محصولات در حال اتمام + تخفیف‌های فعال — همه اعداد واقعی DB",
  "API مشتری: GET /api/shops/[id] توسعه با productsTotal/featuredProducts/categoriesUsed/activeDiscounts + GET /api/shops/[id]/products (جستجوی داخلی + فیلتر دسته + ۵ sort + Cache-Control stale-while-revalidate) + GET /api/shops/[id]/products/[productId] (گالری + بهترین تخفیف خودکار از موتور مشترک + فروشنده با روزشمار + مشابه‌ها حداکثر ۶ + BNPL از تنظیمات + شمارنده بازدید aggregate batch هر ۶۰ ثانیه) + GET /api/cart سبد گروه‌بندی فروشگاه با تخفیف لحظه‌ای + POST /api/cart/items (جمع quantity تکراری + سقف maxQuantityPerItem/maxItems + موجودی) + PATCH/DELETE قلم + DELETE سبد + GET /api/cart/count برای Badge هدر + POST /api/cart/apply-coupon",
  "چک‌اوت POST /api/orders با type=PRODUCT: تراکنش اتمی با بازچک موجودی و اعتبار تخفیف داخل $transaction (قانون Race Condition — پیام «تخفیف [عنوان] منقضی شده — مبلغ به‌روزرسانی شد») + کاهش stock + افزایش usedCount سهمیه‌دارها + OrderItem اسنپ‌شات + پاک‌سازی CartItemهای همان فروشگاه + هزینه ارسال از تنظیمات (رایگان بالای shipping.freeMinSpend) + BNPL توغلی در بازه + نیت پرداخت PRODUCT_PAYMENT سندباکس با redirectUrl در پاسخ",
  "پرداخت امانی محصول — اتصال کامل به چرخه بیلد 017: POST /api/payments/intents برای سفارش PENDING_PAYMENT با kind جدید PRODUCT_PAYMENT + در callback: EscrowHold با orderType=PRODUCT و snapshot کارمزد (shopRevenueModel: PRODUCT_COMMISSION پیش‌فرض ۱۰٪ / FREE / SUBSCRIPTION — بدون هاردکد) + Order PAID + اعلان‌های دوطرفه؛ سفارش مشتری POST /api/orders/[id]/approve توسعه برای PRODUCT (تأیید از DELIVERED/AWAITING) با آزادسازی به فروشگاه + ردیف WalletLedger درآمد فروشگاه + salesCount محصولات؛ تایم‌لاین خودکار computed-on-read: SHIPPED + deliveryWindowHours → تحویل خودکار → مهلت تأیید → COMPLETED خودکار؛ مرجوعی POST /api/orders/[id]/object با objectionType=PRODUCT_RETURN تا returnWindowHours و توقف تأیید خودکار — داوری بیلد 024",
  "FTS5 محصولات: جدول مجازی product_search (title/description/tagsTitles با tokenize unicode61 حذف اعراب) + بازسازی کامل در rebuildSearchIndexes (فقط فعال فروشگاه ACTIVE) + refreshProductRow/deleteProductRow در همه CRUD + GET /api/search گسترش با type=products و گروه محصولات در all/blended (وزن products در blendingWeights از تنظیمات) + productCount واقعی کارت فروشگاه‌ها + تب جدید «🛍️ محصولات» صفحه کشف",
  "UI فروشگاه وب: ۴ تب جدید پنل — داشبورد با KPI و دسترسی سریع + «🛍️ محصولات من» (KPI ۴گانه + فیلتر بار + گرید کارت عکس‌دار با Badge تخفیف/موجودی + toggle + منو ⋯ ویرایش/تخفیف/حذف + عملیات گروهی) + فرم چندمرحله‌ای محصول (اطلاعات پایه → قیمت/موجودی → عکس‌ها با فشرده‌ساز ۲۰۰KB و نمایش حجم → پیش‌نمایش زنده) + «🎁 تخفیف‌ها» (۳ کارت + فرم کامل با multi-select محصولات و جستجو، کد با دکمه تولید 🎲، بازه شمسی، پیش‌نمایش «روی X محصول — میانگین قیمت جدید Y تومان») + «📦 سفارش‌های فروشگاه» (تب‌ها + جزئیات با Timeline و دکمه‌های اقدام و مودال ارسال با شماره پیگیری و لغو با دلیل و یادداشت داخلی)",
  "UI مشتری وب: ویترین فروشگاه با گرید محصولات و فیلتر چیپ دسته و جستجوی داخلی و سورت و بخش ویژه‌ها + صفحه محصول با گالری lightbox + قیمت خط‌خورده و «🎁 ذخیره X تومان» + انتخابگر تعداد + افزودن به سبد + گفتگو با فروشگاه (چت ۰۱۸) + آیکون سبد با Badge در هدر مشتری + صفحه سبد گروه‌بندی فروشگاه با تخفیف و کوپن و هزینه ارسال از تنظیمات + چک‌اوت سه‌مرحله‌ای (آدرس → تأیید → پرداخت سندباکس) با بنر «🔒 مبلغ در حساب امانی نگه داشته می‌شود» + پیگیری سفارش محصول با Timeline و شماره پیگیری و دکمه‌های «✅ دریافت کردم» و «⚠️ مرجوعی» با تایمر",
  "UI ادمین وب: تب «🛍️ محصولات» مشاهده جهانی با فیلتر فروشگاه/دسته/وضعیت/موجودی + غیرفعال‌سازی ادمین ارشد با دلیل + آمار داشبورد «X محصول فعال / Y سفارش محصول ۲۴ ساعت / Z فروشگاه دارای محصول» + فیلتر type=PRODUCT سفارش‌ها؛ مجوزهای RBAC جدید products.view / products.manage با ماتریس نقش‌ها",
  "اعلان‌های بازار: ORDER_PRODUCT_PLACED / ORDER_PRODUCT_PAID / ORDER_PRODUCT_SHIPPED / ORDER_PRODUCT_DELIVERED / ORDER_PRODUCT_RETURN_REQUESTED / PRODUCT_LOW_STOCK / PRODUCT_OUT_OF_STOCK (فقط گذر از آستانه — ضد اسپم) / DISCOUNT_STARTED / PRODUCT_STATUS_UPDATED با برچسب فارسی مشترک — همه از NOTIFICATION_TYPE_FA رجیستری مشترک",
  "تنظیمات جدید PlatformSettings (صفر هاردکد — کارت «🛍️ محصولات و بازار» پنل ادمین): product.maxPhotosPerProduct (۵) / maxPhotoSizeKb (۲۰۰ سقف ۵۰۰) / featuredMaxPerShop (۶) / maxActivePerShop (۵۰۰) / lowStockThreshold (۵) / maxDiscountPercent (۹۰) / deliveryWindowHours (۷۲) / returnWindowHours (۴۸) + cart.maxQuantityPerItem (۲۰) / maxItems (۵۰) / expiryDays (۳۰ با پاک‌سازی lazy) + shipping.defaultCost (۵۰٬۰۰۰) / freeMinSpend (۵۰۰٬۰۰۰) + shopRevenueModel.mode (PRODUCT_COMMISSION/FREE/SUBSCRIPTION با percent ۱۰) — همه با clamp مشترک و ویرایش زنده",
  "موبایل هم‌ساخت ۱۰۰٪ (قانون طلایی): نوار پایین فروشگاه ۴ آیتم (خانه/محصولات/سفارش‌ها/پروفایل) + صفحه محصولات با KPI و گرید + فرم محصول ۴ مرحله‌ای با دوربین/گالری و فشرده‌ساز ۲۰۰KB + صفحه تخفیف‌ها + سفارش‌های فروشگاه با جزئیات و اقدام‌ها + ویترین محصولات فروشگاه + صفحه محصول با گالری و افزودن به سبد + سبد گروه‌بندی + چک‌اوت + پیگیری؛ نوار پایین مشتری ۵ آیتم با 🛒 سبد؛ expo-image و pull-to-refresh و Linking.openURL — placeholder صادقانه فقط برای داوری (۰۲۴) و درگاه واقعی (۰۲۳)",
  "ماتریس امکانات به‌روز: «پنل فروشگاه باسلامی» ✅ + «مدیریت محصولات + فشرده‌سازی ۲۰۰KB» ✅ + «سیستم تخفیف (خودکار + کوپن)» ✅ + «سبد خرید + چک‌اوت» ✅ + «سفارش محصول با پرداخت امانی Sandbox» ✅ + «ویترین عمومی محصولات» ✅ + «مدیریت سفارش فروشگاه» ✅ + «گفتگوی محصول (چت)» ✅ + «کیف پول ۳ نقش + درگاه واقعی» 🚧 بیلد 023 + «داوری و امتیاز محصول» 🚧 بیلد 024؛ نسخه 0.1.12 + versionCode اندروید ۴۵",
];
