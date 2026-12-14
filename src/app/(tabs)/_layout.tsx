// src/app/(tabs)/_layout.tsx

import { Ionicons } from "@expo/vector-icons";
import Constants from "expo-constants";
import { Redirect, Tabs } from "expo-router";
import { Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import appConfig from "../../../app.json";
import { estaDesbloqueado } from "../../services/authService";

const VERSAO_APP =
  appConfig.expo.version ?? Constants.expoConfig?.version ?? "1.0.0";

const corIcone = (color: unknown): string =>
  typeof color === "string" ? color : "#6b7280";

export default function TabsLayout() {
  const insets = useSafeAreaInsets();

  if (!estaDesbloqueado()) {
    return <Redirect href="/login" />;
  }

  const paddingInferior = Math.max(insets.bottom, 8);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: "#198754",
        tabBarInactiveTintColor: "#6b7280",
        tabBarLabelPosition: "below-icon",
        tabBarStyle: {
          height: 66 + paddingInferior,
          paddingTop: 6,
          paddingBottom: paddingInferior,
          backgroundColor: "#ffffff",
          borderTopWidth: 1,
          borderTopColor: "#e5e7eb",
        },
        tabBarItemStyle: {
          paddingVertical: 2,
          justifyContent: "center",
        },
        tabBarIconStyle: {
          height: 24,
          marginBottom: 0,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          lineHeight: 15,
          marginTop: 2,
          marginBottom: 2,
        },
        headerStyle: { backgroundColor: "#1f2937" },
        headerTintColor: "#fff",
        headerTitleStyle: { fontSize: 16, fontWeight: "700" },
        headerRight: () => (
          <Text
            style={{
              color: "#d1d5db",
              backgroundColor: "#374151",
              fontSize: 11,
              fontWeight: "700",
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 999,
              marginRight: 12,
              overflow: "hidden",
            }}
          >
            v{VERSAO_APP}
          </Text>
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Resumo",
          tabBarIcon: ({ color }) => (
            <Ionicons name="wallet-outline" size={22} color={corIcone(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="diarias"
        options={{
          title: "Diárias",
          tabBarIcon: ({ color }) => (
            <Ionicons
              name="receipt-outline"
              size={22}
              color={corIcone(color)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="cartoes"
        options={{
          title: "Cartões",
          tabBarIcon: ({ color }) => (
            <Ionicons name="card-outline" size={22} color={corIcone(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="graficos"
        options={{
          title: "Gráficos",
          tabBarIcon: ({ color }) => (
            <Ionicons
              name="bar-chart-outline"
              size={22}
              color={corIcone(color)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="config"
        options={{
          title: "Sync / Config",
          tabBarLabel: "Config",
          tabBarIcon: ({ color }) => (
            <Ionicons name="sync-outline" size={22} color={corIcone(color)} />
          ),
        }}
      />
    </Tabs>
  );
}
