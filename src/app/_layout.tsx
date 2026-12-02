import { Stack } from "expo-router";
import { Platform, StyleSheet, View } from "react-native";

export default function RootLayout() {
  return (
    <View style={styles.outer}>
      <View style={styles.phoneFrame}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="login" />
          <Stack.Screen name="(tabs)" />
        </Stack>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    backgroundColor: Platform.OS === "web" ? "#e5e7eb" : "#f8f9fa",
    alignItems: "center",
  },
  phoneFrame: {
    flex: 1,
    width: "100%",
    maxWidth: Platform.OS === "web" ? 440 : undefined,
    backgroundColor: "#f8f9fa",
    ...(Platform.OS === "web"
      ? {
          borderLeftWidth: 1,
          borderRightWidth: 1,
          borderColor: "#d1d5db",
        }
      : {}),
  },
});
