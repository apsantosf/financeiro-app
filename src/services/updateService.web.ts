// src/services/updateService.web.ts

import Constants from "expo-constants";
import appConfig from "../../app.json";

export const VERSAO_APP_ATUAL =
  appConfig.expo.version ?? Constants.expoConfig?.version ?? "1.0.0";

export const VERSION_CODE_ATUAL = appConfig.expo.android?.versionCode ?? 0;

export interface ResultadoVerificacaoManual {
  status: "atualizado" | "disponivel" | "erro" | "indisponivel";
  titulo: string;
  mensagem: string;
  podeAbrirLoja: boolean;
}

export async function abrirPaginaPlayStore(): Promise<void> {
  if (typeof window !== "undefined") {
    const pkg =
      appConfig.expo.android?.package ?? "com.apsantosf.financeiropessoal";
    window.open(
      `https://play.google.com/store/apps/details?id=${pkg}`,
      "_blank",
      "noopener,noreferrer",
    );
  }
}

export async function verificarAtualizacaoObrigatoria(): Promise<void> {
  // Ignorado no ambiente Web para evitar importação do módulo nativo Android
}

export async function verificarAtualizacaoManual(): Promise<ResultadoVerificacaoManual> {
  return {
    status: "indisponivel",
    titulo: "Disponível no Android",
    mensagem: `A verificação automática via Google Play Store funciona apenas no aplicativo Android instalado pela loja.\n\nVersão atual: v${VERSAO_APP_ATUAL}.`,
    podeAbrirLoja: false,
  };
}
