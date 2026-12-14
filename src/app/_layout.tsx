// src/app/_layout.tsx

import { Stack, usePathname, useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import {
  estaDesbloqueado,
  estaEmAutenticacaoBiometrica,
  getTimeoutBloqueioMin,
  getUltimaAtividade,
  inscreverTimeoutBloqueio,
  marcarDesbloqueado,
  registrarAtividade,
} from "../services/authService";
import { verificarAtualizacaoObrigatoria } from "../services/updateService";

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
    let timerRetorno: ReturnType<typeof setTimeout> | null = null;

    // Aguarda a Activity do Android e a Splash Screen finalizarem antes de consultar a Play Store
    const timerInicial = setTimeout(() => {
      if (ativo) {
        void verificarAtualizacaoObrigatoria();
      }
    }, 1500);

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
        if (timerRetorno) clearTimeout(timerRetorno);
        timerRetorno = setTimeout(() => {
          if (ativo) {
            void verificarAtualizacaoObrigatoria();
          }
        }, 600);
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
      clearTimeout(timerInicial);
      if (timerRetorno) clearTimeout(timerRetorno);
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
