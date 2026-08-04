import { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator, RefreshControl,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { colors, spacing, font, radius, shadow } from "@/src/theme";

type Conv = {
  id: string; title: string; voice_name: string; language: string;
  last_message?: string | null; updated_at: string;
};

const LANG_LABEL: Record<string, string> = { "hi-IN": "हिंदी", "gu-IN": "ગુજરાતી" };

export default function Home() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [convs, setConvs] = useState<Conv[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.listConversations();
      setConvs(res.conversations);
    } catch {}
    setLoading(false);
    setRefreshing(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const renderItem = ({ item }: { item: Conv }) => (
    <Pressable
      testID={`conversation-card-${item.id}`}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={() => router.push(`/conversation/${item.id}`)}
    >
      <View style={styles.cardIcon}>
        <Ionicons name="chatbubbles-outline" size={22} color={colors.accentDark} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.cardPreview} numberOfLines={1}>
          {item.last_message || "No messages yet — say hello."}
        </Text>
      </View>
      <View style={styles.langPill}>
        <Text style={styles.langPillText}>{LANG_LABEL[item.language] || item.language}</Text>
      </View>
    </Pressable>
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top + spacing.md }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Welcome</Text>
          <Text style={styles.email} numberOfLines={1}>{user?.email}</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            testID="saved-button"
            onPress={() => router.push("/saved")}
            style={styles.iconBtn}
            hitSlop={10}
          >
            <Ionicons name="bookmark-outline" size={20} color={colors.text} />
          </Pressable>
          <Pressable
            testID="settings-button"
            onPress={() => router.push("/settings")}
            style={styles.iconBtn}
            hitSlop={10}
          >
            <Ionicons name="settings-outline" size={22} color={colors.text} />
          </Pressable>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Your conversations</Text>

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xxl }} />
      ) : (
        <FlatList
          data={convs}
          keyExtractor={(c) => c.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 140, paddingTop: spacing.sm }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} tintColor={colors.accent}
              onRefresh={() => { setRefreshing(true); load(); }} />
          }
          ListEmptyComponent={
            <View style={styles.empty} testID="empty-state">
              <View style={styles.emptyCircle}>
                <Ionicons name="heart-outline" size={34} color={colors.accent} />
              </View>
              <Text style={styles.emptyTitle}>A quiet beginning</Text>
              <Text style={styles.emptyText}>
                Start a gentle conversation in Hindi or Gujarati whenever you feel ready.
              </Text>
            </View>
          }
        />
      )}

      <Pressable
        testID="new-conversation-button"
        style={({ pressed }) => [styles.fab, { bottom: insets.bottom + spacing.lg }, pressed && styles.pressed]}
        onPress={() => router.push("/setup")}
      >
        <Ionicons name="add" size={22} color="#fff" />
        <Text style={styles.fabText}>New Conversation</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: spacing.lg },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  headerActions: { flexDirection: "row", gap: spacing.sm },
  greeting: { fontSize: font.small, color: colors.textMuted },
  email: { fontSize: font.heading, color: colors.text, fontWeight: "600", maxWidth: 260 },
  iconBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface,
    alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border,
  },
  sectionTitle: {
    fontSize: font.title, fontWeight: "700", color: colors.text,
    marginTop: spacing.lg, marginBottom: spacing.sm,
  },
  card: {
    flexDirection: "row", alignItems: "center", backgroundColor: colors.surface,
    borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.sm,
    borderWidth: 1, borderColor: colors.border, gap: spacing.md, ...shadow.soft,
  },
  cardIcon: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accentSoft,
    alignItems: "center", justifyContent: "center",
  },
  cardTitle: { fontSize: font.body, fontWeight: "600", color: colors.text },
  cardPreview: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  langPill: { backgroundColor: colors.surfaceAlt, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  langPillText: { fontSize: font.tiny, color: colors.textMuted, fontWeight: "600" },
  pressed: { opacity: 0.85 },
  empty: { alignItems: "center", marginTop: spacing.xxl * 1.5, paddingHorizontal: spacing.lg },
  emptyCircle: {
    width: 76, height: 76, borderRadius: 38, backgroundColor: colors.accentSoft,
    alignItems: "center", justifyContent: "center", marginBottom: spacing.md,
  },
  emptyTitle: { fontSize: font.heading, fontWeight: "600", color: colors.text },
  emptyText: { fontSize: font.small, color: colors.textMuted, textAlign: "center", marginTop: spacing.xs, lineHeight: 20 },
  fab: {
    position: "absolute", alignSelf: "center", flexDirection: "row", alignItems: "center",
    backgroundColor: colors.accentDark, borderRadius: radius.pill,
    paddingVertical: spacing.md, paddingHorizontal: spacing.lg, gap: spacing.sm, ...shadow.soft,
  },
  fabText: { color: "#fff", fontSize: font.body, fontWeight: "600" },
});
