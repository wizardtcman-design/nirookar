import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useCallback, useEffect, useMemo, useState } from "react";

import { apiGet, apiPost, apiPatch, apiDelete, connectionErrorMessage } from "./lib/api-client";
import { COLORS, RADII, SPACING } from "./theme";
import { PrimaryButton, SkeletonList } from "./ui";
import { toPersianDigits } from "@shared/installer-catalog";
import { AVAILABLE_TRADES } from "@shared/trades";
import { AVAILABLE_SHOP_CATEGORIES } from "@shared/shop-categories";
import { compressImageTo200KB } from "./image-compressor";
import * as ImagePicker from "expo-image-picker";

/**
 * بخش «📢 آگهی‌های مشتریان» موبایل — بیلد 020 (دستور مالک، بخش ۷ و ۱۰).
 *
 * هم‌ساخت کامل وب:
 *  - لیست عمومی آگهی‌های OPEN با فیلتر چیپ (شغل + دسته فروشگاه) و مرتب‌سازی
 *  - تب «آگهی‌های من» برای مشتری (هر سه وضعیت) + ثبت آگهی جدید با فشرده‌ساز ۲۰۰KB
 *  - جزئیات آگهی در مودال + «💬 گفتگو با مشتری» و «✋ اعلام آمادگی» (چت امن ۰۱۸)
 *  - مدیریت مالک: ویرایش / انجام شد / بستن / حذف
 * ⚠️ قانون ضد تبانی: هیچ شماره تماسی در مدل آگهی نیست.
 */

export interface MobilePostCard {
  id: string;
  title: string;
  excerpt: string;
  tags: { type: "trade" | "shopCategory"; code: string; title: string }[];
  budget: number | null;
  budgetLabel: string;
  city: string;
  neighborhood: string | null;
  photoCover: string | null;
  customerInitial: string;
  ageLabel: string;
  status: "OPEN" | "CLOSED" | "FULFILLED";
  createdAt: string;
}

interface PostsListResponse {
  ok: boolean;
  posts: MobilePostCard[];
  total: number;
  error?: string;
}

interface PostDetailResponse {
  ok: boolean;
  post: MobilePostCard;
  description: string;
  photos: string[];
  isOwner: boolean;
  error?: string;
}

type PostsSort = "newest" | "budgetHigh" | "budgetLow";

const SORT_OPTIONS: readonly { id: PostsSort; label: string }[] = [
  { id: "newest", label: "جدیدترین" },
  { id: "budgetHigh", label: "بودجه بالاتر" },
  { id: "budgetLow", label: "بودجه پایین‌تر" },
];

const STATUS_FA: Readonly<Record<MobilePostCard["status"], string>> = {
  OPEN: "فعال",
  CLOSED: "بسته‌شده",
  FULFILLED: "انجام‌شده",
};

/* ─────────── کارت آگهی موبایل — مشترک بین لیست/خانه/سرچ ─────────── */

export function MobilePostCardItem({
  post,
  onPress,
  showStatus,
}: {
  post: {
    id: string;
    title: string;
    excerpt: string;
    tags: { type: "trade" | "shopCategory"; code: string; title: string }[];
    budgetLabel?: string;
    city: string;
    photoCover?: string | null;
    customerInitial: string;
    ageLabel: string;
    status?: MobilePostCard["status"];
  };
  onPress: () => void;
  showStatus?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`جزئیات آگهی ${post.title}`}
      onPress={onPress}
      style={({ pressed }) => [styles.postCard, pressed && { opacity: 0.93 }]}
    >
      <View style={styles.postCoverWrap}>
        {post.photoCover ? (
          <Image source={{ uri: post.photoCover }} style={styles.postCoverImage} />
        ) : (
          <Ionicons name="megaphone-outline" size={20} color={COLORS.teal} />
        )}
      </View>
      <View style={styles.postBody}>
        <View style={styles.postTitleRow}>
          <Text style={styles.postTitle} numberOfLines={1}>{post.title}</Text>
          {showStatus && post.status && post.status !== "OPEN" ? (
            <View style={[styles.postStatusChip, post.status === "FULFILLED" ? styles.postStatusFulfilled : styles.postStatusClosed]}>
              <Text style={styles.postStatusChipText}>{STATUS_FA[post.status]}</Text>
            </View>
          ) : null}
        </View>
        {post.tags.length > 0 ? (
          <View style={styles.postTagRow}>
            {post.tags.slice(0, 3).map((tag) => (
              <View key={`${tag.type}-${tag.code}`} style={styles.postTag}>
                <Text style={styles.postTagText}>
                  {tag.type === "trade" ? "🔧" : "🏪"} {tag.title}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        <Text style={styles.postExcerpt} numberOfLines={2}>{post.excerpt}</Text>
        <Text style={styles.postMeta} numberOfLines={1}>
          💰 {post.budgetLabel ?? "توافقی"} — 📍 {post.city} — 🕒 {post.ageLabel}
        </Text>
        <View style={styles.postCustomerRow}>
          <View style={styles.postInitial}>
            <Text style={styles.postInitialText}>{post.customerInitial}</Text>
          </View>
          <Text style={styles.postCustomerText}>مشتری نیروکار</Text>
        </View>
      </View>
    </Pressable>
  );
}

/* ─────────── بخش کامل آگهی‌ها ─────────── */

export function CustomerPostsSection({ role }: { role: "customer" | "installer" | "shop" }) {
  const [scope, setScope] = useState<"public" | "mine">("public");
  const [activeTag, setActiveTag] = useState("all");
  const [sort, setSort] = useState<PostsSort>("newest");
  const [posts, setPosts] = useState<MobilePostCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [detail, setDetail] = useState<{ id: string } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MobilePostCard | null>(null);
  const [editingDescription, setEditingDescription] = useState("");
  const [editingPhotos, setEditingPhotos] = useState<string[]>([]);

  const isCustomer = role === "customer";

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: string[] = [`sort=${sort}`, "pageSize=12"];
      if (activeTag !== "all") params.push(`tagCode=${encodeURIComponent(activeTag)}`);
      if (scope === "mine") {
        params.push("mine=1");
      } else {
        params.push("status=OPEN");
      }
      const data = await apiGet<PostsListResponse>(`/api/customer-posts?${params.join("&")}`);
      if (!data.ok) throw new Error(data.error ?? "خطا در دریافت آگهی‌ها");
      setPosts(data.posts);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [activeTag, sort, scope]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts, reloadKey]);

  function openCreate() {
    setEditing(null);
    setEditingDescription("");
    setEditingPhotos([]);
    setFormOpen(true);
  }

  return (
    <>
      {/* نوار scope + دکمه ثبت */}
      <View style={styles.scopeRow}>
        <View style={styles.scopeTabs}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: scope === "public" }}
            onPress={() => setScope("public")}
            style={({ pressed }) => [styles.scopeTab, scope === "public" && styles.scopeTabActive, pressed && { opacity: 0.9 }]}
          >
            <Text style={[styles.scopeTabText, scope === "public" && styles.scopeTabTextActive]}>📢 آگهی‌ها</Text>
          </Pressable>
          {isCustomer ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: scope === "mine" }}
              onPress={() => setScope("mine")}
              style={({ pressed }) => [styles.scopeTab, scope === "mine" && styles.scopeTabActive, pressed && { opacity: 0.9 }]}
            >
              <Text style={[styles.scopeTabText, scope === "mine" && styles.scopeTabTextActive]}>📋 آگهی‌های من</Text>
            </Pressable>
          ) : null}
        </View>
        {isCustomer ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="ثبت آگهی جدید"
            onPress={openCreate}
            style={({ pressed }) => [styles.createButton, pressed && { opacity: 0.9 }]}
          >
            <Ionicons name="add" size={16} color={COLORS.white} />
            <Text style={styles.createButtonText}>ثبت آگهی</Text>
          </Pressable>
        ) : null}
      </View>

      {/* چیپ‌های دسته */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipBar}>
        <Chip active={activeTag === "all"} label="همه" icon="✨" onPress={() => setActiveTag("all")} />
        {AVAILABLE_TRADES.map((trade) => (
          <Chip
            key={trade.key}
            active={activeTag === trade.key}
            label={trade.label}
            icon={trade.emoji ?? "🔧"}
            onPress={() => setActiveTag(trade.key)}
          />
        ))}
        {AVAILABLE_SHOP_CATEGORIES.map((category) => (
          <Chip
            key={category.code}
            active={activeTag === category.code}
            label={category.title}
            icon={category.icon}
            onPress={() => setActiveCategoryTag(category.code, setActiveTag)}
          />
        ))}
      </ScrollView>

      {/* مرتب‌سازی */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortChips}>
        {SORT_OPTIONS.map((option) => (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected: sort === option.id }}
            onPress={() => setSort(option.id)}
            style={({ pressed }) => [styles.sortChip, sort === option.id && styles.sortChipActive, pressed && { opacity: 0.9 }]}
          >
            <Text style={[styles.sortChipText, sort === option.id && styles.sortChipTextActive]}>{option.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* لیست */}
      {loading ? (
        <SkeletonList rows={4} />
      ) : error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable accessibilityRole="button" onPress={() => setReloadKey((key) => key + 1)} style={styles.retryButton}>
            <Text style={styles.retryButtonText}>تلاش دوباره</Text>
          </Pressable>
        </View>
      ) : posts.length === 0 ? (
        <View style={styles.emptyStateCard}>
          <Ionicons name="megaphone-outline" size={26} color={COLORS.textMuted} />
          <Text style={styles.emptyStateTitle}>
            {scope === "mine" ? "هنوز آگهی‌ای ثبت نکرده‌اید." : "هنوز آگهی فعالی در این دسته نیست."}
          </Text>
          {isCustomer ? (
            <PrimaryButton label="➕ ثبت اولین آگهی" onPress={openCreate} style={styles.emptyCta} />
          ) : (
            <Text style={styles.emptyStateHint}>به‌محض ثبت آگهی در دسته‌های مرتبط با شما، اعلان می‌گیرید.</Text>
          )}
        </View>
      ) : (
        <View style={styles.postList}>
          {posts.map((post) => (
            <MobilePostCardItem
              key={post.id}
              post={post}
              showStatus={scope === "mine"}
              onPress={() => setDetail({ id: post.id })}
            />
          ))}
        </View>
      )}

      {/* جزئیات آگهی */}
      <PostDetailModal
        postId={detail?.id ?? null}
        role={role}
        onClose={() => setDetail(null)}
        onChanged={() => {
          void loadPosts();
        }}
        onEdit={(post, description, photos) => {
          setEditing(post);
          setEditingDescription(description);
          setEditingPhotos(photos);
          setFormOpen(true);
        }}
      />

      {/* فرم ثبت/ویرایش */}
      <PostFormModal
        open={formOpen}
        editing={editing}
        editingDescription={editingDescription}
        editingPhotos={editingPhotos}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setFormOpen(false);
          setReloadKey((key) => key + 1);
        }}
      />
    </>
  );
}

function setActiveCategoryTag(code: string, setter: (value: string) => void) {
  setter(code);
}

function Chip({ active, label, icon, onPress }: { active: boolean; label: string; icon: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && { opacity: 0.9 }]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {icon} {label}
      </Text>
    </Pressable>
  );
}

/* ─────────── مودال جزئیات آگهی ─────────── */

function PostDetailModal({
  postId,
  role,
  onClose,
  onChanged,
  onEdit,
}: {
  postId: string | null;
  role: "customer" | "installer" | "shop";
  onClose: () => void;
  onChanged: () => void;
  onEdit: (post: MobilePostCard, description: string, photos: string[]) => void;
}) {
  const router = useRouter();
  const [post, setPost] = useState<MobilePostCard | null>(null);
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGet<PostDetailResponse>(`/api/customer-posts/${id}`);
      if (!data.ok) throw new Error(data.error ?? "خطا در دریافت آگهی");
      setPost(data.post);
      setDescription(data.description);
      setPhotos(data.photos);
      setIsOwner(data.isOwner);
    } catch (err) {
      setError(connectionErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (postId) void load(postId);
  }, [postId, load]);

  async function startChat() {
    if (!post) return;
    setBusy(true);
    try {
      const data = await apiPost<{ ok: boolean; threadId: string; error?: string }>(
        `/api/customer-posts/${post.id}/chat`,
        {},
      );
      if (!data.ok || !data.threadId) throw new Error(data.error ?? "خطا در شروع گفتگو");
      onChanged();
      onClose();
      /* ناوبری به تب گفتگوهای پنل — گفتگوی امن بیلد ۰۱۸ */
      router.replace({ pathname: "/panel", params: { tab: "chat" } });
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(nextStatus: "CLOSED" | "FULFILLED" | "OPEN") {
    if (!post) return;
    setBusy(true);
    try {
      const data = await apiPatch<{ ok: boolean; error?: string }>(
        `/api/customer-posts/${post.id}`,
        { status: nextStatus },
      );
      if (!data.ok) throw new Error(data.error ?? "خطا در تغییر وضعیت");
      Alert.alert("انجام شد", nextStatus === "OPEN" ? "آگهی دوباره فعال شد" : `آگهی ${STATUS_FA[nextStatus]} شد`);
      onChanged();
      void load(post.id);
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function deletePost() {
    if (!post) return;
    Alert.alert("حذف آگهی", `آگهی «${post.title}» برای همیشه حذف شود؟`, [
      { text: "انصراف", style: "cancel" },
      {
        text: "حذف",
        style: "destructive",
        onPress: () => {
          void (async () => {
            setBusy(true);
            try {
              const data = await apiDelete<{ ok: boolean; error?: string }>(
                `/api/customer-posts/${post.id}`,
              );
              if (!data.ok) throw new Error(data.error ?? "خطا در حذف آگهی");
              onChanged();
              onClose();
            } catch (err) {
              Alert.alert("خطا", connectionErrorMessage(err));
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  }

  if (!postId) return null;

  const canChat = !isOwner && (role === "installer" || role === "shop") && post?.status !== "CLOSED";

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={styles.modalSheet} onPress={(event) => event.stopPropagation()}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalContent}>
            {loading ? (
              <SkeletonList rows={3} />
            ) : error ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorText}>{error}</Text>
                <Pressable accessibilityRole="button" onPress={onClose} style={styles.retryButton}>
                  <Text style={styles.retryButtonText}>بستن</Text>
                </Pressable>
              </View>
            ) : post ? (
              <>
                {/* هدر گرادیان */}
                <View style={styles.detailHeader}>
                  <View style={styles.detailInitialWrap}>
                    <Text style={styles.detailInitialText}>{post.customerInitial}</Text>
                  </View>
                  <View style={styles.detailHeaderText}>
                    <Text style={styles.detailTitle}>{post.title}</Text>
                    <Text style={styles.detailSubtitle}>🕒 {post.ageLabel} · 📍 {post.city}{post.neighborhood ? ` — ${post.neighborhood}` : ""}</Text>
                  </View>
                </View>
                <View style={styles.detailTagRow}>
                  {post.tags.map((tag) => (
                    <View key={`${tag.type}-${tag.code}`} style={styles.detailTag}>
                      <Text style={styles.detailTagText}>
                        {tag.type === "trade" ? "🔧" : "🏪"} {tag.title}
                      </Text>
                    </View>
                  ))}
                  <View style={styles.detailBudgetChip}>
                    <Text style={styles.detailBudgetText}>💰 {post.budgetLabel}</Text>
                  </View>
                  {post.status !== "OPEN" ? (
                    <View style={styles.postStatusChip}>
                      <Text style={styles.postStatusChipText}>{STATUS_FA[post.status]}</Text>
                    </View>
                  ) : null}
                </View>

                <Text style={styles.detailSectionTitle}>توضیحات کامل</Text>
                <Text style={styles.detailDescription}>{description}</Text>

                {photos.length > 0 ? (
                  <>
                    <Text style={styles.detailSectionTitle}>عکس‌ها ({toPersianDigits(photos.length)})</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
                      {photos.map((photo, index) => (
                        <Image key={index} source={{ uri: photo }} style={styles.photoThumb} />
                      ))}
                    </ScrollView>
                  </>
                ) : null}

                {/* باکس قفل تماس */}
                <View style={styles.lockCard}>
                  <Text style={styles.lockTitle}>🔒 شماره تماس مشتری مخفی است</Text>
                  <Text style={styles.lockText}>
                    برای جلوگیری از معاملات خارج از سامانه، تماس مستقیم وجود ندارد — گفتگوی امن با پلیس ضد تبانی از همین‌جا شروع می‌شود.
                  </Text>
                </View>

                {isOwner && role === "customer" ? (
                  <View style={styles.ownerCard}>
                    <Text style={styles.ownerText}>
                      این آگهی خودتان است — نصاب‌ها و فروشگاه‌های مرتبط اعلان گرفته‌اند و گفتگوها در تب «گفتگوهای من» ظاهر می‌شود.
                    </Text>
                  </View>
                ) : null}

                {canChat ? (
                  <PrimaryButton label="💬 گفتگو با مشتری / اعلام آمادگی" onPress={() => void startChat()} disabled={busy} />
                ) : null}

                {isOwner && role === "customer" ? (
                  <View style={styles.ownerActions}>
                    <PrimaryButton
                      label="ویرایش"
                      color={COLORS.navy}
                      onPress={() => {
                        onEdit(post, description, photos);
                        onClose();
                      }}
                      style={styles.ownerAction}
                    />
                    {post.status === "OPEN" ? (
                      <>
                        <PrimaryButton label="انجام شد ✓" onPress={() => void changeStatus("FULFILLED")} disabled={busy} style={styles.ownerAction} />
                        <PrimaryButton label="بستن آگهی" color={COLORS.textSecondary} onPress={() => void changeStatus("CLOSED")} disabled={busy} style={styles.ownerAction} />
                      </>
                    ) : post.status === "CLOSED" ? (
                      <PrimaryButton label="فعال‌سازی دوباره" onPress={() => void changeStatus("OPEN")} disabled={busy} style={styles.ownerAction} />
                    ) : null}
                    <PrimaryButton label="حذف آگهی" color={COLORS.danger} onPress={deletePost} disabled={busy} style={styles.ownerAction} />
                  </View>
                ) : null}

                <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeButton}>
                  <Text style={styles.closeButtonText}>بستن</Text>
                </Pressable>
              </>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** ناوبری به تب گفتگوها مستقیم از router انجام می‌شود (بدون مرجع خارجی) */

/* ─────────── فرم ثبت/ویرایش آگهی ─────────── */

function formatGrouped(value: number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
}

function PostFormModal({
  open,
  editing,
  editingDescription,
  editingPhotos,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: MobilePostCard | null;
  editingDescription: string;
  editingPhotos: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedTags, setSelectedTags] = useState<{ type: "trade" | "shopCategory"; code: string }[]>([]);
  const [budgetInput, setBudgetInput] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const maxPhotos = 5;

  useEffect(() => {
    if (!open) return;
    setTitle(editing?.title ?? "");
    setDescription(editing ? editingDescription : "");
    setSelectedTags(editing ? editing.tags.map((tag) => ({ type: tag.type, code: tag.code })) : []);
    setBudgetInput(editing?.budget ? formatGrouped(editing.budget) : "");
    setNeighborhood(editing?.neighborhood ?? "");
    setPhotos(editing ? editingPhotos : []);
    setShowPreview(false);
  }, [open, editing, editingDescription, editingPhotos]);

  const budgetValue = useMemo(() => {
    const digits = budgetInput.replace(/[^\d]/g, "");
    if (!digits) return null;
    const value = Math.round(Number(digits));
    return Number.isFinite(value) && value > 0 ? value : null;
  }, [budgetInput]);

  function toggleTag(type: "trade" | "shopCategory", code: string) {
    setSelectedTags((current) => {
      const exists = current.some((tag) => tag.type === type && tag.code === code);
      if (exists) return current.filter((tag) => !(tag.type === type && tag.code === code));
      if (current.length >= 5) {
        Alert.alert("سقف تگ‌ها", "حداکثر ۵ تگ مجاز است.");
        return current;
      }
      return [...current, { type, code }];
    });
  }

  async function pickPhotos() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("دسترسی لازم است", "برای افزودن عکس، دسترسی گالری را بدهید.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 1,
      allowsMultipleSelection: true,
      selectionLimit: maxPhotos - photos.length,
    });
    if (result.canceled || result.assets.length === 0) return;
    setCompressing(true);
    try {
      const compressed: string[] = [];
      for (const asset of result.assets.slice(0, maxPhotos - photos.length)) {
        const compressedResult = await compressImageTo200KB(asset.uri);
        compressed.push(compressedResult.dataUrl);
      }
      setPhotos((current) => [...current, ...compressed].slice(0, maxPhotos));
    } catch (err) {
      Alert.alert("خطا", connectionErrorMessage(err));
    } finally {
      setCompressing(false);
    }
  }

  async function save() {
    if (showPreview) {
      setSaving(true);
      try {
        const payload = {
          title: title.trim(),
          description: description.trim(),
          tags: selectedTags,
          budget: budgetValue,
          city: "",
          neighborhood: neighborhood.trim() || null,
          photos,
        };
        const data = editing
          ? await apiPatch<{ ok: boolean; error?: string }>(`/api/customer-posts/${editing.id}`, payload)
          : await apiPost<{ ok: boolean; error?: string }>("/api/customer-posts", payload);
        if (!data.ok) throw new Error(data.error ?? "خطا در ثبت آگهی");
        Alert.alert("انجام شد", editing ? "آگهی ویرایش شد" : "آگهی ثبت شد و به نصاب‌ها و فروشگاه‌های مرتبط اطلاع رسید");
        onSaved();
      } catch (err) {
        Alert.alert("خطا", connectionErrorMessage(err));
      } finally {
        setSaving(false);
      }
      return;
    }
    if (!title.trim()) {
      Alert.alert("خطا", "عنوان آگهی الزامی است.");
      return;
    }
    if (!description.trim()) {
      Alert.alert("خطا", "توضیحات آگهی الزامی است.");
      return;
    }
    if (selectedTags.length === 0) {
      Alert.alert("خطا", "حداقل یک تگ خدمات یا فروشگاه انتخاب کنید.");
      return;
    }
    setShowPreview(true);
  }

  if (!open) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Pressable style={styles.modalSheet} onPress={(event) => event.stopPropagation()}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
            <Text style={styles.formTitle}>{showPreview ? "پیش‌نمایش آگهی" : editing ? "ویرایش آگهی" : "ثبت آگهی جدید"}</Text>

            {showPreview ? (
              <>
                <View style={styles.previewCard}>
                  <Text style={styles.previewTitle}>{title}</Text>
                  <View style={styles.postTagRow}>
                    {selectedTags.map((tag) => {
                      const label =
                        tag.type === "trade"
                          ? AVAILABLE_TRADES.find((trade) => trade.key === tag.code)?.label
                          : AVAILABLE_SHOP_CATEGORIES.find((category) => category.code === tag.code)?.title;
                      return (
                        <View key={`${tag.type}-${tag.code}`} style={styles.postTag}>
                          <Text style={styles.postTagText}>
                            {tag.type === "trade" ? "🔧" : "🏪"} {label ?? tag.code}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                  <Text style={styles.detailDescription}>{description}</Text>
                  <Text style={styles.postMeta}>
                    💰 {budgetValue ? `${formatGrouped(budgetValue)} تومان` : "توافقی"}
                    {neighborhood ? ` — 📍 ${neighborhood}` : ""} — 🖼️ {toPersianDigits(photos.length)} عکس
                  </Text>
                </View>
                <PrimaryButton label={editing ? "ذخیره تغییرات" : "ثبت نهایی آگهی"} onPress={() => void save()} disabled={saving} />
                <Pressable accessibilityRole="button" onPress={() => setShowPreview(false)} style={styles.backButton}>
                  <Text style={styles.backButtonText}>بازگشت به فرم</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.fieldLabel}>عنوان آگهی *</Text>
                <TextInput
                  style={styles.textInput}
                  value={title}
                  onChangeText={(value) => setTitle(value.slice(0, 140))}
                  placeholder="مثلاً: نیاز به کناف کار برای ۵۰ متر سقف"
                  placeholderTextColor={COLORS.textMuted}
                />
                <Text style={styles.fieldHint}>{toPersianDigits(title.length)} / ۱۴۰</Text>

                <Text style={styles.fieldLabel}>توضیحات *</Text>
                <TextInput
                  style={[styles.textInput, styles.textArea]}
                  value={description}
                  onChangeText={(value) => setDescription(value.slice(0, 1000))}
                  placeholder="چه کاری لازم دارید؟ متراژ، مدت زمان و جزئیات را بنویسید…"
                  placeholderTextColor={COLORS.textMuted}
                  multiline
                />
                <Text style={styles.fieldHint}>{toPersianDigits(description.length)} / ۱٬۰۰۰</Text>

                <Text style={styles.fieldLabel}>تگ‌ها * (حداکثر ۵ — {toPersianDigits(selectedTags.length)} انتخاب‌شده)</Text>
                <Text style={styles.tagGroupLabel}>🔧 خدمات</Text>
                <View style={styles.tagWrap}>
                  {AVAILABLE_TRADES.map((trade) => {
                    const selected = selectedTags.some((tag) => tag.type === "trade" && tag.code === trade.key);
                    return (
                      <Pressable
                        key={trade.key}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => toggleTag("trade", trade.key)}
                        style={({ pressed }) => [styles.tagPill, selected && styles.tagPillActive, pressed && { opacity: 0.9 }]}
                      >
                        <Text style={[styles.tagPillText, selected && styles.tagPillTextActive]}>
                          {trade.emoji} {trade.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.tagGroupLabel}>🏪 فروشگاه</Text>
                <View style={styles.tagWrap}>
                  {AVAILABLE_SHOP_CATEGORIES.map((category) => {
                    const selected = selectedTags.some((tag) => tag.type === "shopCategory" && tag.code === category.code);
                    return (
                      <Pressable
                        key={category.code}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => toggleTag("shopCategory", category.code)}
                        style={({ pressed }) => [styles.tagPill, selected && styles.tagPillActive, pressed && { opacity: 0.9 }]}
                      >
                        <Text style={[styles.tagPillText, selected && styles.tagPillTextActive]}>
                          {category.icon} {category.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.fieldLabel}>بودجه (تومان — اختیاری)</Text>
                <TextInput
                  style={styles.textInput}
                  value={budgetInput}
                  onChangeText={(value) => {
                    const digits = value.replace(/[^\d]/g, "").slice(0, 12);
                    setBudgetInput(digits ? formatGrouped(Number(digits)) : "");
                  }}
                  placeholder="مثلاً ۵٬۰۰۰٬۰۰۰"
                  placeholderTextColor={COLORS.textMuted}
                  keyboardType="number-pad"
                />

                <Text style={styles.fieldLabel}>محله (اختیاری)</Text>
                <TextInput
                  style={styles.textInput}
                  value={neighborhood}
                  onChangeText={(value) => setNeighborhood(value.slice(0, 80))}
                  placeholder="مثلاً خیابان امام"
                  placeholderTextColor={COLORS.textMuted}
                />

                <Text style={styles.fieldLabel}>عکس‌ها (حداکثر {toPersianDigits(maxPhotos)} — فشرده زیر ۲۰۰KB)</Text>
                <View style={styles.photoRow}>
                  {photos.map((photo, index) => (
                    <View key={index} style={styles.photoThumbWrap}>
                      <Image source={{ uri: photo }} style={styles.photoThumb} />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`حذف عکس ${toPersianDigits(index + 1)}`}
                        onPress={() => setPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index))}
                        style={styles.photoRemove}
                      >
                        <Ionicons name="trash" size={11} color={COLORS.white} />
                      </Pressable>
                    </View>
                  ))}
                  {photos.length < maxPhotos ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="افزودن عکس از گالری"
                      onPress={() => void pickPhotos()}
                      style={styles.photoAdd}
                    >
                      {compressing ? (
                        <Text style={styles.photoAddText}>…</Text>
                      ) : (
                        <Ionicons name="add" size={22} color={COLORS.textMuted} />
                      )}
                    </Pressable>
                  ) : null}
                </View>

                <PrimaryButton label="پیش‌نمایش و ثبت" onPress={() => void save()} />
                <Pressable accessibilityRole="button" onPress={onClose} style={styles.backButton}>
                  <Text style={styles.backButtonText}>انصراف</Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/* ─────────── استایل‌ها ─────────── */

const styles = StyleSheet.create({
  scopeRow: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.sm },
  scopeTabs: { flex: 1, flexDirection: "row-reverse", gap: SPACING.xs },
  scopeTab: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: SPACING.sm,
  },
  scopeTabActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  scopeTabText: { fontSize: 12.5, fontWeight: "800", color: COLORS.textSecondary, textAlign: "center" },
  scopeTabTextActive: { color: COLORS.white },
  createButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.teal,
    paddingHorizontal: SPACING.md,
  },
  createButtonText: { color: COLORS.white, fontSize: 12.5, fontWeight: "800" },

  chipBar: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  chip: {
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  chipText: { fontSize: 12, fontWeight: "800", color: COLORS.textSecondary },
  chipTextActive: { color: COLORS.white },

  sortChips: { gap: SPACING.xs, paddingVertical: SPACING.xs },
  sortChip: {
    minHeight: 36,
    paddingHorizontal: SPACING.md,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  sortChipActive: { backgroundColor: COLORS.navy, borderColor: COLORS.navy },
  sortChipText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  sortChipTextActive: { color: COLORS.white },

  postList: { gap: SPACING.sm },
  postCard: {
    flexDirection: "row-reverse",
    gap: SPACING.sm,
    backgroundColor: COLORS.white,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
  },
  postCoverWrap: {
    width: 56,
    height: 56,
    borderRadius: RADII.md,
    backgroundColor: COLORS.slateLight,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  postCoverImage: { width: 56, height: 56, borderRadius: RADII.md },
  postBody: { flex: 1, minWidth: 0, gap: 3 },
  postTitleRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  postTitle: { flex: 1, fontSize: 13.5, fontWeight: "900", color: COLORS.navy },
  postStatusChip: {
    borderRadius: 999,
    backgroundColor: COLORS.slateLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  postStatusFulfilled: { backgroundColor: "#ecfdf5" },
  postStatusClosed: { backgroundColor: "#f1f5f9" },
  postStatusChipText: { fontSize: 9.5, fontWeight: "800", color: COLORS.textSecondary },
  postTagRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 4 },
  postTag: { backgroundColor: COLORS.tealLight, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  postTagText: { fontSize: 10, fontWeight: "800", color: COLORS.tealDark },
  postExcerpt: { fontSize: 11.5, lineHeight: 18, color: COLORS.textSecondary },
  postMeta: { fontSize: 10.5, fontWeight: "700", color: COLORS.textSecondary },
  postCustomerRow: { flexDirection: "row-reverse", alignItems: "center", gap: 6 },
  postInitial: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "rgba(15,42,67,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  postInitialText: { fontSize: 9.5, fontWeight: "900", color: COLORS.navy },
  postCustomerText: { fontSize: 10.5, fontWeight: "700", color: COLORS.textMuted },

  errorCard: { backgroundColor: "#fef2f2", borderRadius: RADII.lg, padding: SPACING.lg, gap: SPACING.sm },
  errorText: { color: "#b91c1c", fontSize: 12.5, fontWeight: "700", textAlign: "right" },
  retryButton: {
    minHeight: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  retryButtonText: { color: "#b91c1c", fontSize: 12.5, fontWeight: "800" },

  emptyStateCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    alignItems: "center",
    gap: SPACING.sm,
  },
  emptyStateTitle: { fontSize: 13.5, fontWeight: "900", color: COLORS.navy, textAlign: "center" },
  emptyStateHint: { fontSize: 11.5, lineHeight: 19, color: COLORS.textSecondary, textAlign: "center" },
  emptyCta: { alignSelf: "stretch" },

  modalOverlay: { flex: 1, backgroundColor: "rgba(15,42,67,0.45)", justifyContent: "flex-end" },
  modalSheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    maxHeight: "92%",
  },
  modalContent: { padding: SPACING.lg, gap: SPACING.md },

  detailHeader: { flexDirection: "row-reverse", alignItems: "center", gap: SPACING.md },
  detailInitialWrap: {
    width: 56,
    height: 56,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  detailInitialText: { color: COLORS.white, fontSize: 20, fontWeight: "900" },
  detailHeaderText: { flex: 1, minWidth: 0 },
  detailTitle: { fontSize: 15.5, fontWeight: "900", color: COLORS.white, lineHeight: 23 },
  detailSubtitle: { marginTop: 3, fontSize: 11.5, fontWeight: "700", color: "rgba(255,255,255,0.85)" },
  detailTagRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  detailTag: { backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  detailTagText: { color: COLORS.white, fontSize: 11, fontWeight: "800" },
  detailBudgetChip: { backgroundColor: "#fbbf24", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  detailBudgetText: { color: COLORS.navy, fontSize: 11, fontWeight: "900" },

  detailSectionTitle: { fontSize: 13, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  detailDescription: { fontSize: 13, lineHeight: 23, color: COLORS.text, textAlign: "right" },
  photoRow: { flexDirection: "row-reverse", gap: SPACING.sm },
  photoThumbWrap: { position: "relative" },
  photoThumb: { width: 88, height: 88, borderRadius: RADII.md, borderWidth: 1, borderColor: COLORS.border },
  photoRemove: {
    position: "absolute",
    top: -6,
    left: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  photoAdd: {
    width: 88,
    height: 88,
    borderRadius: RADII.md,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: "#cbd5e1",
    alignItems: "center",
    justifyContent: "center",
  },
  photoAddText: { fontSize: 18, color: COLORS.textMuted },

  lockCard: { backgroundColor: "#fffbeb", borderRadius: RADII.lg, borderWidth: 1, borderColor: "#fcd34d", padding: SPACING.md, gap: 6 },
  lockTitle: { fontSize: 12.5, fontWeight: "900", color: "#78350f", textAlign: "right" },
  lockText: { fontSize: 11.5, lineHeight: 19, color: "#92400e", textAlign: "right" },

  ownerCard: { backgroundColor: COLORS.tealLight, borderRadius: RADII.lg, padding: SPACING.md },
  ownerText: { fontSize: 11.5, lineHeight: 19, color: COLORS.tealDark, textAlign: "right" },

  ownerActions: { gap: SPACING.sm },
  ownerAction: {},

  closeButton: {
    minHeight: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  closeButtonText: { fontSize: 12.5, fontWeight: "800", color: COLORS.textSecondary },

  formTitle: { fontSize: 15, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  previewCard: { backgroundColor: COLORS.tealLight, borderRadius: RADII.lg, padding: SPACING.md, gap: 8 },
  previewTitle: { fontSize: 14, fontWeight: "900", color: COLORS.navy, textAlign: "right" },

  fieldLabel: { fontSize: 12.5, fontWeight: "800", color: COLORS.navy, textAlign: "right" },
  fieldHint: { fontSize: 10, color: COLORS.textMuted, textAlign: "left" },
  tagGroupLabel: { fontSize: 11, fontWeight: "800", color: COLORS.textSecondary, textAlign: "right" },
  tagWrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 },
  tagPill: {
    minHeight: 36,
    paddingHorizontal: SPACING.md,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  tagPillActive: { backgroundColor: COLORS.teal, borderColor: COLORS.teal },
  tagPillText: { fontSize: 11.5, fontWeight: "800", color: COLORS.textSecondary },
  tagPillTextActive: { color: COLORS.white },

  textInput: {
    minHeight: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.white,
    paddingHorizontal: SPACING.md,
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.navy,
    textAlign: "right",
  },
  textArea: { minHeight: 110, paddingTop: SPACING.md, textAlignVertical: "top", lineHeight: 21 },

  backButton: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  backButtonText: { fontSize: 12.5, fontWeight: "800", color: COLORS.textSecondary },
});
