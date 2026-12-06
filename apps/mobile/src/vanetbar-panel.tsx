/**
 * پنل مستقل وانت بار موبایل — بیلد 027 (S1..S5 سند مادر — همگام کامل با وب).
 *
 * تب‌های اصلی دقیقاً چهار مورد: خانه / درخواست‌های حمل / تقویم / پروفایل
 * و تب‌های کیف پول/گفتگو فقط از منوی کشویی (VANETBAR رجیستری مشترک).
 * هیچ عنصر یا دادهٔ پنل نصاب اینجا نیست؛ کیف پول/چت/امتیاز/شکایت کامپوننت مشترک.
 */

import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useCallback, useEffect, useState, type ComponentProps } from "react";

import { AppTextField, HonestNotice, PrimaryButton, SkeletonList, StatusChip, type ProfileStatus } from "./ui";
import { useSession } from "./session";
import { COLORS, RADII, SPACING } from "./theme";
import { compressImageTo200KB } from "./image-compressor";
import { apiDelete, apiGet, apiPatch, apiPost, connectionErrorMessage } from "./lib/api-client";
import { AvailabilityCalendarTab } from "./availability-calendar";
import { UnifiedWalletTab } from "./wallet-shared";
import { ChatThreadsSection } from "./chat";
import { PanelRatingsSectionMobile, ComplaintsSectionMobile } from "./ratings-complaints";
import { toPersianDigits } from "@shared/installer-catalog";
import { TRANSPORT_TRIP_STATUS_FA, VEHICLE_VERIFICATION_FA, transportPhotoHintFa } from "@shared/vanetbar-core";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

type VanetbarPanelTab = "home" | "trips" | "calendar" | "profile" | "wallet" | "chat";

const TABS: readonly { key: VanetbarPanelTab; label: string; icon: IoniconName }[] = [
  { key: "home", label: "خانه", icon: "home-outline" },
  { key: "trips", label: "درخواست‌های حمل", icon: "cube-outline" },
  { key: "calendar", label: "تقویم", icon: "calendar-outline" },
  { key: "profile", label: "پروفایل", icon: "car-sport-outline" },
] as const;

interface VanetbarDashboardData {
  fullName: string;
  status: string;
  vehicle: {
    type: string | null;
    loadCapacityKg: number | null;
    plateNumber: string | null;
    verified: boolean;
    rejectionReason: string | null;
  };
  serviceAreas: string[];
  stats: {
    activeTrips: number;
    completedTrips: number;
    totalEarned: number;
    walletAvailable: number;
    walletPending: number;
    ratingAverage: number | null;
    ratingCount: number;
    openComplaints: number;
    pendingRequests: number;
  };
  expiryWarning: string | null;
}

interface AwaitingTrip {
  id: string;
  orderNumber: string;
  method: string;
  estimatedAmount: number | null;
  payload: {
    originArea: string;
    destinationArea: string;
    loadTypeLabel: string;
    timeWindowLabel: string;
    helperNeeded: boolean;
    estimatedDistanceKm: number;
  };
  myProposal: { id: string; amount: number; status: string } | null;
  pendingProposalCount: number;
  atCapacity: boolean;
}

interface OwnTrip {
  id: string;
  orderNumber: string;
  status: string;
  escrowStatus: string;
  escrowAmount: number | null;
  payload: { originArea: string; destinationArea: string; loadTypeLabel: string; timeWindowLabel: string | null };
  customerContact: { name: string | null; phone: string | null; area: string | null } | null;
  contactLocked: boolean;
  photosBefore: number;
  photosAfter: number;
}

const money = (n: number | null | undefined) => (n == null ? "—" : `${n.toLocaleString("fa-IR")} تومان`);

export function VanetbarDashboard({ onTabChange }: { onTabChange?: (tab: string) => void } & Record<string, unknown>) {
  const [activeTab, setActiveTab] = useState<VanetbarPanelTab>("home");

  useEffect(() => {
    onTabChange?.(activeTab);
  }, [activeTab, onTabChange]);

  /* بیلد 027 — پیمایش منوی کشویی VANETBAR به تب داشبورد موبایل (همگام با وب) */
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { subscribePanelTab } = require("./panel-events") as typeof import("./panel-events");
    return subscribePanelTab(({ tab }) => {
      const mapping: Partial<Record<string, VanetbarPanelTab>> = {
        home: "home",
        revenue: "home",
        trips: "trips",
        calendar: "calendar",
        profile: "profile",
        vehicle: "profile",
        settings: "profile",
        wallet: "wallet",
        chats: "chat",
        notifications: "home",
        ratings: "profile",
        complaints: "profile",
        "complaint-list": "profile",
        "complaint-chat": "profile",
      };
      const mapped = tab ? mapping[tab] : undefined;
      if (mapped) setActiveTab(mapped);
    });
  }, []);

  return (
    <View>
      {/* نوار تب‌ها — همان ۴ آیتم تعریف‌شدهٔ S1 */}
      <View style={styles.tabRow}>
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setActiveTab(tab.key)}
              style={({ pressed }) => [styles.tab, active && styles.tabActive, pressed && { opacity: 0.85 }]}
            >
              <Ionicons name={tab.icon} size={16} color={active ? "#fff" : COLORS.slateLight} />
              <Text style={[styles.tabLabel, active && { color: "#fff" }]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {activeTab === "home" ? <VanetbarHome onGoTo={(tab) => setActiveTab(tab)} /> : null}
      {activeTab === "trips" ? <VanetbarTrips /> : null}
      {activeTab === "calendar" ? (
        <View style={{ gap: SPACING.md }}>
          <HonestNotice title="تقویم سفرها" body="صبح/عصر/شب با سقف اسلات روزانه از تنظیمات؛ اسلات رزروشده قابل حذف نیست." />
          <AvailabilityCalendarTab apiBase="/api/vanetbar/availability" />
        </View>
      ) : null}
      {activeTab === "profile" ? <VanetbarProfile /> : null}
      {activeTab === "wallet" ? (
        <View style={{ gap: SPACING.md }}>
          <HonestNotice title="کیف پول یکپارچه" body="تسویهٔ سفرها پس از تأیید مشتری به موجودی قابل برداشت می‌رسد." />
          <UnifiedWalletTab />
        </View>
      ) : null}
      {activeTab === "chat" ? <ChatThreadsSection /> : null}
    </View>
  );
}

/* ─────────── تب خانه ─────────── */

function VanetbarHome({ onGoTo }: { onGoTo: (tab: VanetbarPanelTab) => void }) {
  const [data, setData] = useState<VanetbarDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await apiGet<VanetbarDashboardData>("/api/me/dashboard/vanetbar"));
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <SkeletonList rows={4} />;
  if (error || !data) return <HonestNotice title="خطا" body={error ?? "داشبورد در دسترس نیست."} />;

  const verificationNotice = data.vehicle.verified
    ? null
    : data.vehicle.rejectionReason
      ? `${VEHICLE_VERIFICATION_FA.REJECTED} (${data.vehicle.rejectionReason})`
      : VEHICLE_VERIFICATION_FA.PENDING;

  return (
    <View style={{ gap: SPACING.md }}>
      <StatusChip status={data.status as ProfileStatus} />
      {verificationNotice ? <HonestNotice title="وضعیت نقلیه" body={verificationNotice} /> : null}
      {data.expiryWarning ? <HonestNotice title="هشدار انقضا" body={data.expiryWarning} /> : null}

      <View style={styles.statGrid}>
        <StatBox icon="cube-outline" label="سفرهای فعال" value={toPersianDigits(data.stats.activeTrips)} />
        <StatBox icon="checkmark-circle-outline" label="انجام‌شده" value={toPersianDigits(data.stats.completedTrips)} />
        <StatBox icon="wallet-outline" label="موجودی کیف پول" value={money(data.stats.walletAvailable)} />
        <StatBox icon="time-outline" label="در انتظار" value={money(data.stats.walletPending)} />
        <StatBox icon="star-outline" label="میانگین امتیاز" value={data.stats.ratingAverage ? data.stats.ratingAverage.toFixed(1).replace(".", "٫") : "—"} />
        <StatBox icon="notifications-outline" label="درخواست در انتظار" value={toPersianDigits(data.stats.pendingRequests)} />
        <StatBox icon="trending-up-outline" label="درآمد کل" value={money(data.stats.totalEarned)} />
        <StatBox icon="alert-circle-outline" label="شکایات باز" value={toPersianDigits(data.stats.openComplaints)} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>محدودهٔ کاری</Text>
        <Text style={styles.cardBody}>{data.serviceAreas.length > 0 ? data.serviceAreas.join("، ") : "— هنوز محدودهٔ کاری تعیین نکرده‌اید"}</Text>
        <Text style={styles.cardBody}>
          {data.vehicle.type ?? "—"}
          {data.vehicle.loadCapacityKg ? ` · ظرفیت ${toPersianDigits(data.vehicle.loadCapacityKg)} کیلوگرم` : ""}
        </Text>
        <Pressable accessibilityRole="button" onPress={() => onGoTo("profile")} style={styles.linkButton}>
          <Text style={styles.linkText}>ویرایش پروفایل نقلیه و مدارک</Text>
        </Pressable>
      </View>
    </View>
  );
}

function StatBox({ icon, label, value }: { icon: IoniconName; label: string; value: string }) {
  return (
    <View style={styles.statBox}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <Ionicons name={icon} size={13} color={COLORS.amberText} />
        <Text style={styles.statLabel}>{label}</Text>
      </View>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

/* ─────────── تب درخواست‌های حمل ─────────── */

function VanetbarTrips() {
  const [awaiting, setAwaiting] = useState<AwaitingTrip[]>([]);
  const [ongoing, setOngoing] = useState<OwnTrip[]>([]);
  const [history, setHistory] = useState<OwnTrip[]>([]);
  const [canWork, setCanWork] = useState(true);
  const [canWorkReasonFa, setCanWorkReasonFa] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [proposalFor, setProposalFor] = useState<string | null>(null);
  const [proposalAmount, setProposalAmount] = useState("");
  const [proposalIntro, setProposalIntro] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<{
        awaiting: AwaitingTrip[];
        ongoing: OwnTrip[];
        history: OwnTrip[];
        canWork: boolean;
        canWorkReasonFa: string | null;
      }>("/api/vanetbar/orders");
      setAwaiting(result.awaiting ?? []);
      setOngoing(result.ongoing ?? []);
      setHistory(result.history ?? []);
      setCanWork(result.canWork);
      setCanWorkReasonFa(result.canWorkReasonFa ?? null);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (fn: () => Promise<unknown>, successMessage: string) => {
    try {
      const result = await fn();
      const message = typeof result === "object" && result && "message" in (result as Record<string, unknown>)
        ? String((result as Record<string, unknown>).message)
        : successMessage;
      Alert.alert("انجام شد", message);
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    }
  };

  if (loading) return <SkeletonList rows={4} />;
  if (error) return <HonestNotice title="خطا" body={error} />;
  if (!canWork) return <HonestNotice title="غیرفعال" body={canWorkReasonFa ?? "فعال‌سازی حساب لازم است."} />;

  return (
    <View style={{ gap: SPACING.md }}>
      <Text style={styles.sectionTitle}>درخواست‌های حمل باز ({toPersianDigits(awaiting.length)})</Text>
      {awaiting.length === 0 ? (
        <HonestNotice title="درخواستی نیست" body="به‌محض ثبت درخواست حمل در محدودهٔ کاری شما، اعلان می‌رسد." />
      ) : (
        awaiting.map((trip) => (
          <View key={trip.id} style={styles.card}>
            <Text style={styles.cardTitle}>{trip.orderNumber}</Text>
            <Text style={styles.cardBody}>
              {trip.payload.originArea} → {trip.payload.destinationArea} · {trip.payload.loadTypeLabel} · {trip.payload.timeWindowLabel}
              {trip.payload.helperNeeded ? " · نیاز به کمک‌کار" : ""} · {toPersianDigits(trip.payload.estimatedDistanceKm)} کیلومتر
            </Text>
            {trip.method === "CALCULATOR" && trip.estimatedAmount != null ? (
              <>
                <Text style={styles.cardBody}>کرایهٔ قطعی: {money(trip.estimatedAmount)}</Text>
                <View style={styles.rowGap}>
                  <PrimaryButton
                    label="پذیرش سفارش"
                    onPress={() => void act(() => apiPost(`/api/vanetbar/orders/${trip.id}/accept`, {}), "سفارش پذیرفته شد")}
                  />
                  <PrimaryButton
                    label="رد"
                    variant="outline"
                    onPress={() => void act(() => apiPost(`/api/vanetbar/orders/${trip.id}/reject`, {}), "درخواست رد شد")}
                  />
                </View>
              </>
            ) : trip.myProposal ? (
              <Text style={styles.okText}>پیشنهاد شما: {money(trip.myProposal.amount)} — در انتظار انتخاب مشتری</Text>
            ) : trip.atCapacity ? (
              <Text style={styles.cardBody}>سقف پیشنهاد فعال این سفارش پر شده است.</Text>
            ) : proposalFor === trip.id ? (
              <View style={{ gap: SPACING.sm }}>
                <AppTextField label="مبلغ پیشنهاد (تومان)" value={proposalAmount} onChangeText={setProposalAmount} keyboardType="numeric" />
                <AppTextField label="پیام معرفی (اختیاری)" value={proposalIntro} onChangeText={setProposalIntro} multiline />
                <PrimaryButton
                  label="ارسال پیشنهاد"
                  onPress={() =>
                    void act(
                      () => apiPost(`/api/vanetbar/orders/${trip.id}/proposal`, { amount: Number(proposalAmount) || 0, introMessage: proposalIntro }),
                      "پیشنهاد ثبت شد",
                    )
                  }
                />
                <Pressable accessibilityRole="button" onPress={() => setProposalFor(null)}>
                  <Text style={styles.linkText}>انصراف</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <PrimaryButton label="ثبت پیشنهاد مبلغ و زمان" onPress={() => setProposalFor(trip.id)} />
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void act(() => apiPost(`/api/vanetbar/orders/${trip.id}/reject`, {}), "درخواست رد شد")}
                  style={{ marginTop: SPACING.sm }}
                >
                  <Text style={styles.mutedText}>رد کردن این درخواست</Text>
                </Pressable>
              </>
            )}
            <Text style={styles.hint}>🔒 شماره و نشانی مشتری پس از پرداخت امانی باز می‌شود</Text>
          </View>
        ))
      )}

      <Text style={styles.sectionTitle}>سفرهای در جریان ({toPersianDigits(ongoing.length)})</Text>
      {ongoing.length === 0 ? (
        <HonestNotice title="سفری در جریان ندارید" body="پس از پذیرش و پرداخت امانی، سفر اینجا نمایش داده می‌شود." />
      ) : (
        ongoing.map((trip) => (
          <OwnTripCard key={trip.id} trip={trip} onDone={load} />
        ))
      )}

      {history.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>سفرهای پیشین ({toPersianDigits(history.length)})</Text>
          {history.map((trip) => (
            <View key={trip.id} style={styles.card}>
              <Text style={styles.cardTitle}>{trip.orderNumber}</Text>
              <Text style={styles.cardBody}>
                {trip.payload.originArea} → {trip.payload.destinationArea} · {TRANSPORT_TRIP_STATUS_FA[trip.status] ?? trip.status}
              </Text>
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

function OwnTripCard({ trip, onDone }: { trip: OwnTrip; onDone: () => void }) {
  const [busy, setBusy] = useState(false);

  const pickAndUpload = async (phase: "BEFORE" | "AFTER") => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("دسترسی دوربین", "برای ثبت عکس بار، اجازهٔ دوربین لازم است.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.6, base64: false });
    if (result.canceled || result.assets.length === 0) return;
    setBusy(true);
    try {
      const asset = result.assets[0];
      const compressed = await compressImageTo200KB(asset.uri);
      await apiPost(`/api/vanetbar/orders/${trip.id}/photos`, { phase, photos: [compressed.dataUrl] });
      Alert.alert("ثبت شد", phase === "BEFORE" ? "عکس بارگیری ثبت شد" : "عکس تخلیه ثبت شد");
      onDone();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (status: "IN_PROGRESS" | "AWAITING_CUSTOMER_APPROVAL") => {
    setBusy(true);
    try {
      await apiPost(`/api/vanetbar/orders/${trip.id}/status`, { status });
      Alert.alert("انجام شد", status === "IN_PROGRESS" ? "سفر شروع شد" : "تخلیه ثبت شد — در انتظار تأیید مشتری");
      onDone();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{trip.orderNumber}</Text>
      <Text style={styles.cardBody}>
        {trip.payload.originArea} → {trip.payload.destinationArea} · {trip.payload.loadTypeLabel}
        {trip.payload.timeWindowLabel ? ` · ${trip.payload.timeWindowLabel}` : ""}
      </Text>
      <Text style={styles.okText}>{TRANSPORT_TRIP_STATUS_FA[trip.status] ?? trip.status}</Text>
      <Text style={styles.cardBody}>مبلغ سفر: {money(trip.escrowAmount)}</Text>
      {trip.contactLocked ? (
        <Text style={styles.hint}>🔒 شماره و نشانی مشتری پس از پرداخت امانی باز می‌شود</Text>
      ) : (
        <View style={styles.contactBox}>
          <Text style={styles.contactText}>{trip.customerContact?.name}</Text>
          <Text style={styles.contactText}>شماره: {trip.customerContact?.phone}</Text>
          {trip.customerContact?.area ? <Text style={styles.contactText}>محله: {trip.customerContact.area}</Text> : null}
        </View>
      )}

      {trip.status === "INSTALLER_ACCEPTED" || trip.status === "PAID" || trip.status === "SCHEDULED" ? (
        <View style={styles.rowGap}>
          <PrimaryButton label={`عکس بارگیری (${toPersianDigits(trip.photosBefore)})`} onPress={() => void pickAndUpload("BEFORE")} disabled={busy} />
          <PrimaryButton label="شروع سفر" onPress={() => void setStatus("IN_PROGRESS")} disabled={busy} />
        </View>
      ) : null}
      {trip.status === "IN_PROGRESS" ? (
        <View style={styles.rowGap}>
          <PrimaryButton label={`عکس تخلیه (${toPersianDigits(trip.photosAfter)})`} onPress={() => void pickAndUpload("AFTER")} disabled={busy} />
          <PrimaryButton label="پایان سفر و اعلام تخلیه" onPress={() => void setStatus("AWAITING_CUSTOMER_APPROVAL")} disabled={busy} />
        </View>
      ) : null}
      <Text style={styles.hint}>{transportPhotoHintFa(1, 1)}</Text>
    </View>
  );
}

/* ─────────── تب پروفایل نقلیه ─────────── */

interface VanetbarProfileData {
  profile: {
    vehicle: {
      type: string | null;
      plateNumber: string | null;
      loadCapacityKg: number | null;
      dimensions: string | null;
      helperCount: number;
      insuranceExpiryDate: string | null;
      inspectionExpiryDate: string | null;
      docs: { license: string | null; vehicleCard: string | null; insurance: string | null; inspection: string | null };
      photoUrl: string | null;
    };
    serviceAreas: string[];
    verification: { verified: boolean; rejectionReason: string | null; required: boolean };
    expiryWarning: string | null;
  };
  options: { vehicleTypes: string[]; serviceAreas: string[]; maxDocKb: number };
}

function VanetbarProfile() {
  const [data, setData] = useState<VanetbarProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [vehicleType, setVehicleType] = useState("");
  const [plate, setPlate] = useState("");
  const [capacity, setCapacity] = useState("");
  const [dimensions, setDimensions] = useState("");
  const [helperCount, setHelperCount] = useState("0");
  const [areas, setAreas] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGet<VanetbarProfileData>("/api/vanetbar/profile");
      setData(result);
      setVehicleType(result.profile.vehicle.type ?? "");
      setPlate(result.profile.vehicle.plateNumber ?? "");
      setCapacity(result.profile.vehicle.loadCapacityKg ? String(result.profile.vehicle.loadCapacityKg) : "");
      setDimensions(result.profile.vehicle.dimensions ?? "");
      setHelperCount(String(result.profile.vehicle.helperCount ?? 0));
      setAreas(result.profile.serviceAreas);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setBusy(true);
    try {
      await apiPatch("/api/vanetbar/profile", {
        vehicleType,
        plateNumber: plate,
        loadCapacityKg: Number(capacity) || 0,
        vehicleDimensions: dimensions,
        helperCount: Number(helperCount) || 0,
        serviceAreas: areas,
      });
      Alert.alert("ذخیره شد", "پروفایل نقلیه به‌روزرسانی شد.");
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const uploadDoc = async (key: string) => {
    const result = await ImagePicker.launchImageLibraryAsync({ quality: 0.6 });
    if (result.canceled || result.assets.length === 0) return;
    try {
      const asset = result.assets[0];
      const compressed = await compressImageTo200KB(asset.uri);
      await apiPost("/api/vanetbar/vehicle-docs", { [key]: compressed.dataUrl });
      Alert.alert("ارسال شد", "مدرک ارسال شد — در انتظار تأیید مدیریت.");
      await load();
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    }
  };

  if (loading) return <SkeletonList rows={4} />;
  if (error || !data) return <HonestNotice title="خطا" body={error ?? "پروفایل در دسترس نیست."} />;

  const docs = data.profile.vehicle.docs;
  const docItems: { key: string; label: string; sent: boolean }[] = [
    { key: "license", label: "گواهینامه", sent: Boolean(docs.license) },
    { key: "vehicleCard", label: "کارت خودرو", sent: Boolean(docs.vehicleCard) },
    { key: "insurance", label: "بیمه", sent: Boolean(docs.insurance) },
    { key: "inspection", label: "معاینه فنی", sent: Boolean(docs.inspection) },
    { key: "vehiclePhoto", label: "عکس خودرو", sent: Boolean(data.profile.vehicle.photoUrl) },
  ];

  return (
    <View style={{ gap: SPACING.md }}>
      {data.profile.verification.verified ? (
        <HonestNotice title="تأییدشده" body="مدارک نقلیه تأیید شده — پروفایل شما در جستجو نمایش داده می‌شود." />
      ) : data.profile.verification.rejectionReason ? (
        <HonestNotice title="رد شد" body={`دلیل رد: ${data.profile.verification.rejectionReason} — پس از اصلاح دوباره ارسال کنید.`} />
      ) : (
        <HonestNotice title="در انتظار تأیید" body={VEHICLE_VERIFICATION_FA.PENDING} />
      )}
      {data.profile.expiryWarning ? <HonestNotice title="هشدار انقضا" body={data.profile.expiryWarning} /> : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>مشخصات وسیلهٔ نقلیه</Text>
        <Text style={styles.fieldLabel}>نوع خودرو</Text>
        <View style={styles.chipWrap}>
          {data.options.vehicleTypes.map((type) => (
            <Pressable
              key={type}
              accessibilityRole="button"
              onPress={() => setVehicleType(type)}
              style={[styles.chip, vehicleType === type && styles.chipActive]}
            >
              <Text style={[styles.chipText, vehicleType === type && styles.chipTextActive]}>{type}</Text>
            </Pressable>
          ))}
        </View>
        <AppTextField label="پلاک ایرانی — نمونه: ۱۲ ب ۳۴۵ ایران ۲۱" value={plate} onChangeText={setPlate} />
        <AppTextField label="ظرفیت بار (کیلوگرم)" value={capacity} onChangeText={setCapacity} keyboardType="numeric" />
        <AppTextField label="تعداد کمک‌کار" value={helperCount} onChangeText={setHelperCount} keyboardType="numeric" />
        <AppTextField label="ابعاد بار" value={dimensions} onChangeText={setDimensions} />
        <Text style={styles.fieldLabel}>محدودهٔ کاری — حداقل یک محدوده برای فعال شدن در جستجو</Text>
        <View style={styles.chipWrap}>
          {data.options.serviceAreas.map((area) => {
            const active = areas.includes(area);
            return (
              <Pressable
                key={area}
                accessibilityRole="button"
                onPress={() => setAreas((prev) => (active ? prev.filter((a) => a !== area) : [...prev, area]))}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{area}</Text>
              </Pressable>
            );
          })}
        </View>
        <PrimaryButton label={busy ? "در حال ذخیره…" : "ذخیرهٔ پروفایل نقلیه"} onPress={() => void save()} disabled={busy} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>مدارک وسیلهٔ نقلیه</Text>
        {docItems.map((doc) => (
          <Pressable
            key={doc.key}
            accessibilityRole="button"
            onPress={() => void uploadDoc(doc.key)}
            style={[styles.docRow, doc.sent && styles.docRowSent]}
          >
            <Text style={styles.docText}>{doc.sent ? "✅" : "⬆️"} {doc.label}</Text>
            <Text style={styles.hint}>{doc.sent ? "ارسال‌شده — برای تعویض بزنید" : "ارسال نشده"}</Text>
          </Pressable>
        ))}
      </View>

      <VanetbarRatingsWithUser />
      <ComplaintsSectionMobile />
    </View>
  );
}

const styles = StyleSheet.create({
  tabRow: { flexDirection: "row", gap: 6 },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#fff",
    minHeight: 56,
  },
  tabActive: { backgroundColor: COLORS.amberBg, borderColor: COLORS.amberBg },
  tabLabel: { fontSize: 11, fontWeight: "800", color: COLORS.slateLight },
  sectionTitle: { fontSize: 14, fontWeight: "800", color: COLORS.navy },
  card: {
    backgroundColor: "#fff",
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  cardTitle: { fontSize: 13.5, fontWeight: "800", color: COLORS.navy },
  cardBody: { fontSize: 12.5, color: COLORS.slateLight, lineHeight: 20 },
  okText: { fontSize: 12.5, fontWeight: "800", color: "#047857" },
  hint: { fontSize: 11, color: "#94A3B8", lineHeight: 16 },
  mutedText: { fontSize: 12, color: "#94A3B8", textAlign: "center" },
  linkButton: { alignSelf: "flex-start", paddingVertical: 4, paddingHorizontal: 8 },
  linkText: { fontSize: 12.5, fontWeight: "800", color: COLORS.amberText, textDecorationLine: "underline" },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: COLORS.slateLight, marginTop: SPACING.xs },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#fff",
  },
  chipActive: { backgroundColor: COLORS.amberBg, borderColor: COLORS.amberBg },
  chipText: { fontSize: 12, fontWeight: "700", color: COLORS.slateLight },
  chipTextActive: { color: "#fff" },
  rowGap: { flexDirection: "row", gap: 8, marginTop: SPACING.xs },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statBox: {
    flexGrow: 1,
    flexBasis: "47%",
    backgroundColor: "#fff",
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: SPACING.md,
    gap: 6,
  },
  statLabel: { fontSize: 11.5, fontWeight: "700", color: COLORS.slateLight },
  statValue: { fontSize: 15, fontWeight: "800", color: COLORS.navy },
  contactBox: { backgroundColor: "#F8FAFC", borderRadius: RADII.md, padding: SPACING.sm, gap: 2 },
  contactText: { fontSize: 12.5, color: COLORS.navy, fontWeight: "700" },
  docRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: RADII.md,
    padding: SPACING.sm,
  },
  docRowSent: { borderColor: "#A7F3D0", backgroundColor: "#ECFDF5" },
  docText: { fontSize: 12.5, fontWeight: "700", color: COLORS.navy },
});


/** بیلد 028 — بخش امتیازها با شناسهٔ کاربر از نشست (اصلاح تایپ) */
function VanetbarRatingsWithUser() {
  const { user } = useSession();
  if (!user) return null;
  return <PanelRatingsSectionMobile role="installer" userId={user.id} />;
}
