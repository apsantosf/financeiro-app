import { Ionicons } from "@expo/vector-icons";
import { Redirect, Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { estaDesbloqueado } from "../../services/authService";

export default function TabsLayout() {
  const insets = useSafeAreaInsets();

  if (!estaDesbloqueado()) {
    return <Redirect href="/login" />;
  }

  const paddingInferior = Math.max(insets.bottom, 12);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: "#198754",
        tabBarInactiveTintColor: "#6b7280",
        tabBarStyle: {
          height: 58 + paddingInferior,
          paddingTop: 6,
          paddingBottom: paddingInferior,
          backgroundColor: "#ffffff",
          borderTopWidth: 1,
          borderTopColor: "#e5e7eb",
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          marginTop: 2,
        },
        headerStyle: { backgroundColor: "#1f2937" },
        headerTintColor: "#fff",
        headerTitleStyle: { fontSize: 16, fontWeight: "700" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Resumo",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="wallet-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="diarias"
        options={{
          title: "Diárias",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="receipt-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="cartoes"
        options={{
          title: "Cartões",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="card-outline" size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="config"
        options={{
          title: "Sync / Config",
          tabBarLabel: "Config",
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="sync-outline" size={size} color={color} />
          ),
        }}
      />
    </Tabs>
  );
}
