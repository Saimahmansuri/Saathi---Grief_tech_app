import { useEffect, useState } from "react";
import {
  View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAudioPlayer, setAudioModeAsync } from "expo-audio";
import { api, mediaUrl } from "@/src/api";
import { colors, spacing, font, radius, shadow } from "@/src/theme";

type Voice = { id: string; name: string; description: string; gender: string; accent: string };
const LANGS = [
  { code: "hi-IN", name: "Hindi", native: "हिंदी" },
  { code: "gu-IN", name: "Gujarati", native: "ગુજરાતી" },
];

export default function Setup() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [voices, setVoices] = useState<Voice[]>([]);
  const [language, setLanguage] = useState("hi-IN");
  const [voiceId, setVoiceId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const player = useAudioPlayer();

  useEffect(() => {
    (async () => {
      try {
        const res = await api.voices();
        setVoices(res.voices);
        if (res.voices[0]) setVoiceId(res.voices[0].id);
      } catch {}
      setLoading(false);
    })();
  }, []);

  const preview = async (v: Voice) => {
    if (previewing) return;
    setVoiceId(v.id);
    setPreviewing(v.id);
    try {
      const res = await api.voicePreview(v.id, language);
      const url = mediaUrl(res.audio_asset_url);
      if (url) {
        await setAudioModeAsync({ playsInSilentMode: true });
        player.replace({ uri: url });
        player.play();
      }
    } catch {}
    setTimeout(() => setPreviewing(null), 1800);
  };

  const start = async () => {
    if (!voiceId) return;
    setStarting(true);
    try {
      const conv = await api.createConversation(language, voiceId);
      router.replace(`/conversation/${conv.id}`);
    } catch {
      setStarting(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="setup-back" onPress={() => router.back()} hitSlop={10} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>New Conversation</Text>
        <View style={{ width: 44 }} />
      </View>

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xxl }} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: 160 }} showsVerticalScrollIndicator={false}>
          <Text style={styles.section}>Choose a language</Text>
          <View style={styles.langRow}>
            {LANGS.map((l) => {
              const active = language === l.code;
              return (
                <Pressable
                  key={l.code}
                  testID={`language-${l.code}`}
                  onPress={() => setLanguage(l.code)}
                  style={[styles.langCard, active && styles.langCardActive]}
                >
                  <Text style={[styles.langNative, active && styles.activeText]}>{l.native}</Text>
                  <Text style={[styles.langName, active && styles.activeTextMuted]}>{l.name}</Text>
                  {active && <Ionicons name="checkmark-circle" size={18} color="#fff" style={styles.langCheck} />}
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.section, { marginTop: spacing.xl }]}>Choose a preset voice</Text>
          {voices.map((v) => {
            const active = voiceId === v.id;
            return (
              <Pressable
                key={v.id}
                testID={`voice-${v.id}`}
                onPress={() => setVoiceId(v.id)}
                style={[styles.voiceCard, active && styles.voiceCardActive]}
              >
                <View style={[styles.voiceAvatar, { backgroundColor: v.accent }]}>
                  <Ionicons name={v.gender === "female" ? "woman-outline" : "man-outline"} size={22} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.voiceName}>{v.name}</Text>
                  <Text style={styles.voiceDesc}>{v.description}</Text>
                </View>
                <Pressable
                  testID={`preview-${v.id}`}
                  onPress={() => preview(v)}
                  hitSlop={8}
                  style={styles.previewBtn}
                >
                  {previewing === v.id ? (
                    <ActivityIndicator size="small" color={colors.accentDark} />
                  ) : (
                    <Ionicons name="play-circle-outline" size={26} color={colors.accentDark} />
                  )}
                </Pressable>
                <Ionicons
                  name={active ? "radio-button-on" : "radio-button-off"}
                  size={22}
                  color={active ? colors.accentDark : colors.textFaint}
                />
              </Pressable>
            );
          })}

          <Text style={styles.note}>
            Preset voices are memorial-style companions. They are not recordings of a
            specific real person.
          </Text>
        </ScrollView>
      )}

      <Pressable
        testID="start-conversation-button"
        style={({ pressed }) => [styles.startBtn, { bottom: insets.bottom + spacing.md }, pressed && { opacity: 0.85 }]}
        onPress={start}
        disabled={starting}
      >
        {starting ? <ActivityIndicator color="#fff" /> : <Text style={styles.startText}>Start Conversation</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.md, paddingBottom: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg,
  },
  headerTitle: { fontSize: font.heading, fontWeight: "700", color: colors.text },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  section: { fontSize: font.body, fontWeight: "700", color: colors.text, marginBottom: spacing.md },
  langRow: { flexDirection: "row", gap: spacing.md },
  langCard: {
    flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg,
    alignItems: "center", borderWidth: 1.5, borderColor: colors.border, ...shadow.soft,
  },
  langCardActive: { backgroundColor: colors.accentDark, borderColor: colors.accentDark },
  langNative: { fontSize: font.title, fontWeight: "700", color: colors.text },
  langName: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  activeText: { color: "#fff" },
  activeTextMuted: { color: "#EAF0EA" },
  langCheck: { position: "absolute", top: 8, right: 8 },
  voiceCard: {
    flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface,
    borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.sm,
    borderWidth: 1.5, borderColor: colors.border, ...shadow.soft,
  },
  voiceCardActive: { borderColor: colors.accentDark },
  voiceAvatar: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  voiceName: { fontSize: font.body, fontWeight: "600", color: colors.text },
  voiceDesc: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
  previewBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center", marginRight: spacing.xs },
  note: { fontSize: font.tiny, color: colors.textFaint, marginTop: spacing.lg, lineHeight: 18, textAlign: "center" },
  startBtn: {
    position: "absolute", left: spacing.lg, right: spacing.lg, backgroundColor: colors.accentDark,
    borderRadius: radius.pill, paddingVertical: spacing.md + 2, alignItems: "center",
    minHeight: 54, justifyContent: "center", ...shadow.soft,
  },
  startText: { color: "#fff", fontSize: font.body, fontWeight: "600" },
});
