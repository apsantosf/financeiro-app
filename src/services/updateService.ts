// src/services/updateService.ts

import Constants from "expo-constants";
import { Alert, BackHandler, Linking, Platform } from "react-native";
import SpInAppUpdates, { IAUUpdateKind } from "sp-react-native-in-app-updates";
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

function exibirAlertaObrigatorio(inAppUpdates: SpInAppUpdates): void {
  Alert.alert(
    "Atualização Obrigatória",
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
        text: "Atualizar Agora",
        onPress: () => {
          inAppUpdates
            .startUpdate({
              updateType: IAUUpdateKind.IMMEDIATE,
            })
            .then(() => {
              verificandoAtualizacao = false;
            })
            .catch(() => {
              // Se cancelar ou falhar o fluxo nativo, mantém trava com opção de ir direto à loja
              Alert.alert(
                "Atualização pendente",
                "Não foi possível concluir a atualização automática. Tente novamente ou abra a Google Play Store.",
                [
                  {
                    text: "Abrir Play Store",
                    onPress: () => {
                      verificandoAtualizacao = false;
                      void abrirPaginaPlayStore();
                    },
                  },
                  {
                    text: "Tentar novamente",
                    onPress: () => exibirAlertaObrigatorio(inAppUpdates),
                  },
                ],
                { cancelable: false },
              );
            });
        },
      },
    ],
    { cancelable: false },
  );
}

/**
 * Verificação automática (mesmo padrão validado do UpdateHelper.ts):
 * mostra o alerta travado antes de acionar startUpdate no clique do botão.
 */
export async function verificarAtualizacaoObrigatoria(): Promise<void> {
  if (Platform.OS !== "android" || __DEV__) return;
  if (verificandoAtualizacao) return;

  verificandoAtualizacao = true;

  try {
    const inAppUpdates = new SpInAppUpdates(false);
    const result = await inAppUpdates.checkNeedsUpdate();

    if (result?.shouldUpdate) {
      exibirAlertaObrigatorio(inAppUpdates);
      return;
    }

    verificandoAtualizacao = false;
  } catch (error) {
    console.log("Erro ao verificar atualização no Google Play:", error);
    verificandoAtualizacao = false;
  }
}

/**
 * Verificação manual acionada na aba Config (exibe diagnóstico real da Play Store).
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
    const inAppUpdates = new SpInAppUpdates(false);
    const result = await inAppUpdates.checkNeedsUpdate();

    if (result?.shouldUpdate) {
      exibirAlertaObrigatorio(inAppUpdates);
      return {
        status: "disponivel",
        titulo: "Nova versão disponível",
        mensagem: "O aviso de atualização foi exibido na tela.",
        podeAbrirLoja: false,
      };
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