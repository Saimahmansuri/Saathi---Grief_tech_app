import { useCallback, useEffect, useRef, useState } from "react";
import {
  View, Text, StyleSheet, Pressable, TextInput, FlatList, ActivityIndicator,
  KeyboardAvoidingView, Platform,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useAudioRecorder, useAudioPlayer, RecordingPresets, AudioModule, setAudioModeAsync,
} from "expo-audio";
import { api, mediaUrl } from "@/src/api";
import { colors, spacing, font, radius, shadow } from "@/src/theme";

type Msg = {
  id: string; role: "user" | "assistant"; text?: string; transcript?: string;
  audio_asset_url?: string | null; tts_failed?: boolean; pending?: boolean; bookmarked?: boolean;
};

const STATUS_LABEL: Record<string, string> = {
  sending: "Sending…", transcribing: "Transcribing your words…",
  thinking: "Reflecting…", generating: "Generating voice…",
};

const STARTERS: Record<string, string[]> = {
  "hi-IN": [
    "मैं आज उन्हें बहुत याद कर रहा/रही हूँ।",
    "मुझे नहीं पता कहाँ से शुरू करूँ।",
    "आज मन थोड़ा भारी है।",
  ],
  "gu-IN": [
    "હું આજે તેમને ખૂબ યાદ કરું છું.",
    "મને ખબર નથી ક્યાંથી શરૂ કરું.",
    "આજે મન થોડું ભારે છે.",
  ],
};

export default function Conversation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList>(null);

  const [messages, setMessages] = useState<Msg[]>([]);
  const [title, setTitle] = useState("Conversation");
  const [language, setLanguage] = useState("hi-IN");
  const [input, setInput] = useState("");
  const [status, setStatus] = useState<string>("idle");
  const [loading, setLoading] = useState(true);
  const [showMenu, setShowMenu] = useState(false);
  const [recording, setRecording] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const player = useAudioPlayer();

  const scrollToEnd = () => setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);

  const load = useCallback(async () => {
    try {
      const res = await api.getConversation(id);
      setTitle(res.conversation.title);
      setLanguage(res.conversation.language || "hi-IN");
      setMessages(res.messages);
      scrollToEnd();
    } catch {}
    setLoading(false);
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const playAudio = async (msg: Msg) => {
    const url = mediaUrl(msg.audio_asset_url);
    if (!url) return;
    try {
      player.replace({ uri: url });
      player.play();
      setPlayingId(msg.id);
    } catch {}
  };

  const busy = status !== "idle";

  const appendPending = (userContent: string, audio: boolean) => {
    const uid = `pending-${Date.now()}`;
    setMessages((m) => [...m, { id: uid, role: "user", transcript: audio ? "…" : userContent, pending: true }]);
    scrollToEnd();
    return uid;
  };

  const runStages = (audio: boolean) => {
    setStatus(audio ? "transcribing" : "sending");
    const seq = audio ? ["transcribing", "thinking", "generating"] : ["sending", "thinking", "generating"];
    let i = 0;
    const timer = setInterval(() => {
      i = Math.min(i + 1, seq.length - 1);
      setStatus(seq[i]);
    }, 1200);
    return timer;
  };

  const finalize = (userId: string, res: any, userTextFallback: string) => {
    setMessages((m) => {
      const next = m.map((x) =>
        x.id === userId ? { ...x, transcript: res.user_transcript || userTextFallback, pending: false } : x);
      if (res.assistant_text) {
        next.push({
          id: res.message_id, role: "assistant", text: res.assistant_text,
          audio_asset_url: res.audio_asset_url, tts_failed: res.fallback?.tts_failed,
        });
      }
      return next;
    });
    scrollToEnd();
    if (res.audio_asset_url) setTimeout(() => playAudio({ id: res.message_id, role: "assistant", audio_asset_url: res.audio_asset_url }), 300);
  };

  const sendText = async (override?: string) => {
    const text = (typeof override === "string" ? override : input).trim();
    if (!text || busy) return;
    if (typeof override !== "string") setInput("");
    const uid = appendPending(text, false);
    const timer = runStages(false);
    try {
      const res = await api.sendText(id, text);
      finalize(uid, res, text);
    } catch {
      setMessages((m) => m.map((x) => (x.id === uid ? { ...x, pending: false } : x)));
      setStatus("error");
      setTimeout(() => setStatus("idle"), 2500);
      clearInterval(timer);
      return;
    }
    clearInterval(timer);
    setStatus("idle");
  };

  const toggleBookmark = async (msg: Msg) => {
    setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, bookmarked: !x.bookmarked } : x)));
    try { await api.bookmark(msg.id); } catch {
      setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, bookmarked: msg.bookmarked } : x)));
    }
  };

  const toggleRecord = async () => {
    if (busy) return;
    if (recording) {
      setRecording(false);
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) { setStatus("idle"); return; }
      const uid = appendPending("", true);
      const timer = runStages(true);
      try {
        const form = new FormData();
        // @ts-ignore RN FormData file
        form.append("file", { uri, name: "speech.m4a", type: "audio/mp4" });
        const res = await api.sendAudio(id, form);
        if (res.error) {
          setMessages((m) => m.filter((x) => x.id !== uid));
          setStatus("error");
          setTimeout(() => setStatus("idle"), 2500);
          clearInterval(timer);
          return;
        }
        finalize(uid, res, "");
      } catch {
        setMessages((m) => m.filter((x) => x.id !== uid));
        setStatus("error");
        setTimeout(() => setStatus("idle"), 2500);
        clearInterval(timer);
        return;
      }
      clearInterval(timer);
      setStatus("idle");
    } else {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
    }
  };

  const retryVoice = async (msg: Msg) => {
    try {
      const res = await api.retryVoice(msg.id);
      setMessages((m) => m.map((x) => (x.id === msg.id
        ? { ...x, audio_asset_url: res.audio_asset_url, tts_failed: false } : x)));
      playAudio({ ...msg, audio_asset_url: res.audio_asset_url, tts_failed: false });
    } catch {}
  };

  const remove = async () => {
    setShowMenu(false);
    try { await api.deleteConversation(id); } catch {}
    router.replace("/home");
  };

  const renderMsg = ({ item }: { item: Msg }) => {
    const isUser = item.role === "user";
    return (
      <View style={[styles.row, isUser ? styles.rowRight : styles.rowLeft]}>
        <View style={[styles.bubble, isUser ? styles.userBubble : styles.assistantBubble]} testID={`message-${item.role}`}>
          <Text style={[styles.bubbleText, isUser && { color: colors.text }]}>
            {isUser ? item.transcript : item.text}
          </Text>
          {!isUser && (item.audio_asset_url || item.text) && (
            <View style={styles.bubbleFooter}>
              {item.audio_asset_url && (
                <Pressable
                  testID={`play-audio-${item.id}`}
                  onPress={() => playAudio(item)}
                  style={styles.footerAction}
                >
                  <Ionicons
                    name={playingId === item.id ? "volume-high" : "play-circle"}
                    size={18} color={colors.accentDark}
                  />
                  <Text style={styles.playText}>Play voice</Text>
                </Pressable>
              )}
              {!item.pending && (
                <Pressable
                  testID={`bookmark-${item.id}`}
                  onPress={() => toggleBookmark(item)}
                  style={styles.footerAction}
                  hitSlop={8}
                >
                  <Ionicons
                    name={item.bookmarked ? "bookmark" : "bookmark-outline"}
                    size={16} color={item.bookmarked ? colors.accentDark : colors.textFaint}
                  />
                  <Text style={[styles.playText, !item.bookmarked && { color: colors.textFaint }]}>
                    {item.bookmarked ? "Saved" : "Save"}
                  </Text>
                </Pressable>
              )}
            </View>
          )}
          {!isUser && item.tts_failed && (
            <Pressable testID={`retry-voice-${item.id}`} onPress={() => retryVoice(item)} style={styles.retryBtn}>
              <Ionicons name="refresh" size={15} color={colors.danger} />
              <Text style={styles.retryText}>Voice unavailable — retry</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={0}
    >
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="conv-back" onPress={() => router.replace("/home")} hitSlop={10} style={styles.hIcon}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
        <Pressable testID="conv-menu" onPress={() => setShowMenu((s) => !s)} hitSlop={10} style={styles.hIcon}>
          <Ionicons name="ellipsis-vertical" size={20} color={colors.text} />
        </Pressable>
      </View>

      {showMenu && (
        <Pressable style={styles.menuOverlay} onPress={() => setShowMenu(false)}>
          <View style={[styles.menu, { top: insets.top + 48 }]}>
            <Pressable testID="delete-conversation" onPress={remove} style={styles.menuItem}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
              <Text style={styles.menuText}>Delete conversation</Text>
            </Pressable>
          </View>
        </Pressable>
      )}

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xxl }} />
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderMsg}
          contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.lg }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.hint} testID="conv-empty">
              <Ionicons name="chatbubble-ellipses-outline" size={30} color={colors.accent} />
              <Text style={styles.hintText}>Share a memory or a feeling. Speak or type — you'll be gently heard.</Text>
              <View style={styles.starters}>
                {(STARTERS[language] || STARTERS["hi-IN"]).map((s, i) => (
                  <Pressable
                    key={i}
                    testID={`starter-${i}`}
                    onPress={() => sendText(s)}
                    style={({ pressed }) => [styles.starterChip, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={styles.starterText}>{s}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          }
        />
      )}

      {busy && (
        <View style={styles.statusBar} testID="turn-status">
          {status === "error" ? (
            <Text style={styles.statusError}>Something went wrong. Please try again.</Text>
          ) : (
            <>
              <ActivityIndicator size="small" color={colors.accentDark} />
              <Text style={styles.statusText}>{STATUS_LABEL[status] || "Working…"}</Text>
            </>
          )}
        </View>
      )}

      <View style={[styles.inputBar, { paddingBottom: insets.bottom + spacing.sm }]}>
        <TextInput
          testID="message-input"
          value={input}
          onChangeText={setInput}
          placeholder="Type a message…"
          placeholderTextColor={colors.textFaint}
          style={styles.input}
          editable={!busy}
          multiline
          onSubmitEditing={sendText}
        />
        {input.trim().length > 0 ? (
          <Pressable testID="send-text-button" onPress={sendText} style={styles.sendBtn} disabled={busy}>
            <Ionicons name="arrow-up" size={22} color="#fff" />
          </Pressable>
        ) : (
          <Pressable
            testID="mic-button"
            onPress={toggleRecord}
            style={[styles.sendBtn, recording && styles.recording]}
            disabled={busy && !recording}
          >
            <Ionicons name={recording ? "stop" : "mic"} size={22} color="#fff" />
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.md, paddingBottom: spacing.sm,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.bg,
  },
  headerTitle: { flex: 1, textAlign: "center", fontSize: font.heading, fontWeight: "700", color: colors.text, marginHorizontal: spacing.sm },
  hIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  menuOverlay: { ...StyleSheet.absoluteFillObject, zIndex: 20 },
  menu: {
    position: "absolute", right: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, ...shadow.soft, paddingVertical: spacing.xs,
  },
  menuItem: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  menuText: { color: colors.danger, fontSize: font.small, fontWeight: "600" },
  row: { marginBottom: spacing.sm, flexDirection: "row" },
  rowRight: { justifyContent: "flex-end" },
  rowLeft: { justifyContent: "flex-start" },
  bubble: { maxWidth: "82%", borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  userBubble: { backgroundColor: colors.userBubble, borderTopRightRadius: radius.sm },
  assistantBubble: { backgroundColor: colors.assistantBubble, borderTopLeftRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  bubbleText: { fontSize: font.body, color: colors.text, lineHeight: 23 },
  playBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.sm },
  bubbleFooter: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.sm },
  footerAction: { flexDirection: "row", alignItems: "center", gap: 5 },
  playText: { fontSize: font.small, color: colors.accentDark, fontWeight: "600" },
  starters: { marginTop: spacing.lg, width: "100%", gap: spacing.sm },
  starterChip: {
    backgroundColor: colors.surface, borderRadius: radius.lg, paddingVertical: spacing.md,
    paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border,
  },
  starterText: { fontSize: font.body, color: colors.text, lineHeight: 22 },
  retryBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.sm },
  retryText: { fontSize: font.small, color: colors.danger, fontWeight: "500" },
  hint: { alignItems: "center", marginTop: spacing.xxl, paddingHorizontal: spacing.xl, gap: spacing.sm },
  hintText: { fontSize: font.small, color: colors.textMuted, textAlign: "center", lineHeight: 20 },
  statusBar: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm, alignSelf: "center",
    backgroundColor: colors.surface, borderRadius: radius.pill, paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border,
  },
  statusText: { fontSize: font.small, color: colors.textMuted },
  statusError: { fontSize: font.small, color: colors.danger },
  inputBar: {
    flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, paddingHorizontal: spacing.md,
    paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg,
  },
  input: {
    flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 2, paddingBottom: spacing.sm + 2, fontSize: font.body, color: colors.text,
    borderWidth: 1, borderColor: colors.border, maxHeight: 120,
  },
  sendBtn: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accentDark,
    alignItems: "center", justifyContent: "center",
  },
  recording: { backgroundColor: colors.danger },
});
