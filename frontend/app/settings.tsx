import { useEffect, useState } from "react";
import {
  View, Text, StyleSheet, Pressable, ScrollView, Switch, ActivityIndicator,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "@/src/api";
import { useAuth } from "@/src/auth";
import { colors, spacing, font, radius, shadow } from "@/src/theme";

const POLICY_VERSION = "2025-06-01-v1";

export default function Settings() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const [consented, setConsented] = useState(false);
  const [metrics, setMetrics] = useState<any>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const c = await api.currentConsent();
        setConsented(!!c.consent?.accepted);
        setMetrics(await api.metricsSummary());
      } catch {}
      setLoading(false);
    })();
  }, []);

  const toggleConsent = async (val: boolean) => {
    setConsented(val);
    try { await api.saveConsent(POLICY_VERSION, val); } catch {}
  };

  const doDelete = async () => {
    try { await api.deleteAllData(); } catch {}
    setConfirmDelete(false);
    router.replace("/home");
  };

  const logout = async () => { await signOut(); router.replace("/sign-in"); };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable testID="settings-back" onPress={() => router.back()} hitSlop={10} style={styles.hIcon}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <Text style={styles.account}>{user?.email}</Text>

        <Text style={styles.sectionTitle}>Consent & privacy</Text>
        <View style={styles.card}>
          <Text style={styles.body}>
            Saathi is a memorial-style conversational companion. It is not the deceased
            person, not a real individual, and not a substitute for professional or medical
            care. Voice recordings and transcripts are stored to power your conversations and
            can be deleted at any time. You may withdraw consent whenever you wish.
          </Text>
          <View style={styles.consentRow}>
            <Text style={styles.consentLabel}>I acknowledge and consent</Text>
            <Switch
              testID="consent-switch"
              value={consented}
              onValueChange={toggleConsent}
              trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor="#fff"
            />
          </View>
          <Text style={styles.policyVersion}>Policy version {POLICY_VERSION}</Text>
        </View>

        <Text style={styles.sectionTitle}>Your metrics</Text>
        <View style={styles.card}>
          {loading ? (
            <ActivityIndicator color={colors.accent} />
          ) : metrics ? (
            <View testID="metrics-panel">
              <MetricRow label="Conversations" value={String(metrics.conversations)} />
              <MetricRow label="LLM latency (p50)" value={`${metrics.latency?.llm?.p50_ms || 0} ms`} />
              <MetricRow label="STT latency (p50)" value={`${metrics.latency?.stt?.p50_ms || 0} ms`} />
              <MetricRow label="TTS latency (p50)" value={`${metrics.latency?.tts?.p50_ms || 0} ms`} />
              <MetricRow label="Provider failure rate" value={`${Math.round((metrics.failure_rate || 0) * 100)}%`} />
              <MetricRow label="Est. cost / conversation" value={`$${metrics.cost_per_conversation_usd || 0}`} />
              <MetricRow label="Total est. cost" value={`$${metrics.total_estimated_cost_usd || 0}`} last />
            </View>
          ) : (
            <Text style={styles.body}>No metrics yet.</Text>
          )}
        </View>

        <Text style={styles.sectionTitle}>Data</Text>
        <View style={styles.card}>
          {!confirmDelete ? (
            <Pressable testID="delete-data-button" onPress={() => setConfirmDelete(true)} style={styles.dangerRow}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
              <Text style={styles.dangerText}>Delete all my conversations & audio</Text>
            </Pressable>
          ) : (
            <View>
              <Text style={styles.body}>This permanently deletes all conversations and stored audio. Continue?</Text>
              <View style={styles.confirmRow}>
                <Pressable testID="cancel-delete" onPress={() => setConfirmDelete(false)} style={[styles.confirmBtn, styles.cancelBtn]}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
                <Pressable testID="confirm-delete" onPress={doDelete} style={[styles.confirmBtn, styles.deleteBtn]}>
                  <Text style={styles.deleteText}>Delete</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>

        <Pressable testID="sign-out-button" onPress={logout} style={styles.signOut}>
          <Ionicons name="log-out-outline" size={18} color={colors.textMuted} />
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function MetricRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.metricRow, !last && styles.metricBorder]}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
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
  account: { fontSize: font.small, color: colors.textMuted, marginBottom: spacing.md },
  sectionTitle: { fontSize: font.body, fontWeight: "700", color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, ...shadow.soft },
  body: { fontSize: font.small, color: colors.textMuted, lineHeight: 21 },
  consentRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.md },
  consentLabel: { fontSize: font.body, color: colors.text, fontWeight: "600" },
  policyVersion: { fontSize: font.tiny, color: colors.textFaint, marginTop: spacing.sm },
  metricRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: spacing.sm },
  metricBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  metricLabel: { fontSize: font.small, color: colors.textMuted },
  metricValue: { fontSize: font.small, color: colors.text, fontWeight: "600" },
  dangerRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  dangerText: { color: colors.danger, fontSize: font.body, fontWeight: "600" },
  confirmRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  confirmBtn: { flex: 1, paddingVertical: spacing.md, borderRadius: radius.md, alignItems: "center" },
  cancelBtn: { backgroundColor: colors.surfaceAlt },
  cancelText: { color: colors.text, fontWeight: "600" },
  deleteBtn: { backgroundColor: colors.danger },
  deleteText: { color: "#fff", fontWeight: "600" },
  signOut: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, marginTop: spacing.xl, paddingVertical: spacing.md },
  signOutText: { color: colors.textMuted, fontSize: font.body, fontWeight: "500" },
});
