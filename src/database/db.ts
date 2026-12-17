// src/database/db.ts

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import {
  limparUltimos4,
  normalizarAnoValidade,
  normalizarMesValidade,
} from "../utils/validacaoCadastro";

export type PeriodoDespesa = "ATE_15" | "APOS_15";

export function normalizarPeriodo(valor: unknown): PeriodoDespesa | null {
  if (valor === "ATE_15" || valor === "ATE_25") return "ATE_15";
  if (valor === "APOS_15" || valor === "APOS_25") return "APOS_15";
  return null;
}

export function normalizarUsuarioId(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
}

/**
 * Regra v1.5.0 de titularidade (em paridade com o PHP):
 * - titularUsuarioId == null -> Compartilhado / Empresa (todos operam).
 * - usuarioLogadoId <= 0     -> App operando offline sem vínculo (todos operam).
 * - Caso contrário           -> Somente o titular pode lançar/editar/excluir/estornar.
 */
export function usuarioPodeOperar(
  titularUsuarioId: number | null | undefined,
  usuarioLogadoId: number,
): boolean {
  if (!titularUsuarioId || titularUsuarioId <= 0) return true;
  if (!usuarioLogadoId || usuarioLogadoId <= 0) return true;
  return titularUsuarioId === usuarioLogadoId;
}

export interface ContaBancaria {
  sync_uuid: string;
  nome: string;
  banco_codigo?: string;
  agencia?: string;
  conta_corrente?: string;
  limite_cheque_especial: number;
  saldo_inicial: number;
  eh_padrao: number; // 1 ou 0
  usuario_id: number | null; // null = Compartilhado/Empresa
  titular_nome?: string | null;
  excluido_em?: string | null;
  atualizado_em: string;
  pendente_sync: number;
}

export interface CartaoCredito {
  sync_uuid: string;
  nome: string;
  ultimos_4_digitos?: string | null;
  mes_validade?: number | null;
  ano_validade?: number | null;
  limite: number;
  dia_fechamento: number;
  dia_vencimento: number;
  ativo: number; // 1 ou 0
  conta_sync_uuid: string | null;
  usuario_id: number | null; // null = Compartilhado/Empresa
  titular_nome?: string | null;
  excluido_em?: string | null;
  atualizado_em: string;
  pendente_sync: number;
}

export interface Lancamento {
  sync_uuid: string;
  grupo_id: string | null;
  competencia: string; // YYYY-MM
  tipo: "DESPESA" | "RECEITA" | "APLICACAO";
  periodo: PeriodoDespesa | null;
  descricao: string;
  valor: number;
  status: "PENDENTE" | "AGENDADO" | "PAGO";
  frequencia: "UNICO" | "PARCELADO" | "INDETERMINADO";
  data_lancamento: string | null;
  data_agendamento: string | null;
  data_vencimento: string | null;
  cartao_sync_uuid: string | null;
  conta_sync_uuid: string | null;
  eh_transferencia: number; // 1 ou 0
  transferencia_uuid: string | null;
  observacao: string | null;
  excluido_em: string | null;
  atualizado_em: string;
  pendente_sync: number;
}

export interface DespesaDiaria {
  sync_uuid: string;
  competencia: string;
  data_gasto: string; // YYYY-MM-DD
  descricao: string;
  valor: number;
  conta_sync_uuid: string | null;
  excluido_em: string | null;
  atualizado_em: string;
  pendente_sync: number;
}

export interface CompraCartao {
  sync_uuid: string;
  cartao_sync_uuid: string;
  data_compra: string; // YYYY-MM-DD
  descricao: string;
  valor_total: number;
  total_parcelas: number;
  atualizado_em: string;
  pendente_sync: number;
}

export interface ParcelaCartao {
  sync_uuid: string;
  compra_sync_uuid: string;
  cartao_sync_uuid: string;
  competencia: string;
  numero_parcela: number;
  total_parcelas: number;
  valor_parcela: number;
  conciliado: number; // 1 = L, 0 = NL
  atualizado_em: string;
  pendente_sync: number;
}

export interface BancoLocal {
  contas_bancarias: ContaBancaria[];
  cartoes_credito: CartaoCredito[];
  lancamentos: Lancamento[];
  despesas_diarias: DespesaDiaria[];
  compras_cartao: CompraCartao[];
  parcelas_cartao: ParcelaCartao[];
}

const KEY_BANCO = "@financeiro_db_v1";
const KEY_CONFIG = "@financeiro_config_v1";

const BANCO_VAZIO: BancoLocal = {
  contas_bancarias: [],
  cartoes_credito: [],
  lancamentos: [],
  despesas_diarias: [],
  compras_cartao: [],
  parcelas_cartao: [],
};

export function gerarUuid(): string {
  try {
    return Crypto.randomUUID();
  } catch {
    // Fallback seguro caso teste em navegador via IP HTTP local
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
}

export function agoraIso(): string {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

export async function lerBanco(): Promise<BancoLocal> {
  const raw = await AsyncStorage.getItem(KEY_BANCO);
  if (!raw) return { ...BANCO_VAZIO };
  try {
    const parsed = JSON.parse(raw);

    const contas_bancarias: ContaBancaria[] = (
      parsed.contas_bancarias ?? []
    ).map((c: any) => {
      const rawCodigo = c.banco_codigo ?? c.codigo_banco;
      const bancoCodigo =
        rawCodigo !== null &&
        rawCodigo !== undefined &&
        String(rawCodigo).trim() !== ""
          ? String(rawCodigo).trim()
          : undefined;

      return {
        ...c,
        banco_codigo: bancoCodigo,
        limite_cheque_especial: Number(c.limite_cheque_especial ?? 0),
        saldo_inicial: Number(c.saldo_inicial ?? 0),
        eh_padrao: Number(c.eh_padrao ?? 0),
        usuario_id: normalizarUsuarioId(c.usuario_id),
        titular_nome: c.titular_nome ? String(c.titular_nome) : null,
        excluido_em: c.excluido_em ?? null,
        pendente_sync: Number(c.pendente_sync ?? 0),
      };
    });

    const cartoes_credito: CartaoCredito[] = (parsed.cartoes_credito ?? []).map(
      (ct: any) => {
        const ult4 = limparUltimos4(ct.ultimos_4_digitos);
        return {
          ...ct,
          ultimos_4_digitos: ult4.length === 4 ? ult4 : null,
          mes_validade: normalizarMesValidade(ct.mes_validade),
          ano_validade: normalizarAnoValidade(ct.ano_validade),
          limite: Number(ct.limite ?? 0),
          dia_fechamento: Number(ct.dia_fechamento ?? 10),
          dia_vencimento: Number(ct.dia_vencimento ?? 20),
          ativo: Number(ct.ativo ?? 1),
          conta_sync_uuid: ct.conta_sync_uuid ?? null,
          usuario_id: normalizarUsuarioId(ct.usuario_id),
          titular_nome: ct.titular_nome ? String(ct.titular_nome) : null,
          excluido_em: ct.excluido_em ?? null,
          pendente_sync: Number(ct.pendente_sync ?? 0),
        };
      },
    );

    const lancamentos: Lancamento[] = (parsed.lancamentos ?? []).map(
      (l: any) => ({
        ...l,
        periodo: normalizarPeriodo(l.periodo),
        valor: Number(l.valor ?? 0),
        cartao_sync_uuid: l.cartao_sync_uuid ?? null,
        conta_sync_uuid: l.conta_sync_uuid ?? null,
        eh_transferencia: Number(l.eh_transferencia ?? 0),
        transferencia_uuid: l.transferencia_uuid ?? null,
        observacao: l.observacao ?? null,
        excluido_em: l.excluido_em ?? null,
        pendente_sync: Number(l.pendente_sync ?? 0),
      }),
    );

    const despesas_diarias: DespesaDiaria[] = (
      parsed.despesas_diarias ?? []
    ).map((d: any) => ({
      ...d,
      valor: Number(d.valor ?? 0),
      conta_sync_uuid: d.conta_sync_uuid ?? null,
      excluido_em: d.excluido_em ?? null,
      pendente_sync: Number(d.pendente_sync ?? 0),
    }));

    return {
      contas_bancarias,
      cartoes_credito,
      lancamentos,
      despesas_diarias,
      compras_cartao: parsed.compras_cartao ?? [],
      parcelas_cartao: parsed.parcelas_cartao ?? [],
    };
  } catch {
    return { ...BANCO_VAZIO };
  }
}

export async function salvarBanco(dados: BancoLocal): Promise<void> {
  await AsyncStorage.setItem(KEY_BANCO, JSON.stringify(dados));
}

export async function getConfig(chave: string, padrao = ""): Promise<string> {
  const raw = await AsyncStorage.getItem(KEY_CONFIG);
  if (!raw) return padrao;
  try {
    const map = JSON.parse(raw) as Record<string, string>;
    return map[chave] ?? padrao;
  } catch {
    return padrao;
  }
}

export async function setConfig(chave: string, valor: string): Promise<void> {
  const raw = await AsyncStorage.getItem(KEY_CONFIG);
  const map: Record<string, string> = raw ? JSON.parse(raw) : {};
  map[chave] = valor;
  await AsyncStorage.setItem(KEY_CONFIG, JSON.stringify(map));
}

export async function getUsuarioSyncId(): Promise<number> {
  const raw = await getConfig("sync_usuario_id", "0");
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

export async function getUsuarioSyncPerfil(): Promise<string> {
  return (await getConfig("sync_usuario_perfil", "")).toUpperCase();
}
