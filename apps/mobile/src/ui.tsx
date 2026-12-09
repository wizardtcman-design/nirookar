import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Router } from "expo-router";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type RefreshControlProps,
  type TextInputProps,
  type ViewStyle,
} from "react-native";

import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { COLORS, RADII, SPACING } from "./theme";
import { apiGet } from "./lib/api-client";
import { useSession, type AppRole } from "./session";
import { toPersianDigits } from "@shared/installer-catalog";
import { useChatUnreadCount } from "./chat";

/**
 * کامپوننت‌های پایه UI موبایل — تجربه کاربری بومی موبایل.
 *
 * بیلد 006 — پوستهٔ استاندارد سه‌تکه (هماهنگ با وب بیلد 005):
 *   ۱) هدر ثابت بالا (لوگو در خانه / دکمه بازگشت در بقیه صفحات)
 *   ۲) محتوای میانی تنها بخش اسکرول‌شونده با فاصله امن از هدر و نوار پایین
 *   ۳) تنها نوار ناوبری ۴ دکمه‌ای ثابت پایین — بدون هیچ نوار تکراری دیگر
 *
 * طبق قواعد پروژه، UI وب و موبایل به اجبار یکسان نمی‌شوند؛ فقط داده و
 * اعتبارسنجی مشترک است (packages/shared).
 */

/* ─────────── کارت انتخاب نقش ─────────── */

interface RoleCardProps {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  softColor: string;
  title: string;
  subtitle: string;
  onPress: () => void;
  /** بیلد 029 — آیکون ایموجی (مانند 🚚 وانت بار) به‌جای Ionicons — سبک کارت یکسان */
  emoji?: string;
}

export function RoleCard({ icon, color, softColor, title, subtitle, onPress, emoji }: RoleCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title} — ${subtitle}`}
      onPress={onPress}
      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
      style={({ pressed }) => [styles.roleCard, pressed && { opacity: 0.92 }]}
    >
      <View style={styles.roleTextWrap}>
        <Text style={[styles.roleTitle, { color }]}>{title}</Text>
        <Text style={styles.roleSubtitle}>{subtitle}</Text>
        <View style={[styles.roleAccentBar, { backgroundColor: color }]} />
      </View>
      <View style={[styles.roleIconWrap, { backgroundColor: softColor }]}>
        {emoji ? (
          <Text style={{ fontSize: 24 }}>{emoji}</Text>
        ) : (
          <Ionicons name={icon} size={26} color={color} />
        )}
      </View>
    </Pressable>
  );
}

/* ─────────── فیلد ورودی ─────────── */

interface AppTextFieldProps extends TextInputProps {
  label: string;
  error?: string;
  onDark?: boolean;
}

export function AppTextField({ label, error, onDark = false, style, ...props }: AppTextFieldProps) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, onDark && { color: COLORS.white }]}>{label}</Text>
      <TextInput
        placeholderTextColor={COLORS.textMuted}
        style={[styles.input, onDark && styles.inputOnDark, error ? styles.inputError : null, style]}
        {...props}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

/* ─────────── فیلد رمز عبور با دکمه نمایش/مخفی (بیلد 012) ─────────── */

interface AppSecureTextFieldProps extends Omit<TextInputProps, "secureTextEntry"> {
  label: string;
  error?: string;
  onDark?: boolean;
}

/**
 * بیلد 012 (دستور مالک): فیلد رمز عبور با دکمه «نمایش/مخفی کردن» که واقعاً کار می‌کند —
 * ضربه روی آیکون چشم، محتوای رمز را نشان می‌دهد و دوباره مخفی می‌کند.
 */
export function AppSecureTextField({ label, error, onDark = false, style, ...props }: AppSecureTextFieldProps) {
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, onDark && { color: COLORS.white }]}>{label}</Text>
      <View>
        <TextInput
          placeholderTextColor={COLORS.textMuted}
          secureTextEntry={!revealed}
          style={[styles.input, onDark && styles.inputOnDark, error ? styles.inputError : null, styles.inputWithEye, style]}
          {...props}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={revealed ? "مخفی کردن رمز عبور" : "نمایش رمز عبور"}
          accessibilityState={{ selected: revealed }}
          onPress={() => setRevealed((v) => !v)}
          hitSlop={6}
          style={({ pressed }) => [styles.eyeButton, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name={revealed ? "eye-off-outline" : "eye-outline"} size={20} color={COLORS.textSecondary} />
        </Pressable>
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

/* ─────────── دکمه اصلی ─────────── */

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
  style?: ViewStyle;
  /** بیلد 028 — variant اختیاری: outline برای دکمه‌های ثانویه */
  variant?: "solid" | "outline";
}

export function PrimaryButton({ label, onPress, color = COLORS.teal, disabled = false, style, variant = "solid" }: PrimaryButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      android_ripple={{ color: "rgba(255,255,255,0.2)" }}
      style={({ pressed }) => [
        styles.primaryButton,
        variant === "outline"
          ? { backgroundColor: COLORS.white, borderWidth: 1.5, borderColor: color }
          : { backgroundColor: color },
        disabled && { opacity: 0.6 },
        pressed && { opacity: 0.9 },
        style,
      ]}
    >
      <Text
        style={[
          styles.primaryButtonLabel,
          variant === "outline" ? { color } : null,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/* ─────────── اعلان شفافیت ─────────── */

export function HonestNotice({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>
        <Text style={styles.noticeTitle}>{title}: </Text>
        {body}
      </Text>
    </View>
  );
}

/* ─────────── بیلد 014 — بنر قرمز اتصال + اسکلت بارگذاری ─────────── */

/**
 * بنر قرمز صادقانه «اتصال به سرور برقرار نیست» — قانون مالک: هیچ داده‌ای که
 * واقعی نیست به کاربر نشان داده نشود. هر لیست/بخش متصل به API در حالت خطا
 * همین بنر را با دکمه «تلاش مجدد» نشان می‌دهد.
 */
export function ConnectionBanner({
  message,
  onRetry,
  busy = false,
}: {
  message: string;
  onRetry: () => void;
  busy?: boolean;
}) {
  return (
    <View style={styles.connectionBanner}>
      <Ionicons name="cloud-offline-outline" size={18} color="#b91c1c" />
      <View style={{ flex: 1 }}>
        <Text style={styles.connectionBannerText}>⚠️ {message}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="تلاش مجدد برای اتصال"
        onPress={onRetry}
        disabled={busy}
        style={({ pressed }) => [
          styles.connectionRetryButton,
          pressed && { opacity: 0.85 },
          busy && { opacity: 0.6 },
        ]}
      >
        <Ionicons name="refresh-outline" size={13} color="#ffffff" />
        <Text style={styles.connectionRetryText}>{busy ? "..." : "تلاش مجدد"}</Text>
      </Pressable>
    </View>
  );
}

/** اسکلت بارگذاری لیست‌ها — حالت Loading استاندارد همه بخش‌های متصل به API */
export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <View style={styles.skeletonWrap} accessibilityLabel="در حال بارگذاری" accessibilityLiveRegion="polite">
      {Array.from({ length: rows }).map((_, index) => (
        <View key={index} style={styles.skeletonCard}>
          <View style={styles.skeletonRow}>
            <View style={styles.skeletonCircle} />
            <View style={{ flex: 1 }}>
              <View style={[styles.skeletonLine, { width: "55%" }]} />
              <View style={[styles.skeletonLine, { width: "85%", height: 10 }]} />
              <View style={[styles.skeletonLine, { width: "40%", height: 9 }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}


/* ─────────── سربرگ صفحات داخلی ─────────── */

export function SubPageHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={styles.subHeader}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="بازگشت به صفحه قبل"
        onPress={onBack}
        hitSlop={10}
        style={styles.backButton}
      >
        <Ionicons name="arrow-forward" size={22} color={COLORS.navy} />
      </Pressable>
      <Text style={styles.subHeaderTitle} numberOfLines={1}>
        {title}
      </Text>
      <View style={{ width: 36 }} />
    </View>
  );
}

/* ─────────── نوار ناوبری ۴ دکمه‌ای ثابت پایین (بیلد 006) ─────────── */

export type MainTabId =
  | "home"
  | "sandbox"
  | "auth"
  | "status"
  // بیلد ۰۱۹ — تب‌های نقش‌محور (نوار پایین وقتی کاربر لاگین است)
  | "panel-discover"
  | "panel-posts"
  | "panel-chat"
  | "panel-profile"
  | "panel-orders"
  | "panel-calendar"
  | "panel-installers"
  | "panel-requests"
  // بیلد ۰۲۲ — بازار باسلامی: سبد خرید مشتری + محصولات/سفارش‌های فروشگاه
  | "panel-cart"
  | "panel-products";

const NAV_HEIGHT = 64;

/** تعریف تب‌های نقش‌محور نوار پایین — بیلد ۰۱۹ (دستور مالک، بخش ۹) */
interface RoleTabDefinition {
  id: MainTabId;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  /** پارامتر tab مسیر /panel — undefined یعنی بدون پارامتر */
  panelTab?: string;
}

/* بیلد ۰۲۲ — تب‌های نقش‌محور نوار پایین (هم‌تراز با ویترین بازار):
   مشتری: خانه / 🔍 کشف / 🛒 سبد / 💬 گفتگوها / 👤 پروفایل
     — آگهی‌ها، ویترین، منتخب‌ها و سفارش‌ها از تب «پروفایل» در پنل در دسترس‌اند
   نصاب: خانه / 🔧 کارتابل / 📅 تقویم / 👤 پروفایل
   فروشگاه: خانه / 🛍️ محصولات / 📦 سفارش‌ها / 👤 پروفایل
     — نصاب‌ها، درخواست‌ها، ویترین، چت و کیف پول از تب «پروفایل» در دسترس‌اند */
const ROLE_BOTTOM_TABS: Readonly<Record<"customer" | "installer" | "shop", readonly RoleTabDefinition[]>> = {
  customer: [
    { id: "panel-discover", label: "کشف", icon: "compass", panelTab: "discover" },
    { id: "panel-cart", label: "سبد", icon: "cart", panelTab: "cart" },
    { id: "panel-chat", label: "گفتگوها", icon: "chatbubbles", panelTab: "chat" },
    { id: "panel-profile", label: "پروفایل من", icon: "person", panelTab: "profile" },
  ],
  installer: [
    { id: "panel-orders", label: "کارتابل", icon: "receipt", panelTab: "orders" },
    { id: "panel-calendar", label: "تقویم", icon: "calendar", panelTab: "calendar" },
    { id: "panel-profile", label: "پروفایل", icon: "person", panelTab: "profile" },
  ],
  shop: [
    { id: "panel-products", label: "محصولات", icon: "cube", panelTab: "products" },
    { id: "panel-orders", label: "سفارش‌ها", icon: "cube-outline", panelTab: "orders" },
    { id: "panel-profile", label: "پروفایل", icon: "person", panelTab: "profile" },
  ],
};

export function BottomNav({ active }: { active: MainTabId }) {
  const { user } = useSession();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  /* بیلد ۰۲۰ — Badge روی «گفتگوها» وقتی unread > 0 (دستور مالک، بخش ۱۰) */
  const chatUnread = useChatUnreadCount(30);

  const isMainRole = user ? ["customer", "installer", "shop"].includes(user.role) : false;

  /* بیلد ۰۱۹ — نوار پایین نقش‌محور:
     - مشتری لاگین: خانه / کشف / گفتگوها / پروفایل من
     - نصاب لاگین: خانه / کارتابل / تقویم / پروفایل
     - فروشگاه لاگین: خانه / نصاب‌ها / درخواست‌ها / پروفایل
     - مهمان یا مدیر: همان ۴ دکمه قبلی (خانه / آزمایش نقش‌ها / ورود یا پنل / وضعیت توسعه) */
  /* بیلد 027 — برچسب تب‌های نصاب برای وانت بار: خانه / درخواست‌های حمل / تقویم / پروفایل
     (پنل مستقل وانت بار — providerKind از panel-context یک‌بار خوانده می‌شود) */
  const [transportKind, setTransportKind] = useState(false);
  useEffect(() => {
    if (!user || user.role !== "installer") return;
    let cancelled = false;
    apiGet<{ ok: boolean; context?: { providerKind?: string } }>("/api/me/panel-context")
      .then((data) => {
        if (!cancelled && data.ok && data.context?.providerKind === "TRANSPORT") setTransportKind(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  const tabs: { id: MainTabId; label: string; icon: keyof typeof Ionicons.glyphMap; panelTab?: string }[] = isMainRole && user
    ? (() => {
        const baseTabs = ROLE_BOTTOM_TABS[user.role as "customer" | "installer" | "shop"];
        const roleTabs = transportKind && user.role === "installer"
          ? baseTabs.map((tab) => (tab.id === "panel-orders" ? { ...tab, label: "درخواست‌های حمل" } : tab))
          : baseTabs;
        return [
          { id: "home", label: "خانه", icon: "home-outline" },
          ...roleTabs,
        ];
      })()
    : (() => {
        // تب سوم پویاست: بدون نشست «ورود»، با نشست «پنل کاربری/پنل مدیریت»
        const authTabLabel = user ? (isAdminRoleSafe(user.role) ? "پنل مدیریت" : "پنل کاربری") : "ورود";
        const authTabIcon: keyof typeof Ionicons.glyphMap = user
          ? isAdminRoleSafe(user.role)
            ? "shield-checkmark"
            : "grid-outline"
          : "log-in-outline";
        return [
          { id: "home" as const, label: "خانه", icon: "home-outline" },
          { id: "sandbox" as const, label: "آزمایش نقش‌ها", icon: "flask-outline" },
          { id: "auth" as const, label: authTabLabel, icon: authTabIcon },
          { id: "status" as const, label: "وضعیت توسعه", icon: "stats-chart-outline" },
        ];
      })();

  function handleTabPress(tab: { id: MainTabId; panelTab?: string }) {
    if (tab.panelTab) {
      // تب نقش‌محور → همان صفحه پنل با تب مشخص (replace تا پشته انباشته نشود)
      router.replace({ pathname: "/panel", params: { tab: tab.panelTab } });
      return;
    }
    navigateToTab(router, tab.id as "home" | "sandbox" | "auth" | "status");
  }

  return (
    <View style={[styles.navOuter, { paddingBottom: Math.max(insets.bottom, 6) }]}>
      <View style={styles.navGrid}>
        {tabs.map((tab) => {
          const isActive = active === tab.id;
          const showBadge = tab.id === "panel-chat" && chatUnread > 0;
          return (
            <Pressable
              key={tab.id}
              accessibilityRole="button"
              accessibilityLabel={showBadge ? `${tab.label} — ${chatUnread} پیام خوانده‌نشده` : tab.label}
              accessibilityState={{ selected: isActive }}
              onPress={() => handleTabPress(tab)}
              android_ripple={{ color: "rgba(15,42,67,0.08)", borderless: false }}
              style={({ pressed }) => [styles.navItem, isActive && styles.navItemActive, pressed && { opacity: 0.85 }]}
            >
              <View>
                <Ionicons name={tab.icon} size={20} color={isActive ? COLORS.navy : COLORS.textMuted} />
                {showBadge ? (
                  <View style={styles.navBadge}>
                    <Text style={styles.navBadgeText}>{chatUnread > 9 ? "۹+" : toPersianDigits(chatUnread)}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.navLabel, isActive && styles.navLabelActive]} numberOfLines={1}>
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function isAdminRoleSafe(role: string): boolean {
  return ["super_admin", "ops_manager", "finance_manager", "support_specialist", "auditor"].includes(role);
}

/** جابه‌جایی بین تب‌های اصلی — با جایگزینی (replace) تا پشته انباشته نشود */
function navigateToTab(router: Router, tab: MainTabId) {
  const target = tab === "auth" ? "/login" : tab === "home" ? "/" : `/${tab}`;
  router.replace(target as never);
}

/* ─────────── پوستهٔ اصلی صفحه (هدر + اسکرول + نوار پایین) ─────────── */

const NAV_TOTAL = NAV_HEIGHT + 10;

interface AppShellProps {
  active: MainTabId;
  /** عنوان صفحه داخلی — اگر داده شود، هدر با دکمه بازگشت نمایش داده می‌شود */
  title?: string;
  /** حالت بدون اسکرول (برای صفحات فرم کوتاه هم قابل استفاده است) */
  keyboardAvoid?: boolean;
  /** بیلد ۰۲۲ — RefreshControl اختیاری برای Pull-to-refresh پنل‌ها (الگوی استاندارد RN) */
  refreshControl?: ReactElement<RefreshControlProps>;
  children: ReactNode;
}

export function AppShell({ active, title, keyboardAvoid = false, refreshControl, children }: AppShellProps) {
  const router = useRouter();
  const isHome = !title;

  const content = (
    <ScrollView
      contentContainerStyle={styles.shellScroll}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      bounces={false}
      refreshControl={refreshControl}
    >
      {/* فاصله امن بالای محتوا از هدر — رفع بریدگی متن زیر هدر (دستور مالک) */}
      <View style={styles.shellContent}>{children}</View>
      {/* فاصله امن پایینی — دکمه‌های پایینی هرگز زیر نوار ناوبری/نوار سیستم بریده نمی‌شوند */}
      <View style={{ height: NAV_TOTAL + SPACING.lg }} />
    </ScrollView>
  );

  return (
    <View style={styles.shellRoot}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />
      <SafeAreaView edges={["top"]} style={styles.shellHeaderSafe}>
        {isHome ? <HomeHeader /> : <SubPageHeader title={title!} onBack={() => router.back()} />}
      </SafeAreaView>
      {keyboardAvoid ? (
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.shellBody}>
          {content}
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.shellBody}>{content}</View>
      )}
      <View style={styles.shellNavSafe}>
        <BottomNav active={active} />
      </View>
    </View>
  );
}

/** هدر خانه — لوگوی نیروکار همیشه سمت راست کادر (دستور مالک) */
function HomeHeader() {
  return (
    <View style={styles.homeHeader}>
      <View style={styles.logoRow}>
        <View style={styles.logoMark}>
          <Text style={styles.logoLetter}>N</Text>
          <View style={styles.logoDot} />
        </View>
        <View>
          <Text style={styles.logoName}>نیروکار</Text>
          <Text style={styles.logoTagline}>بازار خدمات فنی و نصب</Text>
        </View>
      </View>
    </View>
  );
}

/* ─────────── تب‌های سگمنتی (ورود / ثبت‌نام مستقیم و انتخاب نقش) ─────────── */

interface SegmentedTabsProps<T extends string> {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  /** رنگ فعال‌سازی — پیش‌فرض سرمه‌ای برند */
  accentColor?: string;
  /** بیلد ۰۱۸ — Badge خوانده‌نشده (مثلاً روی تب «گفتگوهای من») */
  badges?: Partial<Record<T, number>>;
}

export function SegmentedTabs<T extends string>({ options, value, onChange, accentColor = COLORS.navy, badges }: SegmentedTabsProps<T>) {
  return (
    <View style={styles.segmentWrap}>
      {options.map((option) => {
        const isActive = option.id === value;
        const badgeCount = badges?.[option.id] ?? 0;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            onPress={() => onChange(option.id)}
            style={({ pressed }) => [
              styles.segmentItem,
              isActive && { backgroundColor: accentColor, borderColor: accentColor },
              pressed && { opacity: 0.9 },
            ]}
          >
            <Text style={[styles.segmentLabel, isActive && styles.segmentLabelActive]} numberOfLines={1}>
              {option.label}
            </Text>
            {badgeCount > 0 ? (
              <View style={styles.segmentBadge}>
                <Text style={styles.segmentBadgeText}>{badgeCount}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/* ─────────── چیپ وضعیت پرونده ─────────── */

export type ProfileStatus = "INCOMPLETE" | "PENDING_VERIFICATION" | "ACTIVE" | "REJECTED";

const STATUS_META: Record<ProfileStatus, { label: string; bg: string; color: string }> = {
  INCOMPLETE: { label: "نیازمند تکمیل مدارک", bg: COLORS.coralLight, color: COLORS.coralDark },
  PENDING_VERIFICATION: { label: "در انتظار تأیید مدیر", bg: COLORS.amberBg, color: COLORS.amberText },
  ACTIVE: { label: "تأییدشده — فعال", bg: "#ecfdf5", color: "#047857" },
  REJECTED: { label: "ردشده — نیازمند اصلاح", bg: "#fef2f2", color: "#b91c1c" },
};

export function StatusChip({ status }: { status: ProfileStatus }) {
  const meta = STATUS_META[status];
  return (
    <View style={[styles.chip, { backgroundColor: meta.bg }]}>
      <Text style={[styles.chipText, { color: meta.color }]}>{meta.label}</Text>
    </View>
  );
}

/* ─────────── کارت حساب Sandbox (ورود سریع) ─────────── */

interface SandboxButtonProps {
  title: string;
  hint: string;
  phone: string;
  color: string;
  softColor: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}

export function SandboxButton({ title, hint, phone, color, softColor, icon, onPress }: SandboxButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`ورود سریع ${title}`}
      onPress={onPress}
      android_ripple={{ color: "rgba(0,0,0,0.06)" }}
      style={({ pressed }) => [styles.sandboxButton, pressed && { opacity: 0.9 }]}
    >
      <View style={[styles.sandboxIconWrap, { backgroundColor: softColor }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <View style={styles.sandboxTextWrap}>
        <Text style={styles.sandboxTitle}>{title}</Text>
        <Text style={styles.sandboxHint} numberOfLines={1}>
          {hint}
        </Text>
      </View>
      <View style={styles.sandboxMeta}>
        <Text style={styles.sandboxPhone}>{phone}</Text>
        <View style={styles.sandboxBadge}>
          <Text style={styles.sandboxBadgeText}>ورود سریع</Text>
        </View>
      </View>
    </Pressable>
  );
}

/** آیکون و رنگ هر نقش — مشترک بین صفحات موبایل */
export const ROLE_APPEARANCE: Record<AppRole, { icon: keyof typeof Ionicons.glyphMap; color: string; soft: string }> = {
  customer: { icon: "person-circle-outline", color: COLORS.teal, soft: COLORS.tealLight },
  installer: { icon: "construct-outline", color: COLORS.navy, soft: COLORS.slateLight },
  shop: { icon: "storefront-outline", color: COLORS.coral, soft: COLORS.coralLight },
  super_admin: { icon: "shield-checkmark", color: "#b45309", soft: "#fef3c7" },
  ops_manager: { icon: "settings-outline", color: "#7c3aed", soft: "#f3e8ff" },
  finance_manager: { icon: "cash-outline", color: "#15803d", soft: "#dcfce7" },
  support_specialist: { icon: "headset-outline", color: "#0369a1", soft: "#e0f2fe" },
  auditor: { icon: "document-text-outline", color: "#475569", soft: "#f1f5f9" },
};

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  roleCard: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.md,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    shadowColor: "#0f172a",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  roleTextWrap: { flex: 1, alignItems: "flex-start", gap: 2 },
  roleTitle: { fontSize: 17, fontWeight: "800" },
  roleSubtitle: { fontSize: 13, color: COLORS.textSecondary },
  roleAccentBar: { marginTop: 6, width: 36, height: 3, borderRadius: 999 },
  roleIconWrap: { width: 56, height: 56, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  fieldWrap: { width: "100%" },
  fieldLabel: { fontSize: 13, fontWeight: "700", color: COLORS.navy, marginBottom: 6 },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.md,
    fontSize: 15,
    color: COLORS.text,
  },
  inputOnDark: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderColor: "rgba(255,255,255,0.2)",
    color: COLORS.white,
  },
  inputError: { borderColor: COLORS.danger },
  inputWithEye: { paddingRight: 46 },
  eyeButton: {
    position: "absolute",
    right: 4,
    top: 0,
    width: 42,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  fieldError: { marginTop: 6, fontSize: 12, color: COLORS.danger },
  primaryButton: {
    height: 50,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonLabel: { color: COLORS.white, fontSize: 16, fontWeight: "700" },
  notice: {
    backgroundColor: COLORS.amberBg,
    borderColor: COLORS.amberBorder,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
  },
  noticeText: { fontSize: 12, lineHeight: 22, color: COLORS.amberText },
  noticeTitle: { fontWeight: "800" },
  subHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: 56,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(226,232,240,0.7)",
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: RADII.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.slateLight,
  },
  subHeaderTitle: { fontSize: 16, fontWeight: "800", color: COLORS.navy, flex: 1, textAlign: "center", marginHorizontal: 8 },

  /* پوستهٔ اصلی */
  shellRoot: { flex: 1, backgroundColor: COLORS.bg },
  shellHeaderSafe: { backgroundColor: COLORS.white },
  shellBody: { flex: 1 },
  shellScroll: { flexGrow: 1, paddingHorizontal: SPACING.md, paddingTop: SPACING.lg },
  shellContent: { flex: 1 },
  shellNavSafe: { backgroundColor: COLORS.white, borderTopWidth: 1, borderTopColor: COLORS.border },

  /* هدر خانه */
  homeHeader: { height: 56, justifyContent: "center", paddingHorizontal: SPACING.md },
  logoRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm + 2, alignSelf: "flex-start" },
  logoMark: {
    width: 40,
    height: 40,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  logoLetter: { color: COLORS.white, fontSize: 17, fontWeight: "900" },
  logoDot: {
    position: "absolute",
    bottom: -2,
    left: -2,
    width: 12,
    height: 12,
    borderRadius: 999,
    backgroundColor: COLORS.teal,
    borderWidth: 2,
    borderColor: COLORS.white,
  },
  logoName: { fontSize: 18, fontWeight: "900", color: COLORS.navy },
  logoTagline: { fontSize: 10, color: COLORS.textSecondary },

  /* نوار ناوبری */
  navOuter: { backgroundColor: COLORS.white },
  navGrid: { flexDirection: "row", height: NAV_HEIGHT, alignItems: "stretch" },
  /* بیلد ۰۲۰ — Badge گفتگوهای خوانده‌نشده روی نوار پایین */
  navBadge: {
    position: "absolute",
    top: -4,
    left: -7,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: COLORS.coral,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  navBadgeText: { color: COLORS.white, fontSize: 9.5, fontWeight: "900" },
  navItem: {
    flex: 1,
    minWidth: 0,
    borderRadius: RADII.md,
    marginHorizontal: 2,
    marginVertical: 6,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  navItemActive: { backgroundColor: COLORS.slateLight },
  navLabel: { fontSize: 10, fontWeight: "700", color: COLORS.textMuted, maxWidth: "100%" },
  navLabelActive: { color: COLORS.navy, fontWeight: "800" },

  /* تب‌های سگمنتی */
  segmentWrap: {
    flexDirection: "row-reverse",
    backgroundColor: COLORS.slateLight,
    borderRadius: RADII.md,
    padding: 4,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minWidth: 0,
    height: 42,
    borderRadius: RADII.md - 2,
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    paddingHorizontal: 6,
  },
  segmentLabel: { fontSize: 13, fontWeight: "700", color: COLORS.textSecondary },
  segmentBadge: { backgroundColor: "#f97316", borderRadius: 999, minWidth: 16, paddingHorizontal: 5, paddingVertical: 1, alignItems: "center", marginLeft: 4 },
  segmentBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "800" },
  segmentLabelActive: { color: COLORS.white, fontWeight: "800" },

  /* چیپ وضعیت */
  chip: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.05)",
  },
  chipText: { fontSize: 12, fontWeight: "800" },

  /* دکمه Sandbox */
  sandboxButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm + 2,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  sandboxIconWrap: { width: 44, height: 44, borderRadius: RADII.lg, alignItems: "center", justifyContent: "center" },
  sandboxTextWrap: { flex: 1, minWidth: 0, gap: 2 },
  sandboxTitle: { fontSize: 14, fontWeight: "800", color: COLORS.navy },
  sandboxHint: { fontSize: 11, color: COLORS.textSecondary },
  sandboxMeta: { alignItems: "flex-end", gap: 4 },
  sandboxPhone: { fontSize: 11, fontWeight: "700", color: COLORS.text, fontVariant: ["tabular-nums"] },
  sandboxBadge: {
    backgroundColor: COLORS.tealLight,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  sandboxBadgeText: { fontSize: 10, fontWeight: "800", color: COLORS.tealDark },

  /* بیلد 014 — بنر قرمز اتصال + اسکلت بارگذاری */
  connectionBanner: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: SPACING.sm + 2,
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
    borderWidth: 1,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  connectionBannerText: { fontSize: 12.5, fontWeight: "800", color: "#b91c1c", lineHeight: 19 },
  connectionRetryButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#dc2626",
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  connectionRetryText: { fontSize: 11, fontWeight: "900", color: "#ffffff" },

  skeletonWrap: { gap: SPACING.sm },
  skeletonCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
  },
  skeletonRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.md },
  skeletonCircle: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#e2e8f0" },
  skeletonLine: {
    height: 12,
    borderRadius: 6,
    backgroundColor: "#e2e8f0",
    marginBottom: 6,
  },
});
