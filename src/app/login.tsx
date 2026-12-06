// src/app/login.tsx

import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CampoSenha } from "../components/CampoSenha";
import {
  definirSenha,
  marcarDesbloqueado,
  senhaJaConfigurada,
  validarSenha,
} from "../services/authService";

export default function TelaSenhaUnica() {
  const router = useRouter();
  const [carregando, setCarregando] = useState(true);
  const [jaTemSenha, setJaTemSenha] = useState(false);
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState("");

  useEffect(() => {
    senhaJaConfigurada().then((ok) => {
      setJaTemSenha(ok);
      setCarregando(false);
    });
  }, []);

  async function handleSubmit() {
    setErro("");
    try {
      if (!jaTemSenha) {
        if (senha.trim().length < 4) {
          setErro("A senha deve ter pelo menos 4 caracteres.");
          return;
        }
        if (senha !== confirmacao) {
          setErro("As senhas digitadas não conferem.");
          return;
        }
        await definirSenha(senha);
        marcarDesbloqueado(true);
        router.replace("/(tabs)");
      } else {
        const ok = await validarSenha(senha);
        if (!ok) {
          setErro("Senha incorreta.");
          return;
        }
        marcarDesbloqueado(true);
        router.replace("/(tabs)");
      }
    } catch (e: any) {
      setErro(e?.message || "Erro ao validar senha.");
    }
  }

  if (carregando) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#198754" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.card}>
        <Text style={styles.titulo}>Controle Financeiro</Text>
        <Text style={styles.subtitulo}>
          {jaTemSenha
            ? "Informe sua senha única para entrar"
            : "Primeiro acesso: crie sua senha única"}
        </Text>

        {erro !== "" && (
          <View style={styles.erroBox}>
            <Text style={styles.erroTexto}>{erro}</Text>
          </View>
        )}

        <Text style={styles.label}>Senha</Text>
        <CampoSenha
          style={styles.campo}
          value={senha}
          onChangeText={setSenha}
          placeholder="Mínimo 4 caracteres"
          onSubmitEditing={jaTemSenha ? handleSubmit : undefined}
          returnKeyType={jaTemSenha ? "done" : "next"}
        />

        {!jaTemSenha && (
          <>
            <Text style={styles.label}>Confirmar Senha</Text>
            <CampoSenha
              style={styles.campo}
              value={confirmacao}
              onChangeText={setConfirmacao}
              placeholder="Repita a senha"
              onSubmitEditing={handleSubmit}
              returnKeyType="done"
            />
          </>
        )}

        <Pressable style={styles.botao} onPress={handleSubmit}>
          <Text style={styles.botaoTexto}>
            {jaTemSenha ? "Desbloquear" : "Salvar Senha e Entrar"}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  container: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: "#f1f5f9",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 24,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
  },
  titulo: {
    fontSize: 22,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
  },
  subtitulo: {
    fontSize: 13,
    color: "#6b7280",
    textAlign: "center",
    marginTop: 6,
    marginBottom: 20,
  },
  label: { fontSize: 13, fontWeight: "600", color: "#374151", marginBottom: 4 },
  campo: {
    marginBottom: 14,
  },
  botao: {
    backgroundColor: "#198754",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 4,
  },
  botaoTexto: { color: "#fff", fontWeight: "700", fontSize: 15 },
  erroBox: {
    backgroundColor: "#fee2e2",
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  erroTexto: { color: "#b91c1c", fontSize: 13, textAlign: "center" },
});
