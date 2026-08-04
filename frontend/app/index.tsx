import { useEffect } from "react";
import { View, Text, StyleSheet, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/src/auth";
import { colors, spacing, font } from "@/src/theme";

// Splash / session check — routes to home or sign-in.
export default function Index() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    router.replace(user ? "/home" : "/sign-in");
  }, [loading, user]);

  return (
    <View style={styles.container} testID="splash-screen">
      <View style={styles.logoCircle}>
        <Ionicons name="leaf-outline" size={42} color={colors.accentDark} />
      </View>
      <Text style={styles.title}>Saathi</Text>
      <Text style={styles.subtitle}>a gentle space to remember</Text>
      <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xl }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  logoCircle: {
    width: 92, height: 92, borderRadius: 46, backgroundColor: colors.accentSoft,
    alignItems: "center", justifyContent: "center", marginBottom: spacing.lg,
  },
  title: { fontSize: font.display, fontWeight: "700", color: colors.text, letterSpacing: 0.5 },
  subtitle: { fontSize: font.body, color: colors.textMuted, marginTop: spacing.xs, fontStyle: "italic" },
});
