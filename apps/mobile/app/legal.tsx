import { useScreenTelemetry } from "../src/hooks/use-screen-telemetry";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { AppShell, SubPageHeader, SkeletonList } from "../src/ui";
import { COLORS, RADII, SPACING } from "../src/theme";
import { apiGet, connectionErrorMessage } from "../src/lib/api-client";
import { toPersianDigits } from "@shared/installer-catalog";

/**
 * بیلد 026 — صفحه قانونی موبایل (همگام با وب #/legal/{slug}).
 * محتوا از /api/legal/{slug} — فقط صفحات منتشرشده؛ متن پاراگرافی بدون HTML خام.
 */

const SLUG_TITLES: Record<string, string> = {
  terms: "قوانین و شرایط استفاده",
  privacy: "حریم خصوصی",
  returns: "شرایط بازگشت کالا",
  about: "درباره نیروکار",
  faq: "پرسش‌های متداول",
};

interface LegalPageData {
  slug: string;
  title: string;
  body: string;
  version: string;
  updatedAt: string;
}

function formatShamsi(iso: string): string {
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "Asia/Tehran",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export default function LegalScreen() {
  useScreenTelemetry("/legal");

  const router = useRouter();
  const params = useLocalSearchParams<{ slug?: string }>();
  const slug = typeof params.slug === "string" && SLUG_TITLES[params.slug] ? params.slug : "terms";

  const [page, setPage] = useState<LegalPageData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiGet<{ ok: boolean; page?: LegalPageData | null; message?: string }>(`/api/legal/${slug}`)
      .then((data) => {
        if (cancelled) return;
        setPage(data.page ?? null);
        if (!data.page) setError(data.message ?? "این صفحه هنوز منتشر نشده است.");
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (cancelled) return;
        setError(connectionErrorMessage(loadError));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return (
    <AppShell active="status" title="صفحات قانونی">
      <SubPageHeader title={page?.title ?? SLUG_TITLES[slug] ?? "صفحات قانونی"} onBack={() => router.back()} />
      <View style={styles.card}>
        {loading ? (
          <SkeletonList rows={4} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : page ? (
          <>
            <Text style={styles.title}>{page.title}</Text>
            <Text style={styles.meta}>
              نسخه {toPersianDigits(page.version)} — آخرین به‌روزرسانی: {formatShamsi(page.updatedAt)}
            </Text>
            <View style={styles.bodyWrap}>
              {page.body
                .split("\n")
                .filter((paragraph) => paragraph.trim())
                .map((paragraph, index) => (
                  <Text key={index} style={styles.paragraph}>
                    {paragraph}
                  </Text>
                ))}
            </View>
          </>
        ) : null}
      </View>
    </AppShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginTop: SPACING.md,
  },
  title: { fontSize: 16, fontWeight: "900", color: COLORS.navy, textAlign: "right" },
  meta: { marginTop: 4, fontSize: 11, color: COLORS.textMuted, textAlign: "right" },
  bodyWrap: { marginTop: SPACING.md, gap: SPACING.md },
  paragraph: { fontSize: 13.5, lineHeight: 26, color: COLORS.text, textAlign: "right" },
  error: { fontSize: 12.5, fontWeight: "700", color: COLORS.textSecondary, textAlign: "center", padding: SPACING.lg },
});
