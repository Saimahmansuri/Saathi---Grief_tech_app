import { useCallback, useState } from "react";
import {
  View, Text, StyleSheet, Pressable, FlatList, ActivityIndicator,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAudioPlayer, setAudioModeAsync } from "expo-audio";
import { api, mediaUrl } from "@/src/api";
import { colors, spacing, font, radius, shadow } from "@/src/theme";

type Bookmark = {
  message_id: string; text: string; conversation_id: string;
  conversation_title: string; audio_asset_url?: string | null;
};

export default function Saved() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<Bookmark[]>([]);
  const [loading, setLoading] = useState(true);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const player = useAudioPlayer();

  const load = useCallback(async () => {
    try {
      const res = await api.listBookmarks();
      setItems(res.bookmarks);
    } catch {}
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const play = async (b: Bookmark) => {
    const url = mediaUrl(b.audio_asset_url);
    if (!url) return;
    try {
      await setAudioModeAsync({ playsInSilentMode: true });
      player.replace({ uri: url });
      player.play();
      setPlayingId(b.message_id);
    } catch {}
  };

  const unsave = async (b: Bookmark) => {
    setItems((it) => it.filter((x) => x.message_id !== b.message_id));
    try { await api.bookmark(b.message_id); } catch {}
  };

  const renderItem = ({ item }: { item: Bookmark }) => (
    <View style={styles.card} testID={`saved-${item.message_id}`}>
      <Text style={styles.cardText}>{item.text}</Text>
      <View style={styles.cardFooter}>
        <Pressable onPress={() => router.push(`/conversation/${item.conversation_id}`)} style={styles.footerAction}>
          <Ionicons name="chatbubble-outline" size={14} color={colors.textMuted} />
          <Text style={styles.footerMuted} numberOfLines={1}>{item.conversation_title}</Text>
        </Pressable>
        <View style={styles.footerRight}>
          {item.audio_asset_url && (
            <Pressable testID={`saved-play-${item.message_id}`} onPress={() => play(item)} style={styles.footerAction}>
              <Ionicons name={playingId === item.message_id ? "volume-high" : "play-circle"} size={18} color={colors.accentDark} />
              <Text style={styles.footerAccent}>Play</Text>
            </Pressable>
          )}
          <Pressable testID={`unsave-${item.message_id}`} onPress={() => unsave(item)} style={styles.footerAction} hitSlop={8}>
            <Ionicons name="bookmark" size={16} color={colors.accentDark} />
          </Pressable>
        </View>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="saved-back" onPress={() => router.back()} hitSlop={10} style={styles.hIcon}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Saved Moments</Text>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xxl }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(b) => b.message_id}
          renderItem={renderItem}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty} testID="saved-empty">
              <View style={styles.emptyCircle}>
                <Ionicons name="bookmark-outline" size={32} color={colors.accent} />
              </View>
              <Text style={styles.emptyTitle}>Nothing saved yet</Text>
              <Text style={styles.emptyText}>
                When a reply brings you comfort, tap “Save” on it and it will gently wait for you here.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.md, paddingBottom: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: font.heading, fontWeight: "700", color: colors.text },
  hIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  card: {
    backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md,
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.sm, ...shadow.soft,
  },
  cardText: { fontSize: font.body, color: colors.text, lineHeight: 23 },
  cardFooter: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm,
  },
  footerAction: { flexDirection: "row", alignItems: "center", gap: 5 },
  footerRight: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  footerMuted: { fontSize: font.tiny, color: colors.textMuted, maxWidth: 150 },
  footerAccent: { fontSize: font.small, color: colors.accentDark, fontWeight: "600" },
  empty: { alignItems: "center", marginTop: spacing.xxl * 1.5, paddingHorizontal: spacing.lg },
  emptyCircle: {
    width: 76, height: 76, borderRadius: 38, backgroundColor: colors.accentSoft,
    alignItems: "center", justifyContent: "center", marginBottom: spacing.md,
  },
  emptyTitle: { fontSize: font.heading, fontWeight: "600", color: colors.text },
  emptyText: { fontSize: font.small, color: colors.textMuted, textAlign: "center", marginTop: spacing.xs, lineHeight: 20 },
});
