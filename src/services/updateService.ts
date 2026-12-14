// src/services/updateService.ts

import Constants from "expo-constants";
import { Alert, BackHandler, Linking, Platform } from "react-native";
import appConfig from "../../app.json";

const PACKAGE_ANDROID =
  appConfig.expo.android?.package ?? "com.apsantosf.financeiropessoal";

export const VERSAO_APP_ATUAL =
  appConfig.expo.version ?? Constants.expoConfig?.version ?? "1.0.0";

export const VERSION_CODE_ATUAL = appConfig.expo.android?.versionCode ?? 0;

export interface ResultadoVerificacaoManual {
  status: "atualizado" | "disponivel" | "erro" | "indisponivel";
  titulo: string;
  mensagem: string;
  podeAbrirLoja: boolean;
}

let verificandoAtualizacao = false;

export async function abrirPaginaPlayStore(): Promise<void> {
  const urlMarket = `market://details?id=${PACKAGE_ANDROID}`;
  const urlWeb = `https://play.google.com/store/apps/details?id=${PACKAGE_ANDROID}`;

  try {
    const suportaMarket = await Linking.canOpenURL(urlMarket);
    if (suportaMarket) {
      await Linking.openURL(urlMarket);
      return;
    }
  } catch {
    // Fallback para URL web da Play Store
  }

  try {
    await Linking.openURL(urlWeb);
  } catch {
    Alert.alert(
      "Google Play Store",
      "Não foi possível abrir a Play Store automaticamente neste aparelho.",
    );
  }
}

function interpretarErroPlayCore(err: unknown): string {
  const bruto =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : JSON.stringify(err ?? "");

  const txt = bruto.toUpperCase();

  if (txt.includes("APP_NOT_OWNED") || txt.includes("-10")) {
    return (
      "Este aplicativo não foi instalado diretamente pela Google Play Store na conta ativa do aparelho (erro APP_NOT_OWNED / -10).\n\n" +
      "A atualização automática só funciona quando o app é baixado pelo link oficial de testes da Play Store."
    );
  }

  if (txt.includes("API_NOT_AVAILABLE") || txt.includes("-3")) {
    return "O serviço de atualização da Google Play Store não está disponível ou está desatualizado neste aparelho (erro -3).";
  }

  if (txt.includes("INSTALL_NOT_ALLOWED") || txt.includes("-6")) {
    return "A Play Store não permitiu iniciar a atualização agora (ex.: bateria muito baixa ou pouco espaço livre — erro -6).";
  }

  if (txt.includes("PLAY_STORE_NOT_FOUND") || txt.includes("-9")) {
    return "Aplicativo oficial da Google Play Store não encontrado ou desativado neste aparelho (erro -9).";
  }

  return bruto
    ? `Retorno técnico da Play Store:\n${bruto}`
    : "Não foi possível consultar a Google Play Store (sem internet ou serviço indisponível).";
}

async function carregarModuloUpdates() {
  const mod = await import("sp-react-native-in-app-updates");
  const SpInAppUpdates = mod.default;
  const IAUUpdateKind = mod.IAUUpdateKind;

  if (!SpInAppUpdates) {
    throw new Error(
      "Módulo nativo sp-react-native-in-app-updates indisponível nesta compilação.",
    );
  }

  return {
    SpInAppUpdates,
    immediateKind: IAUUpdateKind?.IMMEDIATE ?? 1,
  };
}

/**
 * Verificação automática silenciosa (usada na abertura e retorno ao primeiro plano).
 * - Se não houver internet ou houver falha externa, mantém o app funcionando offline.
 * - Se houver atualização disponível na Play Store, exige a atualização imediata
 *   com fallback direto para a página da loja caso o fluxo interno seja cancelado/falhe.
 */
export async function verificarAtualizacaoObrigatoria(): Promise<void> {
  if (Platform.OS !== "android" || __DEV__) return;
  if (verificandoAtualizacao) return;

  verificandoAtualizacao = true;
  let alertaAberto = false;

  try {
    const { SpInAppUpdates, immediateKind } = await carregarModuloUpdates();
    const inAppUpdates = new SpInAppUpdates(false);
    const result = await inAppUpdates.checkNeedsUpdate();

    if (result?.shouldUpdate) {
      try {
        await inAppUpdates.startUpdate({
          updateType: immediateKind,
        });
      } catch {
        alertaAberto = true;
        Alert.alert(
          "Atualização obrigatória",
          "Uma nova versão do APP Financeiro está disponível na Google Play Store. É necessário atualizar para continuar usando o aplicativo.",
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
              text: "Abrir Play Store",
              onPress: () => {
                verificandoAtualizacao = false;
                void abrirPaginaPlayStore();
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
    // Sem internet ou fora da Play Store: ignora e mantém o app operando offline
  } finally {
    if (!alertaAberto) {
      verificandoAtualizacao = false;
    }
  }
}

/**
 * Verificação manual acionada pelo usuário na aba Config.
 * Exibe o diagnóstico real da Google Play Store (sem engolir erros silenciosamente).
 */
export async function verificarAtualizacaoManual(): Promise<ResultadoVerificacaoManual> {
  if (Platform.OS !== "android") {
    return {
      status: "indisponivel",
      titulo: "Disponível no Android",
      mensagem: `A verificação automática via Google Play Store funciona apenas no aplicativo Android instalado pela loja.\n\nVersão atual: v${VERSAO_APP_ATUAL}.`,
      podeAbrirLoja: false,
    };
  }

  if (__DEV__) {
    return {
      status: "indisponivel",
      titulo: "Modo de desenvolvimento",
      mensagem: `A API da Google Play Store não executa em modo __DEV__.\n\nVersão local: v${VERSAO_APP_ATUAL} (build ${VERSION_CODE_ATUAL}).`,
      podeAbrirLoja: true,
    };
  }

  try {
    const { SpInAppUpdates, immediateKind } = await carregarModuloUpdates();
    const inAppUpdates = new SpInAppUpdates(false);
    const result = await inAppUpdates.checkNeedsUpdate();

    if (result?.shouldUpdate) {
      try {
        await inAppUpdates.startUpdate({
          updateType: immediateKind,
        });
        return {
          status: "disponivel",
          titulo: "Atualização iniciada",
          mensagem: "A tela de atualização da Google Play Store foi aberta.",
          podeAbrirLoja: false,
        };
      } catch (errStart) {
        return {
          status: "disponivel",
          titulo: "Nova versão disponível",
          mensagem:
            `A Google Play Store informou que existe uma atualização disponível${result.storeVersion ? ` (${result.storeVersion})` : ""}, mas a tela automática não foi concluída.\n\n` +
            interpretarErroPlayCore(errStart),
          podeAbrirLoja: true,
        };
      }
    }

    const detalhe = result?.reason ? `\nDetalhe: ${result.reason}` : "";
    return {
      status: "atualizado",
      titulo: "Aplicativo atualizado",
      mensagem:
        `A Google Play Store não indicou versão mais nova neste aparelho.\n\n` +
        `Versão instalada: v${VERSAO_APP_ATUAL} (build ${VERSION_CODE_ATUAL}).${detalhe}\n\n` +
        `Dica: em testes fechados, se uma versão acabou de ser publicada, toque em "Abrir Play Store" para atualizar o cache da loja.`,
      podeAbrirLoja: true,
    };
  } catch (err) {
    return {
      status: "erro",
      titulo: "Diagnóstico da Play Store",
      mensagem:
        `Não foi possível concluir a verificação automática (v${VERSAO_APP_ATUAL} • build ${VERSION_CODE_ATUAL}).\n\n` +
        interpretarErroPlayCore(err),
      podeAbrirLoja: true,
    };
  }
}
