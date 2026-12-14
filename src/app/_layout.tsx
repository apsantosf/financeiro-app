// src/app/_layout.tsx

import { Stack, usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import {
  Alert,
  AppState,
  BackHandler,
  Platform,
  StyleSheet,
  View,
} from "react-native";
import {
  estaDesbloqueado,
  estaEmAutenticacaoBiometrica,
  getTimeoutBloqueioMin,
  getUltimaAtividade,
  inscreverTimeoutBloqueio,
  marcarDesbloqueado,
  registrarAtividade,
} from "../services/authService";

let verificandoAtualizacao = false;

async function verificarAtualizacaoObrigatoria() {
  if (Platform.OS !== "android" || __DEV__) return;
  if (verificandoAtualizacao) return;

  verificandoAtualizacao = true;
  let alertaAberto = false;

  try {
    const { default: SpInAppUpdates, IAUUpdateKind } =
      await import("sp-react-native-in-app-updates");

    const inAppUpdates = new SpInAppUpdates(false);
    const result = await inAppUpdates.checkNeedsUpdate();

    if (result.shouldUpdate) {
      try {
        await inAppUpdates.startUpdate({
          updateType: IAUUpdateKind.IMMEDIATE,
        });
      } catch {
        // Se o usuário cancelar a tela da Play Store, impede continuar sem atualizar
        alertaAberto = true;
        Alert.alert(
          "Atualização obrigatória",
          "Uma nova versão do APP Financeiro está disponível. É necessário atualizar para continuar usando o aplicativo.",
          [
            {
              text: "Sair",
              style: "cancel",
              onPress: () => {
                verificandoAtualizacao = false;
                BackHandler.exitApp();
              },
            },
            {
              text: "Atualizar agora",
              onPress: () => {
                verificandoAtualizacao = false;
                void verificarAtualizacaoObrigatoria();
              },
            },
          ],
          { cancelable: false },
        );
      }
    }
  } catch {
    // Sem internet ou fora da Play Store: ignora e mantém o app funcionando offline
  } finally {
    if (!alertaAberto) {
      verificandoAtualizacao = false;
    }
  }
}

export default function RootLayout() {
  const router = useRouter();
  const pathname = usePathname();

  const routerRef = useRef(router);
  const pathnameRef = useRef(pathname);
  const timeoutMinRef = useRef<number>(15);

  routerRef.current = router;
  pathnameRef.current = pathname;

  useEffect(() => {
    let ativo = true;

    void verificarAtualizacaoObrigatoria();

    getTimeoutBloqueioMin().then((min) => {
      if (ativo) {
        timeoutMinRef.current = min;
      }
    });

    const cancelarInscricao = inscreverTimeoutBloqueio((min) => {
      timeoutMinRef.current = min;
    });

    function verificarBloqueio() {
      const limiteMin = timeoutMinRef.current;
      if (limiteMin <= 0) return;
      if (!estaDesbloqueado()) return;
      if (estaEmAutenticacaoBiometrica()) return;
      if (pathnameRef.current === "/login" || pathnameRef.current === "/") {
        return;
      }

      const limiteMs = limiteMin * 60 * 1000;
      if (Date.now() - getUltimaAtividade() >= limiteMs) {
        marcarDesbloqueado(false);
        routerRef.current.replace("/login");
      }
    }

    // Checagem periódica (cobre tela aberta sem atividade)
    const intervalo = setInterval(verificarBloqueio, 5000);

    // Retorno de segundo plano no Android/iOS (estilo app de banco)
    const subAppState = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        verificarBloqueio();
        void verificarAtualizacaoObrigatoria();
      }
    });

    // Atividade, idioma pt-BR (evita tradução automática quebrar o DOM) e troca de aba na Web
    let removerWebListeners: (() => void) | undefined;
    if (Platform.OS === "web" && typeof window !== "undefined") {
      if (typeof document !== "undefined") {
        document.documentElement.lang = "pt-BR";
        document.documentElement.setAttribute("translate", "no");
        document.documentElement.classList.add("notranslate");
        if (
          !document.querySelector('meta[name="google"][content="notranslate"]')
        ) {
          const meta = document.createElement("meta");
          meta.name = "google";
          meta.content = "notranslate";
          document.head?.appendChild(meta);
        }
      }

      const eventos = [
        "mousemove",
        "mousedown",
        "keydown",
        "scroll",
        "touchstart",
      ] as const;

      const onAtividade = () => registrarAtividade();
      const onVisibilidade = () => {
        if (document.visibilityState === "visible") {
          verificarBloqueio();
        }
      };

      eventos.forEach((ev) => {
        window.addEventListener(ev, onAtividade, { passive: true });
      });
      document.addEventListener("visibilitychange", onVisibilidade);

      removerWebListeners = () => {
        eventos.forEach((ev) => {
          window.removeEventListener(ev, onAtividade);
        });
        document.removeEventListener("visibilitychange", onVisibilidade);
      };
    }

    return () => {
      ativo = false;
      cancelarInscricao();
      clearInterval(intervalo);
      subAppState.remove();
      if (removerWebListeners) {
        removerWebListeners();
      }
    };
  }, []);

  return (
    <View
      style={styles.outer}
      onStartShouldSetResponderCapture={() => {
        registrarAtividade();
        return false;
      }}
    >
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
