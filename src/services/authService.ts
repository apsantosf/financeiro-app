//   src/services/authService.ts

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY_SENHA_HASH = "financeiro_senha_unica_hash";
const KEY_TIMEOUT_MIN = "financeiro_timeout_bloqueio_min";
const KEY_BIOMETRIA_ATIVA = "financeiro_biometria_ativa";
const SALT_LOCAL = "fin_android_v1_salt_";

export const OPCOES_TIMEOUT_MIN = [1, 5, 15, 30, 60, 0] as const;

export interface StatusBiometria {
  suportada: boolean;
  cadastrada: boolean;
  disponivel: boolean;
  ativa: boolean;
  rotulo: string;
  motivoIndisponivel?: string;
}

export interface ResultadoBiometria {
  sucesso: boolean;
  cancelado: boolean;
  erro?: string;
}

type TimeoutListener = (minutos: number) => void;
const timeoutListeners = new Set<TimeoutListener>();

let sessaoDesbloqueada = false;
let ultimaAtividadeMs = Date.now();
let ultimoRegistroMs = 0;
let biometriaEmAndamento = false;
let bloquearAutoBiometriaProximoLogin = false;

async function lerSeguro(chave: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return AsyncStorage.getItem(chave);
  }
  return SecureStore.getItemAsync(chave);
}

async function salvarSeguro(chave: string, valor: string): Promise<void> {
  if (Platform.OS === "web") {
    await AsyncStorage.setItem(chave, valor);
    return;
  }
  await SecureStore.setItemAsync(chave, valor);
}

async function gerarHash(senha: string): Promise<string> {
  const texto = SALT_LOCAL + senha.trim();
  try {
    return await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      texto,
    );
  } catch {
    // Fallback determinístico para navegador em HTTP não-localhost
    let h = 2166136261;
    for (let i = 0; i < texto.length; i++) {
      h ^= texto.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return "fb_" + (h >>> 0).toString(16);
  }
}

export async function senhaJaConfigurada(): Promise<boolean> {
  const hash = await lerSeguro(KEY_SENHA_HASH);
  return !!hash;
}

export async function definirSenha(novaSenha: string): Promise<void> {
  if (novaSenha.trim().length < 4) {
    throw new Error("A senha deve ter pelo menos 4 caracteres.");
  }
  const hash = await gerarHash(novaSenha);
  await salvarSeguro(KEY_SENHA_HASH, hash);
}

export async function validarSenha(senhaDigitada: string): Promise<boolean> {
  const hashSalvo = await lerSeguro(KEY_SENHA_HASH);
  if (!hashSalvo) return false;
  const hashDigitado = await gerarHash(senhaDigitada);
  return hashDigitado === hashSalvo;
}

export async function alterarSenha(
  senhaAtual: string,
  novaSenha: string,
): Promise<void> {
  const ok = await validarSenha(senhaAtual);
  if (!ok) {
    throw new Error("Senha atual incorreta.");
  }
  await definirSenha(novaSenha);
}

export function estaDesbloqueado(): boolean {
  return sessaoDesbloqueada;
}

export function marcarDesbloqueado(valor: boolean): void {
  sessaoDesbloqueada = valor;
  if (valor) {
    ultimaAtividadeMs = Date.now();
    ultimoRegistroMs = ultimaAtividadeMs;
  }
}

export function registrarAtividade(): void {
  const agora = Date.now();
  if (agora - ultimoRegistroMs < 1000) return;
  ultimoRegistroMs = agora;
  ultimaAtividadeMs = agora;
}

export function getUltimaAtividade(): number {
  return ultimaAtividadeMs;
}

export function estaEmAutenticacaoBiometrica(): boolean {
  return biometriaEmAndamento;
}

export function sinalizarBloqueioManual(): void {
  bloquearAutoBiometriaProximoLogin = true;
}

export function consumirBloqueioManual(): boolean {
  const valor = bloquearAutoBiometriaProximoLogin;
  bloquearAutoBiometriaProximoLogin = false;
  return valor;
}

export async function getTimeoutBloqueioMin(): Promise<number> {
  const raw = await AsyncStorage.getItem(KEY_TIMEOUT_MIN);
  if (raw === null) return 15;
  const parsed = Number(raw);
  if (Number.isNaN(parsed) || parsed < 0) return 15;
  return parsed;
}

export async function setTimeoutBloqueioMin(minutos: number): Promise<void> {
  const valor = Math.max(0, Math.floor(minutos));
  await AsyncStorage.setItem(KEY_TIMEOUT_MIN, String(valor));
  ultimaAtividadeMs = Date.now();
  ultimoRegistroMs = ultimaAtividadeMs;
  timeoutListeners.forEach((cb) => cb(valor));
}

export function inscreverTimeoutBloqueio(
  listener: TimeoutListener,
): () => void {
  timeoutListeners.add(listener);
  return () => {
    timeoutListeners.delete(listener);
  };
}

function resolverRotuloBiometria(
  tipos: LocalAuthentication.AuthenticationType[],
): string {
  const temDigital = tipos.includes(
    LocalAuthentication.AuthenticationType.FINGERPRINT,
  );
  const temFacial = tipos.includes(
    LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION,
  );
  if (temDigital && temFacial) return "Digital / Biometria";
  if (temDigital) return "Digital";
  if (temFacial) return "Reconhecimento Facial";
  return "Biometria";
}

export async function getBiometriaAtiva(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  const raw = await AsyncStorage.getItem(KEY_BIOMETRIA_ATIVA);
  return raw === "1";
}

export async function setBiometriaAtiva(ativa: boolean): Promise<void> {
  if (Platform.OS === "web") return;
  await AsyncStorage.setItem(KEY_BIOMETRIA_ATIVA, ativa ? "1" : "0");
}

export async function obterStatusBiometria(): Promise<StatusBiometria> {
  if (Platform.OS === "web") {
    return {
      suportada: false,
      cadastrada: false,
      disponivel: false,
      ativa: false,
      rotulo: "Biometria",
      motivoIndisponivel:
        "Disponível apenas no aplicativo mobile (Android/iOS). No navegador, utilize a senha única.",
    };
  }

  try {
    const [suportada, cadastrada, tipos, ativaSalva] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
      getBiometriaAtiva(),
    ]);

    const rotulo = resolverRotuloBiometria(tipos);

    if (!suportada) {
      return {
        suportada: false,
        cadastrada: false,
        disponivel: false,
        ativa: false,
        rotulo,
        motivoIndisponivel:
          "Este aparelho não possui sensor biométrico compatível.",
      };
    }

    if (!cadastrada) {
      return {
        suportada: true,
        cadastrada: false,
        disponivel: false,
        ativa: false,
        rotulo,
        motivoIndisponivel:
          "Nenhuma digital ou biometria cadastrada nas configurações deste aparelho.",
      };
    }

    return {
      suportada: true,
      cadastrada: true,
      disponivel: true,
      ativa: ativaSalva,
      rotulo,
    };
  } catch {
    return {
      suportada: false,
      cadastrada: false,
      disponivel: false,
      ativa: false,
      rotulo: "Biometria",
      motivoIndisponivel:
        "Não foi possível verificar a biometria neste aparelho.",
    };
  }
}

export async function autenticarComBiometria(
  promptMessage = "Desbloquear Controle Financeiro",
): Promise<ResultadoBiometria> {
  if (Platform.OS === "web") {
    return {
      sucesso: false,
      cancelado: false,
      erro: "Biometria não disponível no navegador.",
    };
  }

  if (biometriaEmAndamento) {
    return { sucesso: false, cancelado: true };
  }

  biometriaEmAndamento = true;
  registrarAtividade();

  try {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: "Usar senha única",
      fallbackLabel: "Usar senha única",
      disableDeviceFallback: true,
    });

    if (res.success) {
      return { sucesso: true, cancelado: false };
    }

    const cod = res.error;
    if (
      cod === "user_cancel" ||
      cod === "system_cancel" ||
      cod === "app_cancel" ||
      cod === "user_fallback"
    ) {
      return { sucesso: false, cancelado: true };
    }

    if (cod === "lockout") {
      return {
        sucesso: false,
        cancelado: false,
        erro: "Muitas tentativas incorretas. Use sua senha única.",
      };
    }

    if (cod === "not_enrolled") {
      return {
        sucesso: false,
        cancelado: false,
        erro: "Nenhuma biometria cadastrada no aparelho. Use sua senha única.",
      };
    }

    return {
      sucesso: false,
      cancelado: false,
      erro: "Não foi possível validar a biometria. Use sua senha única.",
    };
  } catch {
    return {
      sucesso: false,
      cancelado: false,
      erro: "Erro ao acionar o leitor biométrico. Use sua senha única.",
    };
  } finally {
    biometriaEmAndamento = false;
    registrarAtividade();
  }
}
