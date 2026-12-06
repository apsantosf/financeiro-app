// src/components/CampoSenha.tsx

import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import {
  Platform,
  Pressable,
  ReturnKeyTypeOptions,
  StyleProp,
  StyleSheet,
  TextInput,
  View,
  ViewStyle,
} from "react-native";
import { webTooltip } from "../utils/tooltip";

interface CampoSenhaProps {
  value: string;
  onChangeText: (txt: string) => void;
  placeholder?: string;
  editable?: boolean;
  style?: StyleProp<ViewStyle>;
  onSubmitEditing?: () => void;
  returnKeyType?: ReturnKeyTypeOptions;
}

export function CampoSenha({
  value,
  onChangeText,
  placeholder = "Digite sua senha",
  editable = true,
  style,
  onSubmitEditing,
  returnKeyType,
}: CampoSenhaProps) {
  const [mostrar, setMostrar] = useState(false);

  // Oculta o olhinho nativo do Edge/IE na Web para evitar ícone duplicado
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const doc = (globalThis as any).document;
    if (!doc?.head) return;
    const id = "fin-hide-ms-password-reveal";
    if (!doc.getElementById(id)) {
      const styleEl = doc.createElement("style");
      styleEl.id = id;
      styleEl.textContent =
        "input::-ms-reveal, input::-ms-clear { display: none !important; }";
      doc.head.appendChild(styleEl);
    }
  }, []);

  const textoOlho = mostrar ? "Ocultar senha" : "Mostrar senha";

  return (
    <View style={[styles.container, style]}>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#9ca3af"
        secureTextEntry={!mostrar}
        autoCapitalize="none"
        autoCorrect={false}
        editable={editable}
        onSubmitEditing={onSubmitEditing}
        returnKeyType={returnKeyType}
      />
      <Pressable
        style={styles.btnOlho}
        onPress={() => setMostrar((prev) => !prev)}
        accessibilityLabel={textoOlho}
        {...webTooltip(textoOlho)}
      >
        <Ionicons
          name={mostrar ? "eye-off-outline" : "eye-outline"}
          size={20}
          color="#4b5563"
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    backgroundColor: "#fff",
    overflow: "hidden",
  },
  input: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    color: "#111827",
  },
  btnOlho: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    justifyContent: "center",
    alignItems: "center",
  },
});
