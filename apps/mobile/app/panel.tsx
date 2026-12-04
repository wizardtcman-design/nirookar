import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { tradeLabels } from "../src/use-auth-form";

import { AppShell, AppTextField, HonestNotice, PrimaryButton, ROLE_APPEARANCE, StatusChip, type ProfileStatus } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { getRoleTitle, isAdminRole, useSession, type RegisteredUser } from "../src/session";
import { InstallerDashboard } from "../src/installer-panel";
import {
  InstallerCard,
  InstallerStarRow,
  MOBILE_PROMO_BANNER,
  filterInstallersByTradeKey,
  installerSpecialtiesLine,
  useShowcase,
} from "../src/showcase";
import { specialtyLabels } from "../src/use-auth-form";
import { validatePostalCode, validateRequiredText, validateSheba, type FieldValidation } from "@shared/validation";
import { CITY_FALLBACK_LABEL, SHOWCASE_FILTER_CATEGORIES, toPersianDigits } from "@shared/installer-catalog";
import { DEFAULT_PLATFORM_SETTINGS } from "@shared/platform-settings";

/**
 * پنل اختصاصی نقش — بیلد 009 (دستور مالک): ویترین داخل پنل مشتری.
 *
 *  - مشتری (بیلد 009): پنل تب‌بندی‌شده — تب «ویترین نصاب‌ها» (جدول رقابت
 *    ستاره‌ای + فیلتر تخصص‌ها + بنر اقساط/گارانتی که از خانه به اینجا منتقل شد)،
 *    «منتخب‌های من»، «سفارش‌ها و کیف پول» و «پروفایل من». همه داده‌ها با
 *    برچسب صادقانه «نمایشی» تا اتصال API موبایل.
 *  - نصاب/فروشگاه: کارت مرحله‌ای «تکمیل احراز هویت و مدارک» با همان ماشین وضعیت وب:
 *      INCOMPLETE → (ارسال مدارک) → PENDING_VERIFICATION → (تأیید مدیر در Sandbox) → ACTIVE
 *      کد پستی ۱۰ رقمی + آدرس محرمانه محل سکونت + شبا Mod-97 + پیوست مدارک + وضعیت سفته حضوری
 *  - مدیران: داشبورد مدیریتی نمایشی (مخفی برای کاربران عادی)
 */

interface DocumentForm {
  postalCode: string;
  address: string;
  sheba: string;
}

interface DocumentErrors {
  postalCode?: string;
  address?: string;
  sheba?: string;
}

/* ─────────── کارت هویت مشترک ─────────── */

function IdentityCard({
  displayName,
  phone,
  role,
  status,
  extra,
}: {
  displayName: string;
  phone: string;
  role: "customer" | "installer" | "shop";
  status?: ProfileStatus;
  extra?: string;
}) {
  const appearance = ROLE_APPEARANCE[role];
  return (
    <View style={styles.identityCard}>
      <View style={[styles.identityIconWrap, { backgroundColor: appearance.soft }]}>
        <Ionicons name={appearance.icon} size={30} color={appearance.color} />
      </View>
      <View style={styles.identityTextWrap}>
        <Text style={styles.identityName} numberOfLines={1}>
          {displayName}
        </Text>
        <Text style={styles.identityPhone}>{phone}</Text>
        {extra ? <Text style={styles.identityExtra} numberOfLines={2}>{extra}</Text> : null}
      </View>
      {status ? (
        <View style={styles.identityChipWrap}>
          <StatusChip status={status} />
        </View>
      ) : null}
    </View>
  );
}

/* ─────────── بخش آینده (برچسب صادقانه) ─────────── */

function UpcomingSection({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="hourglass-outline" size={16} color={COLORS.textMuted} />
        <Text style={styles.sectionCardTitle}>{title}</Text>
      </View>
      <View style={styles.upcomingList}>
        {items.map((item) => (
          <Text key={item} style={styles.upcomingItem}>
            • {item}
          </Text>
        ))}
      </View>
      <Text style={styles.upcomingNote}>فعال‌سازی این بخش‌ها پس از اتصال بک‌اند در فازهای بعدی انجام می‌شود.</Text>
    </View>
  );
}

/* ─────────── قالب‌بندی مبلغ تومان با ارقام و جداکننده فارسی ─────────── */

function formatToman(value: number): string {
  return `${toPersianDigits(value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "٬"))} تومان`;
}

/* ─────────── داشبورد کامل مشتری — بیلد 009: تب‌بندی و ویترین داخل پنل ─────────── */

/** موجودی کیف پول — مقدار نمایشی ثابت؛ پس از اتصال API از سرور خوانده می‌شود */
const DEMO_WALLET_BALANCE_TOMAN = 2_500_000;

/** تب‌های پنل مشتری — هم‌تراز با نسخه وب (دستور مالک بیلد 009) */
type CustomerPanelTab = "showcase" | "favorites" | "orders" | "profile";
type IoniconName = ComponentProps<typeof Ionicons>["name"];

const CUSTOMER_TABS: readonly { key: CustomerPanelTab; label: string; icon: IoniconName }[] = [
  { key: "showcase", label: "ویترین نصاب‌ها", icon: "grid-outline" },
  { key: "favorites", label: "منتخب‌های من", icon: "star" },
  { key: "orders", label: "سفارش‌ها و کیف پول", icon: "receipt-outline" },
  { key: "profile", label: "پروفایل من", icon: "person-outline" },
] as const;

function CustomerDashboard({ user }: { user: RegisteredUser }) {
  const router = useRouter();
  const { favoriteList, toggleFavorite } = useShowcase();
  const [activeTab, setActiveTab] = useState<CustomerPanelTab>("showcase");

  // ویترین — همان جدول رقابت ستاره‌ای که قبلاً در صفحه خانه بود؛ حالا داخل پنل مشتری
  const [categoryKey, setCategoryKey] = useState<string>("all");
  const filteredInstallers = useMemo(() => filterInstallersByTradeKey(categoryKey), [categoryKey]);

  // وضعیت اعتبار اقساطی — کاملاً پویا از تنظیمات پلتفرم (صفر هاردکد)
  const bnplEnabled = DEFAULT_PLATFORM_SETTINGS.bnplEnabled;

  return (
    <>
      {/* برچسب شفافیت کل بخش مشتری — فقط یک خط */}
      <Text style={styles.customerDemoTag}>
        (داده‌های این بخش نمایشی است تا اتصال API موبایل در گام‌های بعدی)
      </Text>

      {/* نوار تب‌های پنل مشتری */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.customerTabBar}
      >
        {CUSTOMER_TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setActiveTab(tab.key)}
              style={({ pressed }) => [
                styles.customerTabPill,
                active && styles.customerTabPillActive,
                pressed && { opacity: 0.9 },
              ]}
            >
              <Ionicons name={tab.icon} size={14} color={active ? "#ffffff" : COLORS.textSecondary} />
              <Text style={[styles.customerTabText, active && styles.customerTabTextActive]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* ── تب ۱: ویترین نصاب‌ها (منتقل‌شده از صفحه خانه — بیلد 009) ── */}
      {activeTab === "showcase" ? (
        <>
          {/* بنر شرایط ویژه مشتری — متن پویا از تنظیمات ادمین (صفر هاردکد) */}
          {MOBILE_PROMO_BANNER.visible ? (
            <View style={styles.promoBanner}>
              <Ionicons name="sparkles" size={20} color={COLORS.tealDark} />
              <Text style={styles.promoBannerText}>{MOBILE_PROMO_BANNER.text}</Text>
            </View>
          ) : null}

          <View style={styles.showcaseCard}>
            <Text style={styles.showcaseTitle}>جدول رقابت ستاره‌ای نصاب‌های {CITY_FALLBACK_LABEL}</Text>
            <Text style={styles.showcaseSubtitle}>
              مرتب‌شده بر اساس امتیاز و تعداد نصب موفق؛ برای دیدن پروفایل عمومی روی کارت بزنید
            </Text>

            {/* نوار دسته‌بندی خدمات — اسکرول افقی، «همه خدمات» همیشه اول */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryBar}
            >
              {SHOWCASE_FILTER_CATEGORIES.map((category) => {
                const isActive = category.key === categoryKey;
                return (
                  <Pressable
                    key={category.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    onPress={() => setCategoryKey(category.key)}
                    style={({ pressed }) => [
                      styles.categoryPill,
                      isActive && styles.categoryPillActive,
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text style={[styles.categoryPillText, isActive && styles.categoryPillTextActive]}>
                      {category.emoji ? `${category.emoji} ` : ""}{category.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.leaderboardList}>
              {filteredInstallers.length > 0 ? (
                filteredInstallers.map((installer, index) => (
                  <InstallerCard key={installer.showcaseId} installer={installer} rank={index + 1} />
                ))
              ) : (
                <View style={styles.emptyCard}>
                  <Ionicons name="search-outline" size={22} color={COLORS.textMuted} />
                  <Text style={styles.emptyText}>نصابی برای این دسته در ویترین نیست</Text>
                </View>
              )}
            </View>

            <Text style={styles.showcaseDemoNote}>داده‌های ویترین در این نسخه نمایشی است (Seed مشترک).</Text>
          </View>
        </>
      ) : null}

      {/* ── تب ۲: نصاب‌های منتخب من — از ShowcaseProvider (درون‌نشست، نمایشی) ── */}
      {activeTab === "favorites" ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="star" size={16} color="#f59e0b" />
            <Text style={styles.sectionCardTitle}>نصاب‌های منتخب من</Text>
          </View>
          {favoriteList.length > 0 ? (
            <View style={styles.favoriteList}>
              {favoriteList.map((installer) => (
                <View key={installer.showcaseId} style={styles.favoriteRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`پروفایل نصاب ${installer.fullName}`}
                    onPress={() => router.push({ pathname: "/installer", params: { id: installer.showcaseId } })}
                    style={styles.favoriteMain}
                  >
                    <Text style={styles.favoriteName}>{installer.fullName}</Text>
                    <InstallerStarRow rating={installer.rating} ratingCount={installer.ratingCount} small />
                    <Text style={styles.favoriteSpecialties} numberOfLines={1}>
                      {installerSpecialtiesLine(installer)}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`حذف ${installer.fullName} از منتخب‌ها`}
                    onPress={() => toggleFavorite(installer.showcaseId)}
                    hitSlop={8}
                    style={styles.favoriteDelete}
                  >
                    <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
                  </Pressable>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.favoriteEmpty}>
              هنوز نصابی انتخاب نکرده‌اید — از تب «ویترین نصاب‌ها» پروفایل نصاب را باز کنید و «⭐ افزودن به نصاب‌های
              منتخب من» را بزنید
            </Text>
          )}
        </View>
      ) : null}

      {/* ── تب ۳: سفارش‌های من و کیف پول / اعتبار اقساطی ── */}
      {activeTab === "orders" ? (
        <>
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="receipt-outline" size={16} color={COLORS.navy} />
              <Text style={styles.sectionCardTitle}>سفارش‌های من</Text>
            </View>
            <Text style={styles.ordersEmpty}>سفارشی ثبت نشده است</Text>
            <Text style={styles.ordersNote}>ثبت درخواست نصب در گام ۵ فعال می‌شود.</Text>
            <PrimaryButton
              label="انتخاب نصاب از ویترین"
              color={COLORS.teal}
              onPress={() => setActiveTab("showcase")}
            />
          </View>

          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Ionicons name="wallet-outline" size={16} color={COLORS.navy} />
              <Text style={styles.sectionCardTitle}>کیف پول و اعتبار اقساطی</Text>
            </View>
            <View style={styles.walletRow}>
              <Text style={styles.walletBalance}>{formatToman(DEMO_WALLET_BALANCE_TOMAN)}</Text>
              <View style={styles.walletDemoChip}>
                <Text style={styles.walletDemoChipText}>موجودی نمایشی</Text>
              </View>
            </View>
            <MiniChip
              tone={bnplEnabled ? "green" : "slate"}
              label={
                bnplEnabled
                  ? `اعتبار اقساطی فعال — پرداخت در ${toPersianDigits(DEFAULT_PLATFORM_SETTINGS.bnplInstallments)} قسط بدون ضامن`
                  : "اعتبار اقساطی غیرفعال"
              }
            />
            {MOBILE_PROMO_BANNER.visible ? (
              <Text style={styles.walletPromoNote}>{MOBILE_PROMO_BANNER.text}</Text>
            ) : null}
          </View>
        </>
      ) : null}

      {/* ── تب ۴: پروفایل من ── */}
      {activeTab === "profile" ? (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="person-outline" size={16} color={COLORS.navy} />
            <Text style={styles.sectionCardTitle}>پروفایل مشتری</Text>
          </View>
          <View style={styles.customerInfoList}>
            <View style={styles.customerInfoRow}>
              <Text style={styles.customerInfoLabel}>نام و نام خانوادگی</Text>
              <Text style={styles.customerInfoValue}>{user.displayName}</Text>
            </View>
            <View style={styles.customerInfoRow}>
              <Text style={styles.customerInfoLabel}>شماره موبایل</Text>
              <Text style={styles.customerInfoValue}>{user.phone}</Text>
            </View>
            {user.nationalId ? (
              <View style={styles.customerInfoRow}>
                <Text style={styles.customerInfoLabel}>کد ملی</Text>
                <Text style={styles.customerInfoValue}>{user.nationalId}</Text>
              </View>
            ) : null}
            <View style={styles.customerInfoRow}>
              <Text style={styles.customerInfoLabel}>شهر</Text>
              <Text style={styles.customerInfoValue}>{CITY_FALLBACK_LABEL}</Text>
            </View>
          </View>
          <Text style={styles.customerAvatarNote}>
            عکس پروفایل اختیاری است — در این نسخه نمایشی است و بارگذاری تصویر ندارد.
          </Text>
        </View>
      ) : null}
    </>
  );
}

/* ─────────── کارت تکمیل مدارک نصاب/فروشگاه ─────────── */

function DocumentsCard({
  roleLabel,
  status,
  onSubmit,
  onSimulateApproval,
}: {
  roleLabel: string;
  status: ProfileStatus;
  onSubmit: (form: DocumentForm) => void;
  onSimulateApproval: () => void;
}) {
  const [form, setForm] = useState<DocumentForm>({ postalCode: "", address: "", sheba: "" });
  const [errors, setErrors] = useState<DocumentErrors>({});
  const [submitDocError, setSubmitDocError] = useState<string | null>(null);
  const [docsAttached, setDocsAttached] = useState<{ idPhoto: boolean; certPhoto: boolean }>({
    idPhoto: false,
    certPhoto: false,
  });

  const isEditable = status === "INCOMPLETE" || status === "REJECTED";

  function update<K extends keyof DocumentForm>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function handleSubmit() {
    const nextErrors: DocumentErrors = {};
    const postalCheck: FieldValidation = validatePostalCode(form.postalCode);
    if (!postalCheck.ok) nextErrors.postalCode = postalCheck.message;
    const addressCheck: FieldValidation = validateRequiredText(form.address, 10);
    if (!addressCheck.ok) nextErrors.address = addressCheck.message ?? "آدرس دقیق محل سکونت را کامل وارد کنید";
    const shebaCheck: FieldValidation = validateSheba(form.sheba);
    if (!shebaCheck.ok) nextErrors.sheba = shebaCheck.message;

    const docsOk = docsAttached.idPhoto && docsAttached.certPhoto;
    setSubmitDocError(docsOk ? null : "هر دو مدرک (تصویر شناسنامه/کارت ملی و مدرک مهارتی) باید پیوست شود");
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !docsOk) return;
    onSubmit(form);
  }

  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeaderRow}>
        <Ionicons name="clipboard-outline" size={16} color={COLORS.navy} />
        <Text style={styles.sectionCardTitle}>تکمیل احراز هویت و مدارک {roleLabel}</Text>
      </View>
      <Text style={styles.docIntro}>
        برای فعال شدن پرونده، اطلاعات مالی و محل سکونت را تکمیل کنید. آدرس شما محرمانه است و فقط برای هماهنگی مراجعه
        حضوری استفاده می‌شود.
      </Text>

      <StatusChip status={status} />

      {isEditable ? (
        <View style={styles.docForm}>
          <AppTextField
            label="کد پستی (۱۰ رقم)"
            placeholder="کد پستی ۱۰ رقمی محل سکونت"
            keyboardType="number-pad"
            value={form.postalCode}
            onChangeText={(value) => update("postalCode", value)}
            error={errors.postalCode}
          />
          <AppTextField
            label="آدرس دقیق محل سکونت (محرمانه)"
            placeholder="خیابان، کوچه، پلاک، واحد"
            multiline
            style={styles.multiline}
            value={form.address}
            onChangeText={(value) => update("address", value)}
            error={errors.address}
          />
          <AppTextField
            label="شماره شبا (IR + ۲۴ رقم)"
            placeholder="IR..."
            autoCapitalize="characters"
            value={form.sheba}
            onChangeText={(value) => update("sheba", value)}
            error={errors.sheba}
          />

          <Text style={styles.docsLabel}>پیوست مدارک</Text>
          <View style={styles.docButtons}>
            <AttachButton
              label="تصویر شناسنامه / کارت ملی"
              attached={docsAttached.idPhoto}
              onPress={() => setDocsAttached((prev) => ({ ...prev, idPhoto: true }))}
            />
            <AttachButton
              label="مدرک مهارتی / جواز کسب"
              attached={docsAttached.certPhoto}
              onPress={() => setDocsAttached((prev) => ({ ...prev, certPhoto: true }))}
            />
          </View>
          {submitDocError ? <Text style={styles.docError}>{submitDocError}</Text> : null}

          <Text style={styles.softeNote}>
            وضعیت سفته حضوری: پس از ارسال مدارک، قرارداد و سفته به‌صورت حضوری در دفتر بررسی و تأیید می‌شود.
          </Text>

          <PrimaryButton label="ارسال مدارک برای بررسی" color={COLORS.teal} onPress={handleSubmit} />
        </View>
      ) : status === "PENDING_VERIFICATION" ? (
        <View style={styles.pendingBox}>
          <Ionicons name="time-outline" size={18} color={COLORS.amberText} />
          <Text style={styles.pendingText}>
            مدارک شما ارسال شده و در انتظار بررسی مدیر است. پس از تأیید حضوری قرارداد و سفته، پرونده فعال می‌شود.
          </Text>
          <PrimaryButton
            label="شبیه‌سازی تأیید مدیر (Sandbox)"
            color="#b45309"
            onPress={onSimulateApproval}
            style={styles.simulateButton}
          />
        </View>
      ) : (
        <View style={styles.activeBox}>
          <Ionicons name="checkmark-circle" size={20} color="#047857" />
          <Text style={styles.activeText}>
            پرونده شما فعال است. اطلاعات بانکی و محل سکونت با موفقیت تأیید شده و می‌توانید سفارش بپذیرید.
          </Text>
        </View>
      )}
    </View>
  );
}

/** دکمه پیوست نمایشی مدارک — اتصال واقعی به سرویس آپلود در فاز Backend */
function AttachButton({ label, attached, onPress }: { label: string; attached: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={attached}
      style={({ pressed }) => [styles.attachButton, attached && styles.attachButtonDone, pressed && { opacity: 0.9 }]}
    >
      <Ionicons name={attached ? "checkmark-circle" : "cloud-upload-outline"} size={16} color={attached ? "#047857" : COLORS.navy} />
      <Text style={[styles.attachText, attached && styles.attachTextDone]} numberOfLines={2}>
        {attached ? `${label} — پیوست شد` : label}
      </Text>
    </Pressable>
  );
}

/* ─────────── داشبورد مدیریتی نمایشی (مخفی) ─────────── */

const ADMIN_USERS = [
  { id: "USR-1024", name: "سارا محمدی", role: "مشتری", status: "فعال", tone: "green" as const },
  { id: "USR-1023", name: "رضا کریمی", role: "نصاب", status: "فعال", tone: "green" as const },
  { id: "USR-1022", name: "فروشگاه آریا دکور", role: "فروشگاه", status: "در انتظار تأیید", tone: "amber" as const },
  { id: "USR-1019", name: "امیر حسینی", role: "مشتری", status: "غیرفعال", tone: "slate" as const },
  { id: "USR-1014", name: "حسین رستمی", role: "نصاب", status: "مسدود", tone: "red" as const },
];

const ADMIN_ORDERS = [
  { id: "ORD-1001", service: "نصب کابینت آشپزخانه", provider: "آریا کابینت", status: "در حال انجام", tone: "teal" as const },
  { id: "ORD-1002", service: "نصب پرده و کرکره", provider: "مجید صادقی", status: "تکمیل‌شده", tone: "green" as const },
  { id: "ORD-1003", service: "کمد دیواری اتاق خواب", provider: "رضا کریمی", status: "جدید", tone: "amber" as const },
  { id: "ORD-1004", service: "کف‌پوش پارکت", provider: "پارکت پارس", status: "لغوشده", tone: "red" as const },
];

const TONE_COLORS: Record<string, { bg: string; text: string }> = {
  green: { bg: "#ecfdf5", text: "#047857" },
  amber: { bg: COLORS.amberBg, text: COLORS.amberText },
  red: { bg: "#fef2f2", text: "#b91c1c" },
  slate: { bg: COLORS.slateLight, text: COLORS.textSecondary },
  teal: { bg: COLORS.tealLight, text: COLORS.tealDark },
};

function MiniChip({ label, tone }: { label: string; tone: string }) {
  const colors = TONE_COLORS[tone] ?? TONE_COLORS.slate;
  return (
    <View style={[styles.miniChip, { backgroundColor: colors.bg }]}>
      <Text style={[styles.miniChipText, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

function AdminDashboard({ adminTitle }: { adminTitle: string }) {
  const stats = [
    { label: "کاربران", value: "۴۲" },
    { label: "سفارش‌های فعال", value: "۷" },
    { label: "درآمد ماه (نمایشی)", value: "۱۸۴م ت" },
    { label: "شکایات باز", value: "۲" },
  ];
  return (
    <>
      <View style={styles.adminBanner}>
        <Ionicons name="shield-checkmark" size={18} color="#b45309" />
        <Text style={styles.adminBannerText}>
          پنل مدیریت نمایشی — نقش: {adminTitle} (دسترسی کامل فقط در پنل مدیریت وب)
        </Text>
      </View>

      <View style={styles.statsGrid}>
        {stats.map((stat) => (
          <View key={stat.label} style={styles.statCard}>
            <Text style={styles.statValue}>{stat.value}</Text>
            <Text style={styles.statLabel}>{stat.label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionCardTitle}>آخرین کاربران</Text>
        <View style={styles.adminList}>
          {ADMIN_USERS.map((row) => (
            <View key={row.id} style={styles.adminRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.adminRowTitle}>{row.name}</Text>
                <Text style={styles.adminRowSub}>
                  {row.id} • {row.role}
                </Text>
              </View>
              <MiniChip label={row.status} tone={row.tone} />
            </View>
          ))}
        </View>
      </View>

      <View style={styles.sectionCard}>
        <Text style={styles.sectionCardTitle}>آخرین سفارش‌ها</Text>
        <View style={styles.adminList}>
          {ADMIN_ORDERS.map((row) => (
            <View key={row.id} style={styles.adminRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.adminRowTitle}>{row.service}</Text>
                <Text style={styles.adminRowSub}>
                  {row.id} • مجری: {row.provider}
                </Text>
              </View>
              <MiniChip label={row.status} tone={row.tone} />
            </View>
          ))}
        </View>
      </View>

      <HonestNotice
        title="داده نمایشی"
        body="این داشبورد فقط طراحی موبایل را نشان می‌دهد؛ داده واقعی پس از اتصال به API پنل مدیریت وب (فاز Backend) جایگزین می‌شود."
      />
    </>
  );
}

/* ─────────── صفحه اصلی پنل ─────────── */

export default function PanelScreen() {
  const router = useRouter();
  const { user, logout, removeRegisteredAccount } = useSession();
  const [docStatus, setDocStatus] = useState<ProfileStatus>("INCOMPLETE");

  const adminTitle = useMemo(
    () => (user && isAdminRole(user.role) ? getRoleTitle(user.role) : null),
    [user],
  );

  if (!user) {
    // بدون نشست — به ورود هدایت می‌شود (این حالت از نوار پایین رخ نمی‌دهد)
    return (
      <AppShell active="auth" title="پنل کاربری">
        <View style={styles.guestCard}>
          <Ionicons name="lock-closed-outline" size={30} color={COLORS.textMuted} />
          <Text style={styles.guestText}>برای دیدن پنل، ابتدا وارد حساب خود شوید.</Text>
          <PrimaryButton label="رفتن به ورود" onPress={() => router.replace("/login")} />
        </View>
      </AppShell>
    );
  }

  if (adminTitle) {
    return (
      <AppShell active="auth" title="پنل مدیریت">
        <AdminDashboard adminTitle={adminTitle} />
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            logout();
            router.replace("/login");
          }}
          style={({ pressed }) => [styles.logoutWide, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="log-out-outline" size={16} color={COLORS.danger} />
          <Text style={styles.logoutWideText}>خروج از حساب مدیر</Text>
        </Pressable>
      </AppShell>
    );
  }

  const appearance = ROLE_APPEARANCE[user.role];
  const isInstaller = user.role === "installer";
  const isShop = user.role === "shop";
  const roleLabel = isInstaller ? "نصاب" : isShop ? "فروشگاه" : "مشتری";

  const profileExtra = isInstaller
    ? `شغل‌ها: ${user.mainTrade ? tradeLabels(user.mainTrade, user.secondaryTrades) : "—"}\nسابقه: ${user.experience ?? "—"}`
    : isShop
      ? `نام فروشگاه: ${user.shopName ?? user.displayName}`
      : user.nationalId
        ? `کد ملی: ${user.nationalId}`
        : undefined;

  return (
    <AppShell active="auth" title={`پنل ${roleLabel}`}>
      <IdentityCard
        displayName={user.displayName}
        phone={user.phone}
        role={user.role as "customer" | "installer" | "shop"}
        status={isInstaller || isShop ? docStatus : undefined}
        extra={profileExtra}
      />

      {isInstaller ? (
        <InstallerDashboard
          user={user}
          docStatus={docStatus}
          documentsCard={
            <DocumentsCard
              roleLabel={roleLabel}
              status={docStatus}
              onSubmit={() => setDocStatus("PENDING_VERIFICATION")}
              onSimulateApproval={() => setDocStatus("ACTIVE")}
            />
          }
        />
      ) : isShop ? (
        <DocumentsCard
          roleLabel={roleLabel}
          status={docStatus}
          onSubmit={() => setDocStatus("PENDING_VERIFICATION")}
          onSimulateApproval={() => setDocStatus("ACTIVE")}
        />
      ) : (
        <CustomerDashboard user={user} />
      )}

      {isShop ? (
        <UpcomingSection
          title="مدیریت غرفه فروشگاه"
          items={["افزودن محصولات و کاتالوگ", "اتصال به نصابان همکار", "گزارش فروش و کمیسیون"]}
        />
      ) : null}

      <View style={[styles.roleColorCard, { backgroundColor: appearance.soft }]}>
        <Ionicons name={appearance.icon} size={20} color={appearance.color} />
        <Text style={[styles.roleColorText, { color: appearance.color }]}>
          تجربه پنل {roleLabel} در موبایل — هماهنگ با نسخه وب (بیلد 006)
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          logout();
          router.replace("/login");
        }}
        style={({ pressed }) => [styles.logoutWide, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="log-out-outline" size={16} color={COLORS.danger} />
        <Text style={styles.logoutWideText}>خروج از حساب</Text>
      </Pressable>

      {/* بیلد 011 — حذف حساب آزمایشی و ثبت‌نام مجدد (محیط آزمایشی مالک) */}
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (user.source === "registered") {
            Alert.alert(
              "حذف کامل حساب",
              "همه اطلاعات این حساب پاک می‌شود و می‌توانید بلافاصله با همان شماره و کد ملی دوباره ثبت‌نام کنید. ادامه می‌دهید؟",
              [
                { text: "انصراف", style: "cancel" },
                {
                  text: "بله، حذف کن",
                  style: "destructive",
                  onPress: () => {
                    removeRegisteredAccount(user.phone, user.role);
                    router.replace("/login");
                  },
                },
              ],
            );
          } else {
            Alert.alert(
              "حساب ثابت Sandbox",
              "این حساب آزمایشی ثابت است و حذف نمی‌شود؛ برای تست ثبت‌نام، از تب «ثبت‌نام مستقیم» حساب جدید بسازید یا دکمه «حالت آزمایشی» را روشن بگذارید تا ثبت‌نام دوباره، حساب قبلی را جایگزین کند.",
            );
          }
        }}
        style={({ pressed }) => [styles.logoutWide, styles.deleteAccountWide, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="trash-outline" size={16} color={COLORS.danger} />
        <Text style={[styles.logoutWideText, styles.deleteAccountWideText]}>
          حذف حساب من و ثبت‌نام مجدد
        </Text>
      </Pressable>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  /* هویت */
  identityCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
    flexWrap: "wrap",
  },
  identityIconWrap: { width: 56, height: 56, borderRadius: RADII.lg, alignItems: "center", justifyContent: "center" },
  identityTextWrap: { flex: 1, minWidth: 120, gap: 2 },
  identityName: { fontSize: 16, fontWeight: "900", color: COLORS.navy },
  identityPhone: { fontSize: 12, color: COLORS.textSecondary, fontVariant: ["tabular-nums"] },
  identityExtra: { fontSize: 11, lineHeight: 18, color: COLORS.textMuted, marginTop: 2 },
  identityChipWrap: { width: "100%", marginTop: 4 },

  /* بخش‌ها */
  sectionCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    gap: SPACING.md,
  },
  sectionHeaderRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  sectionCardTitle: { fontSize: 15, fontWeight: "900", color: COLORS.navy, flex: 1 },
  upcomingList: { gap: 6 },
  upcomingItem: { fontSize: 12, lineHeight: 20, color: COLORS.textSecondary },
  upcomingNote: { fontSize: 10, color: COLORS.textMuted, lineHeight: 17 },

  /* داشبورد مشتری — بیلد 009: تب‌بندی و ویترین داخل پنل */
  customerDemoTag: {
    marginTop: SPACING.md,
    textAlign: "center",
    fontSize: 10,
    lineHeight: 17,
    color: COLORS.textMuted,
  },
  customerTabBar: { flexDirection: "row-reverse", gap: SPACING.sm + 2, paddingVertical: SPACING.md },
  customerTabPill: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.white,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: SPACING.md,
    paddingVertical: 9,
    minWidth: 44,
  },
  customerTabPillActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  customerTabText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },
  customerTabTextActive: { color: COLORS.white },

  /* ویترین داخل پنل مشتری — منتقل‌شده از خانه */
  promoBanner: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm + 2,
    backgroundColor: COLORS.tealLight,
    borderColor: COLORS.teal,
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  promoBannerText: { flex: 1, fontSize: 13, fontWeight: "800", lineHeight: 21, color: COLORS.tealDark },
  showcaseCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  showcaseTitle: { fontSize: 17, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  showcaseSubtitle: { fontSize: 12, lineHeight: 20, color: COLORS.textSecondary, textAlign: "right" },
  showcaseDemoNote: { fontSize: 10, color: COLORS.textMuted, textAlign: "right" },
  categoryBar: { flexDirection: "row-reverse", gap: SPACING.sm + 2, paddingVertical: 2 },
  categoryPill: {
    backgroundColor: COLORS.slateLight,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: 9,
  },
  categoryPillActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  categoryPillText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },
  categoryPillTextActive: { color: COLORS.white },
  leaderboardList: { gap: SPACING.md },
  emptyCard: {
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: "center",
    gap: SPACING.sm,
  },
  emptyText: { fontSize: 13, fontWeight: "700", color: COLORS.textSecondary, textAlign: "center" },

  customerInfoList: { gap: SPACING.sm + 2 },
  customerInfoRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
  },
  customerInfoLabel: { fontSize: 11, fontWeight: "700", color: COLORS.textSecondary },
  customerInfoValue: { flexShrink: 1, fontSize: 12, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  customerAvatarNote: { fontSize: 10, lineHeight: 17, color: COLORS.textMuted, textAlign: "right" },
  favoriteList: { gap: SPACING.sm + 2 },
  favoriteRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  favoriteMain: { flex: 1, minWidth: 0, gap: 3 },
  favoriteName: { fontSize: 13, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  favoriteSpecialties: { fontSize: 10, color: COLORS.textMuted, textAlign: "right" },
  favoriteDelete: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fef2f2",
  },
  favoriteEmpty: { fontSize: 12, lineHeight: 20, color: COLORS.textSecondary, textAlign: "right" },
  ordersEmpty: { fontSize: 13, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  ordersNote: { fontSize: 11, lineHeight: 18, color: COLORS.textMuted, textAlign: "right" },
  walletRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
  },
  walletBalance: { fontSize: 18, fontWeight: "900", color: COLORS.navy, fontVariant: ["tabular-nums"] },
  walletDemoChip: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  walletDemoChipText: { fontSize: 10, fontWeight: "800", color: COLORS.amberText },
  walletPromoNote: { fontSize: 11, lineHeight: 18, color: COLORS.tealDark, textAlign: "right" },

  /* مدارک */
  docIntro: { fontSize: 12, lineHeight: 20, color: COLORS.textSecondary, textAlign: "right" },
  docForm: { gap: SPACING.md },
  multiline: { height: 90, textAlignVertical: "top", paddingTop: 12 },
  docsLabel: { fontSize: 13, fontWeight: "700", color: COLORS.navy },
  docButtons: { gap: SPACING.sm + 2 },
  attachButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.textMuted,
    borderRadius: RADII.md,
    padding: SPACING.md,
    backgroundColor: COLORS.slateLight,
  },
  attachButtonDone: { borderColor: "#047857", borderStyle: "solid", backgroundColor: "#ecfdf5" },
  attachText: { flex: 1, fontSize: 12, fontWeight: "700", color: COLORS.navy },
  attachTextDone: { color: "#047857" },
  docError: { fontSize: 12, color: COLORS.danger, textAlign: "right" },
  softeNote: { fontSize: 11, lineHeight: 19, color: COLORS.textMuted, textAlign: "right" },
  pendingBox: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.md,
  },
  pendingText: { fontSize: 12, lineHeight: 20, color: COLORS.amberText, textAlign: "right" },
  simulateButton: { height: 44 },
  activeBox: {
    backgroundColor: "#ecfdf5",
    borderColor: "#a7f3d0",
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
  },
  activeText: { flex: 1, fontSize: 12, lineHeight: 20, color: "#047857", textAlign: "right" },

  /* مهمان */
  guestCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    marginTop: SPACING.lg,
    alignItems: "center",
    gap: SPACING.md,
  },
  guestText: { fontSize: 13, color: COLORS.textSecondary, textAlign: "center" },

  /* مدیر */
  adminBanner: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#fffbeb",
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginTop: SPACING.xs,
  },
  adminBannerText: { flex: 1, fontSize: 12, lineHeight: 19, color: COLORS.amberText, fontWeight: "700" },
  statsGrid: { flexDirection: "row-reverse", flexWrap: "wrap", gap: SPACING.md, marginTop: SPACING.md },
  statCard: {
    flexBasis: "47%",
    flexGrow: 1,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    alignItems: "center",
    gap: 4,
  },
  statValue: { fontSize: 18, fontWeight: "900", color: COLORS.navy },
  statLabel: { fontSize: 10, color: COLORS.textMuted, textAlign: "center" },
  adminList: { gap: SPACING.sm + 2 },
  adminRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  adminRowTitle: { fontSize: 13, fontWeight: "800", color: COLORS.navy },
  adminRowSub: { fontSize: 10, color: COLORS.textMuted, marginTop: 2 },
  miniChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  miniChipText: { fontSize: 10, fontWeight: "800" },

  /* رنگ نقش */
  roleColorCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
  },
  roleColorText: { flex: 1, fontSize: 12, fontWeight: "800", lineHeight: 19 },

  /* خروج */
  logoutWide: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: SPACING.lg,
    paddingVertical: 12,
    borderRadius: RADII.md,
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
  },
  logoutWideText: { fontSize: 13, fontWeight: "800", color: COLORS.danger },
  /* بیلد 011 — دکمه حذف حساب من و ثبت‌نام مجدد */
  deleteAccountWide: {
    marginTop: SPACING.sm,
    borderStyle: "dashed",
  },
  deleteAccountWideText: { fontSize: 12 },
});
