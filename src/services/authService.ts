//   src/services/authService.ts

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const KEY_SENHA_HASH = "financeiro_senha_unica_hash";
const KEY_TIMEOUT_MIN = "financeiro_timeout_bloqueio_min";
const SALT_LOCAL = "fin_android_v1_salt_";

export const OPCOES_TIMEOUT_MIN = [1, 5, 15, 30, 60, 0] as const;

type TimeoutListener = (minutos: number) => void;
const timeoutListeners = new Set<TimeoutListener>();

let sessaoDesbloqueada = false;
let ultimaAtividadeMs = Date.now();
let ultimoRegistroMs = 0;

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
