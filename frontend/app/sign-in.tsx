import { useState } from "react";
import {
  View, Text, StyleSheet, TextInput, Pressable, ActivityIndicator,
  KeyboardAvoidingView, Platform, ScrollView,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/src/auth";
import { colors, spacing, font, radius, shadow } from "@/src/theme";

export default function SignIn() {
  const { signIn, signUp } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError("");
    if (!email.trim() || password.length < 6) {
      setError("Enter a valid email and a password of at least 6 characters.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "signin") await signIn(email.trim(), password);
      else await signUp(email.trim(), password);
      router.replace("/home");
    } catch (e: any) {
      setError(e.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={[styles.container, { paddingTop: insets.top + spacing.xxl }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.logoCircle}>
          <Ionicons name="leaf-outline" size={34} color={colors.accentDark} />
        </View>
        <Text style={styles.title}>Saathi</Text>
        <Text style={styles.subtitle}>
          A calm, memorial-style companion. Speak or write, and be gently heard.
        </Text>

        <View style={styles.card}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            testID="auth-email-input"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={colors.textFaint}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />
          <Text style={styles.label}>Password</Text>
          <TextInput
            testID="auth-password-input"
            value={password}
            onChangeText={setPassword}
            placeholder="••••••"
            placeholderTextColor={colors.textFaint}
            secureTextEntry
            style={styles.input}
          />
          {error ? <Text style={styles.error} testID="auth-error">{error}</Text> : null}

          <Pressable
            testID="auth-submit-button"
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
            onPress={submit}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {mode === "signin" ? "Sign in" : "Create account"}
              </Text>
            )}
          </Pressable>

          <Pressable
            testID="auth-toggle-mode"
            onPress={() => { setMode(mode === "signin" ? "signup" : "signin"); setError(""); }}
            style={styles.toggle}
          >
            <Text style={styles.toggleText}>
              {mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}
            </Text>
          </Pressable>
        </View>

        <Text style={styles.consentNote}>
          This is a memorial-style companion, not a real person and not a substitute for
          professional care. Your conversations stay private and can be deleted anytime.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  container: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, alignItems: "center" },
  logoCircle: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: colors.accentSoft,
    alignItems: "center", justifyContent: "center", marginBottom: spacing.md,
  },
  title: { fontSize: font.display, fontWeight: "700", color: colors.text },
  subtitle: {
    fontSize: font.body, color: colors.textMuted, textAlign: "center",
    marginTop: spacing.sm, marginBottom: spacing.xl, lineHeight: 22, paddingHorizontal: spacing.md,
  },
  card: {
    width: "100%", backgroundColor: colors.surface, borderRadius: radius.lg,
    padding: spacing.lg, ...shadow.soft, borderWidth: 1, borderColor: colors.border,
  },
  label: { fontSize: font.small, color: colors.textMuted, marginBottom: spacing.xs, marginTop: spacing.sm },
  input: {
    backgroundColor: colors.bg, borderRadius: radius.md, paddingHorizontal: spacing.md,
    paddingVertical: spacing.md, fontSize: font.body, color: colors.text,
    borderWidth: 1, borderColor: colors.border,
  },
  error: { color: colors.danger, fontSize: font.small, marginTop: spacing.md },
  primaryBtn: {
    backgroundColor: colors.accentDark, borderRadius: radius.pill, paddingVertical: spacing.md + 2,
    alignItems: "center", marginTop: spacing.lg, minHeight: 52, justifyContent: "center",
  },
  primaryBtnText: { color: "#fff", fontSize: font.body, fontWeight: "600" },
  pressed: { opacity: 0.85 },
  toggle: { alignItems: "center", marginTop: spacing.md, paddingVertical: spacing.sm },
  toggleText: { color: colors.accentDark, fontSize: font.small, fontWeight: "500" },
  consentNote: {
    fontSize: font.tiny, color: colors.textFaint, textAlign: "center",
    marginTop: spacing.xl, lineHeight: 18, paddingHorizontal: spacing.sm,
  },
});
