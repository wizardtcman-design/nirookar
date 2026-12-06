import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { COLORS, RADII, SPACING } from "./theme";
import { apiGet, apiPost, connectionErrorMessage } from "./lib/api-client";
import { emitPushReask } from "./push-onboarding";
import { formatJalaliDateTime } from "./orders-shared";
import { compressImageTo200KB } from "./image-compressor";
import * as ImagePicker from "expo-image-picker";

/**
 * چت امن موبایل — بیلد ۰۱۸ (قانون طلایی همگام‌سازی: ۱۰۰٪ هم‌تراز با وب).
 *
 * - «گفتگوهای من» سه نقش (مشتری/نصاب/فروشگاه) با Badge خوانده‌نشده
 * - صفحه گفتگو: حباب پیام، آواتار، تایم‌استمپ شمسی، نشانگر ارسال/دیده‌شده
 * - بنر سانسور: قبل از امانی «🔒 سانسور فعال» / پس از امانی «✅ چت آزاد»
 * - ارسال عکس با دوربین/گالری + فشرده‌ساز تضمینی ۲۰۰KB مشترک
 * - polling زنده با فاصله settings.chat.pollIntervalSeconds (پیش‌فرض ۳ ثانیه)
 * - متن اصلی هرگز نمایش داده نمی‌شود — سرور همیشه متن پس از سانسور می‌دهد
 */

/* ─────────── قرارداد API — یکسان با وب (src/services/chat-api.ts) ─────────── */

export interface ChatThreadItem {
  id: string;
  orderId: string | null;
  peerRole: "INSTALLER" | "SHOP";
  peerId: string;
  peerName: string;
  peerAvatar: string;
  status: string;
  unlocked: boolean;
  lastMessagePreview: string | null;
  lastMessageAt: string | null;
  unreadCount: number;
  createdAt: string;
}

export interface ChatMessageItem {
  id: string;
  senderId: string;
  senderRole: string;
  body: string | null;
  attachmentUrl: string | null;
  attachmentSizeKb: number | null;
  censorStatus: string;
  readAt: string | null;
  createdAt: string;
  mine: boolean;
}

export interface ChatThreadSettings {
  maxMessageLength: number;
  maxAttachmentKb: number;
  pollIntervalSeconds: number;
  censorActive: boolean;
  unlockOnEscrow: boolean;
}

const SENDER_ROLE_LABEL: Record<string, string> = {
  CUSTOMER: "مشتری",
  INSTALLER: "نصاب",
  SHOP: "فروشگاه",
  SYSTEM: "نیروکار",
};

/* ─────────── سرویس چت ─────────── */

async function listThreads(): Promise<{ threads: ChatThreadItem[]; totalUnread: number; settings: ChatThreadSettings & Record<string, unknown> }> {
  return apiGet("/api/chat/threads");
}

async function openThread(peerRole: "INSTALLER" | "SHOP", peerId: string): Promise<ChatThreadItem> {
  const result = await apiPost<{ ok: boolean; thread: ChatThreadItem; created: boolean }>("/api/chat/threads", {
    peerRole,
    peerId,
  });
  return result.thread;
}

async function getThread(threadId: string): Promise<{ thread: ChatThreadItem & { customerName: string }; settings: ChatThreadSettings; messages: ChatMessageItem[] }> {
  return apiGet(`/api/chat/threads/${encodeURIComponent(threadId)}?limit=40`);
}

async function sendMessage(
  threadId: string,
  body: string,
): Promise<{ message: ChatMessageItem; censor: { wasCensored: boolean; warning: string | null }; unlocked: boolean }> {
  return apiPost(`/api/chat/threads/${encodeURIComponent(threadId)}/messages`, { body });
}

async function sendAttachment(threadId: string, attachmentUrl: string): Promise<{ message: ChatMessageItem; sizeKb: number }> {
  return apiPost(`/api/chat/threads/${encodeURIComponent(threadId)}/attachments`, { attachmentUrl, body: "" });
}

async function markRead(threadId: string): Promise<void> {
  await apiPost(`/api/chat/threads/${encodeURIComponent(threadId)}/read`).catch(() => undefined);
}

/* ─────────── هوک شمارنده خوانده‌نشده — Badge نوار پایین ─────────── */

export function useChatUnreadCount(pollSeconds: number = 15): number {
  const [totalUnread, setTotalUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      try {
        const result = await listThreads();
        if (!cancelled) setTotalUnread(result.totalUnread ?? 0);
      } catch {
        /* بی‌صدا — Badge اختیاری است */
      }
    }
    void poll();
    const timer = setInterval(poll, Math.max(10, pollSeconds) * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pollSeconds]);

  return totalUnread;
}

/* ─────────── صفحه گفتگو ─────────── */

interface ConversationProps {
  threadId: string;
  onBack: () => void;
}

function ChatConversationScreen({ threadId, onBack }: ConversationProps) {
  const [thread, setThread] = useState<(ChatThreadItem & { customerName?: string }) | null>(null);
  const [settings, setSettings] = useState<ChatThreadSettings | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const listRef = useRef<FlatList<ChatMessageItem> | null>(null);
  const lastIdRef = useRef<string | null>(null);
  const pollSecondsRef = useRef(3);

  const load = useCallback(
    async (silent: boolean = false) => {
      if (!silent) setLoading(true);
      try {
        const result = await getThread(threadId);
        setThread(result.thread as ChatThreadItem & { customerName?: string });
        setSettings(result.settings);
        pollSecondsRef.current = Math.max(2, result.settings.pollIntervalSeconds);
        setMessages((previous) => {
          const known = new Set(previous.map((message) => message.id));
          const merged = [...previous, ...result.messages.filter((message) => !known.has(message.id))];
          merged.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
          return merged;
        });
        setLoadError(null);
        const newest = result.messages.at(-1)?.id ?? null;
        if (newest && newest !== lastIdRef.current) {
          lastIdRef.current = newest;
        }
      } catch (error) {
        if (!silent) setLoadError(connectionErrorMessage(error));
      } finally {
        setLoading(false);
      }
    },
    [threadId],
  );

  useEffect(() => {
    void load(false);
    const timer = setInterval(() => void load(true), pollSecondsRef.current * 1000);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    void markRead(threadId);
  }, [threadId, messages.length]);

  const unlocked = thread?.unlocked ?? false;

  async function handleSend() {
    const text = draft.trim();
    if (!text || sending) return;
    if (text.length > (settings?.maxMessageLength ?? 2000)) {
      return;
    }
    setSending(true);
    try {
      const result = await sendMessage(threadId, text);
      /* بیلد 028 (S9) — پس از اولین پیام موفق، یک بار دیگر اجازهٔ اعلان پرسیده می‌شود */
      emitPushReask();
      setDraft("");
      setMessages((previous) => [...previous, result.message]);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (error) {
      setLoadError(connectionErrorMessage(error));
    } finally {
      setSending(false);
    }
  }

  async function handlePickImage(useCamera: boolean) {
    if (uploading) return;
    setUploading(true);
    try {
      const permission = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setLoadError("دسترسی به تصویر داده نشده است.");
        return;
      }
      const result = useCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.6 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.6 });
      if (result.canceled || result.assets.length === 0) return;
      const compressed = await compressImageTo200KB(result.assets[0].uri);
      const response = await sendAttachment(threadId, compressed.dataUrl);
      setMessages((previous) => [...previous, response.message]);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "پردازش تصویر ناموفق بود");
    } finally {
      setUploading(false);
    }
  }

  const sorted = useMemo(() => [...messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), [messages]);

  return (
    <View style={styles.conversationRoot}>
      {/* سرصفحه */}
      <View style={styles.convHeader}>
        <Pressable accessibilityRole="button" accessibilityLabel="بازگشت به گفتگوها" onPress={onBack} style={styles.convBack} hitSlop={8}>
          <Ionicons name="arrow-forward" size={22} color={COLORS.navy} />
        </Pressable>
        <View style={styles.convAvatarSmall}>
          <Text style={styles.convAvatarEmoji}>{thread?.peerAvatar ?? "💬"}</Text>
        </View>
        <View style={styles.convHeaderInfo}>
          <Text style={styles.convHeaderName}>{thread?.peerName ?? "گفتگو"}</Text>
          <Text style={styles.convHeaderSub}>
            {SENDER_ROLE_LABEL[thread?.peerRole ?? ""] ?? ""} {unlocked ? "— چت آزاد" : "— چت امن"}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="به‌روزرسانی" onPress={() => void load(true)} hitSlop={8}>
          <Ionicons name="refresh" size={18} color={COLORS.textSecondary} />
        </Pressable>
      </View>

      {/* بنر سانسور — عیناً طبق دستور مالک */}
      {unlocked ? (
        <View style={styles.bannerUnlocked}>
          <Text style={styles.bannerUnlockedText}>✅ چت آزاد — پرداخت امانی انجام شده.</Text>
        </View>
      ) : (
        <View style={styles.bannerCensored}>
          <Text style={styles.bannerCensoredText}>
            🔒 برای امنیت و گارانتی کار، تا قبل از پرداخت امانی شماره تلفن و آیدی شبکه‌های اجتماعی سانسور می‌شود. پس از پرداخت امانی، چت آزاد می‌شود.
          </Text>
        </View>
      )}

      {loadError ? (
        <View style={styles.convError}>
          <Text style={styles.convErrorText}>{loadError}</Text>
          <Pressable accessibilityRole="button" onPress={() => void load(false)} style={styles.convRetry}>
            <Text style={styles.convRetryText}>تلاش دوباره</Text>
          </Pressable>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.convLoading}>
          <ActivityIndicator size="large" color={COLORS.teal} />
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={sorted}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.convList}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          renderItem={({ item }) => {
            if (item.senderRole === "SYSTEM") {
              return (
                <View style={styles.systemBubble}>
                  <Text style={styles.systemBubbleText}>{item.body ?? ""}</Text>
                  <Text style={styles.systemBubbleDate}>{formatJalaliDateTime(item.createdAt)}</Text>
                </View>
              );
            }
            return (
              <View style={[styles.bubbleRow, item.mine ? styles.bubbleRowMine : styles.bubbleRowPeer]}>
                <View style={[styles.bubbleAvatar, item.mine ? styles.bubbleAvatarMine : styles.bubbleAvatarPeer]}>
                  <Text style={styles.bubbleAvatarEmoji}>{item.mine ? "🙂" : thread?.peerAvatar ?? "👤"}</Text>
                </View>
                <View style={[styles.bubble, item.mine ? styles.bubbleMine : styles.bubblePeer]}>
                  {item.body ? (
                    <Text style={[styles.bubbleBody, item.mine ? styles.bubbleBodyMine : null]}>{item.body}</Text>
                  ) : null}
                  {item.attachmentUrl ? (
                    <Image source={{ uri: item.attachmentUrl }} style={styles.bubbleImage} resizeMode="cover" />
                  ) : null}
                  <View style={styles.bubbleMetaRow}>
                    <Text style={[styles.bubbleMeta, item.mine ? styles.bubbleMetaMine : null]}>
                      {formatJalaliDateTime(item.createdAt)}
                    </Text>
                    {item.mine ? (
                      <Text style={[styles.bubbleMeta, item.mine ? styles.bubbleMetaMine : null]}>
                        {item.readAt ? "✅✅" : "✅"}
                      </Text>
                    ) : (
                      <Text style={styles.bubbleMeta}>🛡️</Text>
                    )}
                  </View>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.convEmpty}>
              <Text style={styles.convEmptyText}>اولین پیام این گفتگو را بفرستید</Text>
            </View>
          }
        />
      )}

      {/* نوار ارسال */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 40 : 0}>
        <View style={styles.inputBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="پیوست عکس از گالری"
            onPress={() => void handlePickImage(false)}
            style={styles.attachButton}
            disabled={uploading}
          >
            {uploading ? <ActivityIndicator size="small" color={COLORS.teal} /> : <Ionicons name="image-outline" size={20} color={COLORS.textSecondary} />}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="گرفتن عکس با دوربین"
            onPress={() => void handlePickImage(true)}
            style={styles.attachButton}
            disabled={uploading}
          >
            <Ionicons name="camera-outline" size={20} color={COLORS.textSecondary} />
          </Pressable>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder={unlocked ? "پیام خود را بنویسید…" : "پیام امن — شماره و آیدی سانسور می‌شود…"}
            placeholderTextColor={COLORS.textMuted}
            multiline
            maxLength={settings?.maxMessageLength ?? 2000}
            textAlign="right"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ارسال پیام"
            onPress={() => void handleSend()}
            style={[styles.sendButton, (!draft.trim() || sending) && styles.sendButtonDisabled]}
            disabled={!draft.trim() || sending}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Ionicons name="send" size={18} color="#ffffff" style={styles.sendIcon} />
            )}
          </Pressable>
        </View>
        <Text style={styles.inputHint}>
          {unlocked ? "چت آزاد — پرداخت امانی انجام شده" : `سانسور فعال است — طول پیام حداکثر ${settings?.maxMessageLength ?? 2000} کاراکتر`}
        </Text>
      </KeyboardAvoidingView>
    </View>
  );
}

/* ─────────── تب «گفتگوهای من» — سه نقش ─────────── */

export function ChatThreadsSection({ roleLabel }: { roleLabel?: string }) {
  const [threads, setThreads] = useState<ChatThreadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [pollSeconds, setPollSeconds] = useState(3);
  const [totalUnread, setTotalUnread] = useState(0);

  const load = useCallback(async (silent: boolean = false) => {
    if (!silent) setLoading(true);
    try {
      const result = await listThreads();
      setThreads(result.threads ?? []);
      setTotalUnread(result.totalUnread ?? 0);
      setPollSeconds(Math.max(2, result.settings?.pollIntervalSeconds ?? 3));
      setError(null);
    } catch (loadError) {
      if (!silent) setError(connectionErrorMessage(loadError));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
    const timer = setInterval(() => void load(true), pollSeconds * 1000);
    return () => clearInterval(timer);
  }, [load, pollSeconds]);

  return (
    <View>
      <Modal visible={openThreadId !== null} animationType="slide" onRequestClose={() => setOpenThreadId(null)}>
        {openThreadId ? (
          <ChatConversationScreen
            threadId={openThreadId}
            onBack={() => {
              setOpenThreadId(null);
              void load(true);
            }}
          />
        ) : null}
      </Modal>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>💬 گفتگوهای من</Text>
        <Text style={styles.sectionSubtitle}>
          {roleLabel ? `گفتگوهای امن ${roleLabel} در نیروکار` : "گفتگوهای امن با نصاب‌ها و فروشگاه‌ها"}
          {totalUnread > 0 ? ` — ${totalUnread} پیام خوانده‌نشده` : ""}
        </Text>
      </View>

      {loading ? (
        <View style={styles.listLoading}>
          <ActivityIndicator size="large" color={COLORS.teal} />
        </View>
      ) : error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => void load(false)} style={styles.retryButton}>
            <Text style={styles.retryText}>تلاش دوباره</Text>
          </Pressable>
        </View>
      ) : threads.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyEmoji}>💬</Text>
          <Text style={styles.emptyTitle}>هنوز گفتگویی ندارید</Text>
          <Text style={styles.emptyHint}>
            از پروفایل نصاب‌ها با دکمه «شروع گفتگو» اولین پیام امن خود را بفرستید. سانسور شماره و آیدی تا پرداخت امانی فعال است.
          </Text>
        </View>
      ) : (
        <View style={styles.threadList}>
          {threads.map((thread) => (
            <Pressable
              key={thread.id}
              accessibilityRole="button"
              accessibilityLabel={`گفتگو با ${thread.peerName}`}
              onPress={() => setOpenThreadId(thread.id)}
              style={({ pressed }) => [styles.threadRow, pressed && { opacity: 0.9 }]}
            >
              <View style={styles.threadAvatar}>
                <Text style={styles.threadAvatarEmoji}>{thread.peerAvatar}</Text>
              </View>
              <View style={styles.threadInfo}>
                <View style={styles.threadTopRow}>
                  <Text style={styles.threadName}>{thread.peerName}</Text>
                  {thread.unreadCount > 0 ? (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadBadgeText}>{thread.unreadCount}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.threadPreview} numberOfLines={1}>
                  {thread.lastMessagePreview ?? "گفتگوی تازه — هنوز پیامی نیست"}
                </Text>
                <View style={styles.threadBottomRow}>
                  <Text style={styles.threadDate}>{thread.lastMessageAt ? formatJalaliDateTime(thread.lastMessageAt) : ""}</Text>
                  <Text style={[styles.threadState, thread.unlocked ? styles.threadStateFree : styles.threadStateLocked]}>
                    {thread.unlocked ? "✅ چت آزاد" : "🔒 سانسور فعال"}
                  </Text>
                </View>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

/* ─────────── دکمه «شروع گفتگو» — پروفایل عمومی نصاب/فروشگاه ─────────── */

export function StartChatButton({
  peerRole,
  peerId,
  peerName,
}: {
  peerRole: "INSTALLER" | "SHOP";
  peerId: string;
  peerName: string;
}) {
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const thread = await openThread(peerRole, peerId);
      setOpenThreadId(thread.id);
    } catch (startError) {
      setError(connectionErrorMessage(startError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      <Modal visible={openThreadId !== null} animationType="slide" onRequestClose={() => setOpenThreadId(null)}>
        {openThreadId ? <ChatConversationScreen threadId={openThreadId} onBack={() => setOpenThreadId(null)} /> : null}
      </Modal>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`شروع گفتگو با ${peerName}`}
        onPress={() => void start()}
        disabled={busy}
        style={({ pressed }) => [styles.startChatButton, pressed && { opacity: 0.9 }]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={COLORS.navy} />
        ) : (
          <Ionicons name="chatbubbles-outline" size={16} color={COLORS.navy} />
        )}
        <Text style={styles.startChatText}>شروع گفتگو با {peerName}</Text>
      </Pressable>
      {error ? <Text style={styles.startChatError}>{error}</Text> : null}
    </View>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  sectionHeader: { marginBottom: SPACING.sm },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: COLORS.navy },
  sectionSubtitle: { marginTop: 2, fontSize: 11.5, color: COLORS.textSecondary, lineHeight: 18 },
  listLoading: { paddingVertical: 40, alignItems: "center" },
  errorCard: { borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.danger, backgroundColor: "#fef2f2", padding: SPACING.md },
  errorText: { color: "#b91c1c", fontSize: 12.5, fontWeight: "700", lineHeight: 20, textAlign: "right" },
  retryButton: { marginTop: SPACING.sm, borderRadius: RADII.md, backgroundColor: "#b91c1c", paddingVertical: 10, alignItems: "center" },
  retryText: { color: "#ffffff", fontSize: 12.5, fontWeight: "800" },
  emptyCard: { borderRadius: RADII.lg, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, padding: SPACING.lg, alignItems: "center" },
  emptyEmoji: { fontSize: 28 },
  emptyTitle: { marginTop: SPACING.sm, fontSize: 13.5, fontWeight: "800", color: COLORS.navy },
  emptyHint: { marginTop: 4, fontSize: 12, color: COLORS.textSecondary, lineHeight: 20, textAlign: "center" },
  threadList: { gap: SPACING.sm },
  threadRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.md, borderRadius: RADII.lg, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, padding: SPACING.md },
  threadAvatar: { width: 44, height: 44, borderRadius: RADII.md, backgroundColor: COLORS.tealLight, alignItems: "center", justifyContent: "center" },
  threadAvatarEmoji: { fontSize: 20 },
  threadInfo: { flex: 1 },
  threadTopRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  threadName: { fontSize: 13.5, fontWeight: "800", color: COLORS.navy, flexShrink: 1 },
  unreadBadge: { backgroundColor: COLORS.teal, borderRadius: 999, minWidth: 20, paddingHorizontal: 6, paddingVertical: 2, alignItems: "center" },
  unreadBadgeText: { color: "#ffffff", fontSize: 10.5, fontWeight: "800" },
  threadPreview: { marginTop: 2, fontSize: 12, color: COLORS.text, textAlign: "right" },
  threadBottomRow: { marginTop: 2, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" },
  threadDate: { fontSize: 10.5, color: COLORS.textMuted },
  threadState: { fontSize: 10.5, fontWeight: "800" },
  threadStateFree: { color: "#059669" },
  threadStateLocked: { color: "#b45309" },

  /* صفحه گفتگو */
  conversationRoot: { flex: 1, backgroundColor: COLORS.bg },
  convHeader: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: 10, backgroundColor: COLORS.white, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  convBack: { width: 36, height: 36, borderRadius: RADII.md, alignItems: "center", justifyContent: "center" },
  convAvatarSmall: { width: 40, height: 40, borderRadius: RADII.md, backgroundColor: COLORS.tealLight, alignItems: "center", justifyContent: "center" },
  convAvatarEmoji: { fontSize: 18 },
  convHeaderInfo: { flex: 1 },
  convHeaderName: { fontSize: 14, fontWeight: "800", color: COLORS.navy },
  convHeaderSub: { fontSize: 11, color: COLORS.textSecondary },
  bannerCensored: { backgroundColor: COLORS.amberBg, borderBottomWidth: 1, borderBottomColor: COLORS.amberBorder, paddingHorizontal: SPACING.md, paddingVertical: 8 },
  bannerCensoredText: { fontSize: 11.5, fontWeight: "700", color: COLORS.amberText, lineHeight: 20, textAlign: "center" },
  bannerUnlocked: { backgroundColor: "#ecfdf5", borderBottomWidth: 1, borderBottomColor: "#a7f3d0", paddingHorizontal: SPACING.md, paddingVertical: 8 },
  bannerUnlockedText: { fontSize: 12, fontWeight: "800", color: "#047857", textAlign: "center" },
  convError: { margin: SPACING.md, borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.danger, backgroundColor: "#fef2f2", padding: SPACING.md, alignItems: "center" },
  convErrorText: { color: "#b91c1c", fontSize: 12.5, fontWeight: "700", textAlign: "center" },
  convRetry: { marginTop: SPACING.sm, borderRadius: RADII.md, backgroundColor: "#b91c1c", paddingVertical: 8, paddingHorizontal: 20 },
  convRetryText: { color: "#ffffff", fontSize: 12.5, fontWeight: "800" },
  convLoading: { flex: 1, alignItems: "center", justifyContent: "center" },
  convList: { padding: SPACING.md, gap: SPACING.sm },
  convEmpty: { alignItems: "center", paddingVertical: 40 },
  convEmptyText: { fontSize: 12.5, color: COLORS.textMuted },

  systemBubble: { alignSelf: "center", maxWidth: "88%", borderRadius: RADII.md, borderWidth: 1, borderColor: "#c4b5fd", backgroundColor: "#f5f3ff", paddingHorizontal: SPACING.md, paddingVertical: 8, marginVertical: 4 },
  systemBubbleText: { fontSize: 12, fontWeight: "700", color: "#6d28d9", lineHeight: 20, textAlign: "center" },
  systemBubbleDate: { marginTop: 4, fontSize: 10, color: "#a78bfa", textAlign: "center" },

  bubbleRow: { flexDirection: "row-reverse", alignItems: "flex-end", gap: 8 },
  bubbleRowMine: { flexDirection: "row-reverse" },
  bubbleRowPeer: { flexDirection: "row" },
  bubbleAvatar: { width: 32, height: 32, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  bubbleAvatarMine: { backgroundColor: COLORS.tealLight },
  bubbleAvatarPeer: { backgroundColor: COLORS.slateLight },
  bubbleAvatarEmoji: { fontSize: 13 },
  bubble: { maxWidth: "78%", borderRadius: RADII.lg, paddingHorizontal: 12, paddingVertical: 9 },
  bubbleMine: { backgroundColor: COLORS.teal, borderTopRightRadius: 6, alignSelf: "flex-end" },
  bubblePeer: { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.border, borderTopLeftRadius: 6 },
  bubbleBody: { fontSize: 13.5, lineHeight: 22, color: COLORS.text, textAlign: "right" },
  bubbleBodyMine: { color: "#ffffff" },
  bubbleImage: { width: 220, height: 170, borderRadius: RADII.md, marginTop: 4 },
  bubbleMetaRow: { marginTop: 4, flexDirection: "row-reverse", gap: 6, alignItems: "center" },
  bubbleMeta: { fontSize: 10, color: COLORS.textMuted },
  bubbleMetaMine: { color: "rgba(255,255,255,0.85)" },

  inputBar: { flexDirection: "row-reverse", alignItems: "flex-end", gap: 8, paddingHorizontal: SPACING.md, paddingVertical: 8, backgroundColor: COLORS.white, borderTopWidth: 1, borderTopColor: COLORS.border },
  attachButton: { width: 40, height: 40, borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.border, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, minHeight: 42, maxHeight: 110, borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.slateLight, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5, color: COLORS.text },
  sendButton: { width: 42, height: 42, borderRadius: RADII.md, backgroundColor: COLORS.teal, alignItems: "center", justifyContent: "center" },
  sendButtonDisabled: { opacity: 0.5 },
  sendIcon: { transform: [{ scaleX: -1 }] },
  inputHint: { textAlign: "center", fontSize: 10, color: COLORS.textMuted, paddingBottom: 8, backgroundColor: COLORS.white },

  /* دکمه شروع گفتگو */
  startChatButton: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, borderRadius: RADII.lg, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.white, paddingHorizontal: SPACING.md },
  startChatText: { fontSize: 12.5, fontWeight: "800", color: COLORS.navy },
  startChatError: { marginTop: 6, fontSize: 11, color: COLORS.danger, textAlign: "center" },
});
