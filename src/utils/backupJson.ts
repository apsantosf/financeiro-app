// src/utils/backupJson.ts

import {
  BancoLocal,
  CartaoCredito,
  CompraCartao,
  ContaBancaria,
  DespesaDiaria,
  Lancamento,
  normalizarPeriodo,
  normalizarUsuarioId,
  ParcelaCartao,
} from "../database/db";

export interface EnvelopeBackupJson {
  app: "financeiro";
  formato_versao: 1;
  gerado_em: string;
  origem: "app" | "web_php";
  dados: BancoLocal;
}

export interface ResumoBackupJson {
  contas: number;
  cartoes: number;
  lancamentos: number;
  despesasDiarias: number;
  comprasCartao: number;
  parcelasCartao: number;
}

export type ResultadoLeituraBackup =
  | {
      valido: true;
      origem: string;
      gerado_em: string;
      dados: BancoLocal;
      resumo: ResumoBackupJson;
    }
  | {
      valido: false;
      erro: string;
    };

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function formatarDataHoraLocal(data = new Date()): string {
  return (
    `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())} ` +
    `${pad(data.getHours())}:${pad(data.getMinutes())}:${pad(data.getSeconds())}`
  );
}

export function gerarNomeArquivoBackupJson(data = new Date()): string {
  const carimbo =
    `${data.getFullYear()}-${pad(data.getMonth() + 1)}-${pad(data.getDate())}_` +
    `${pad(data.getHours())}-${pad(data.getMinutes())}`;
  return `backup_financeiro_${carimbo}.json`;
}

export function gerarConteudoBackupJson(banco: BancoLocal): string {
  const envelope: EnvelopeBackupJson = {
    app: "financeiro",
    formato_versao: 1,
    gerado_em: formatarDataHoraLocal(),
    origem: "app",
    dados: {
      contas_bancarias: Array.isArray(banco.contas_bancarias)
        ? banco.contas_bancarias
        : [],
      cartoes_credito: Array.isArray(banco.cartoes_credito)
        ? banco.cartoes_credito
        : [],
      lancamentos: Array.isArray(banco.lancamentos) ? banco.lancamentos : [],
      despesas_diarias: Array.isArray(banco.despesas_diarias)
        ? banco.despesas_diarias
        : [],
      compras_cartao: Array.isArray(banco.compras_cartao)
        ? banco.compras_cartao
        : [],
      parcelas_cartao: Array.isArray(banco.parcelas_cartao)
        ? banco.parcelas_cartao
        : [],
    },
  };

  return JSON.stringify(envelope, null, 2);
}

function num(val: unknown, padrao = 0): number {
  if (val === null || val === undefined || val === "") return padrao;
  const n = Number(val);
  return Number.isFinite(n) ? n : padrao;
}

function strOrNull(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

function strReq(val: unknown, padrao = ""): string {
  if (val === null || val === undefined) return padrao;
  return String(val);
}

function isObj(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function normalizarTipo(val: unknown): Lancamento["tipo"] {
  if (val === "RECEITA" || val === "APLICACAO") return val;
  return "DESPESA";
}

function normalizarStatus(val: unknown): Lancamento["status"] {
  if (val === "PAGO" || val === "AGENDADO") return val;
  return "PENDENTE";
}

function normalizarFrequencia(val: unknown): Lancamento["frequencia"] {
  if (val === "PARCELADO" || val === "INDETERMINADO") return val;
  return "UNICO";
}

function normalizarContas(
  lista: unknown[],
  zerarPendente: boolean,
): ContaBancaria[] {
  const agora = formatarDataHoraLocal();
  return lista
    .filter(isObj)
    .filter((c) => Boolean(strOrNull(c.sync_uuid)))
    .map((c) => ({
      sync_uuid: strReq(c.sync_uuid),
      nome: strReq(c.nome, "Conta"),
      agencia: strOrNull(c.agencia) ?? undefined,
      conta_corrente:
        strOrNull(c.conta_corrente ?? c.numero_conta) ?? undefined,
      limite_cheque_especial: num(c.limite_cheque_especial, 0),
      saldo_inicial: num(c.saldo_inicial, 0),
      eh_padrao: num(c.eh_padrao, 0),
      usuario_id: normalizarUsuarioId(c.usuario_id),
      titular_nome: strOrNull(c.titular_nome),
      excluido_em: strOrNull(c.excluido_em),
      atualizado_em: strReq(c.atualizado_em, agora),
      pendente_sync: zerarPendente ? 0 : num(c.pendente_sync, 0),
    }));
}

function normalizarCartoes(
  lista: unknown[],
  zerarPendente: boolean,
): CartaoCredito[] {
  const agora = formatarDataHoraLocal();
  return lista
    .filter(isObj)
    .filter((ct) => Boolean(strOrNull(ct.sync_uuid)))
    .map((ct) => ({
      sync_uuid: strReq(ct.sync_uuid),
      nome: strReq(ct.nome, "Cartão"),
      limite: num(ct.limite, 0),
      dia_fechamento: num(ct.dia_fechamento, 10),
      dia_vencimento: num(ct.dia_vencimento, 20),
      ativo: num(ct.ativo, 1),
      conta_sync_uuid: strOrNull(ct.conta_sync_uuid),
      usuario_id: normalizarUsuarioId(ct.usuario_id),
      titular_nome: strOrNull(ct.titular_nome),
      atualizado_em: strReq(ct.atualizado_em, agora),
      pendente_sync: zerarPendente ? 0 : num(ct.pendente_sync, 0),
    }));
}

function normalizarLancamentos(
  lista: unknown[],
  zerarPendente: boolean,
): Lancamento[] {
  const agora = formatarDataHoraLocal();
  return lista
    .filter(isObj)
    .filter((l) => Boolean(strOrNull(l.sync_uuid)))
    .map((l) => ({
      sync_uuid: strReq(l.sync_uuid),
      grupo_id: strOrNull(l.grupo_id),
      competencia: strReq(l.competencia),
      tipo: normalizarTipo(l.tipo),
      periodo: normalizarPeriodo(l.periodo),
      descricao: strReq(l.descricao),
      valor: num(l.valor, 0),
      status: normalizarStatus(l.status),
      frequencia: normalizarFrequencia(l.frequencia),
      data_lancamento: strOrNull(l.data_lancamento),
      data_agendamento: strOrNull(l.data_agendamento),
      data_vencimento: strOrNull(l.data_vencimento),
      cartao_sync_uuid: strOrNull(l.cartao_sync_uuid),
      conta_sync_uuid: strOrNull(l.conta_sync_uuid),
      eh_transferencia: num(l.eh_transferencia, 0),
      transferencia_uuid: strOrNull(l.transferencia_uuid),
      observacao: strOrNull(l.observacao),
      excluido_em: strOrNull(l.excluido_em),
      atualizado_em: strReq(l.atualizado_em, agora),
      pendente_sync: zerarPendente ? 0 : num(l.pendente_sync, 0),
    }));
}

function normalizarDespesasDiarias(
  lista: unknown[],
  zerarPendente: boolean,
): DespesaDiaria[] {
  const agora = formatarDataHoraLocal();
  return lista
    .filter(isObj)
    .filter((d) => Boolean(strOrNull(d.sync_uuid)))
    .map((d) => ({
      sync_uuid: strReq(d.sync_uuid),
      competencia: strReq(d.competencia),
      data_gasto: strReq(d.data_gasto),
      descricao: strReq(d.descricao),
      valor: num(d.valor, 0),
      conta_sync_uuid: strOrNull(d.conta_sync_uuid),
      excluido_em: strOrNull(d.excluido_em),
      atualizado_em: strReq(d.atualizado_em, agora),
      pendente_sync: zerarPendente ? 0 : num(d.pendente_sync, 0),
    }));
}

function normalizarComprasCartao(
  lista: unknown[],
  zerarPendente: boolean,
): CompraCartao[] {
  const agora = formatarDataHoraLocal();
  return lista
    .filter(isObj)
    .filter((cp) => Boolean(strOrNull(cp.sync_uuid)))
    .map((cp) => ({
      sync_uuid: strReq(cp.sync_uuid),
      cartao_sync_uuid: strReq(cp.cartao_sync_uuid),
      data_compra: strReq(cp.data_compra),
      descricao: strReq(cp.descricao),
      valor_total: num(cp.valor_total, 0),
      total_parcelas: num(cp.total_parcelas, 1),
      atualizado_em: strReq(cp.atualizado_em, agora),
      pendente_sync: zerarPendente ? 0 : num(cp.pendente_sync, 0),
    }));
}

function normalizarParcelasCartao(
  lista: unknown[],
  zerarPendente: boolean,
): ParcelaCartao[] {
  const agora = formatarDataHoraLocal();
  return lista
    .filter(isObj)
    .filter((pc) => Boolean(strOrNull(pc.sync_uuid)))
    .map((pc) => ({
      sync_uuid: strReq(pc.sync_uuid),
      compra_sync_uuid: strReq(pc.compra_sync_uuid),
      cartao_sync_uuid: strReq(pc.cartao_sync_uuid),
      competencia: strReq(pc.competencia),
      numero_parcela: num(pc.numero_parcela, 1),
      total_parcelas: num(pc.total_parcelas, 1),
      valor_parcela: num(pc.valor_parcela, 0),
      conciliado: num(pc.conciliado, 0),
      atualizado_em: strReq(pc.atualizado_em, agora),
      pendente_sync: zerarPendente ? 0 : num(pc.pendente_sync, 0),
    }));
}

export function validarEParsearBackupJson(
  conteudoTexto: string,
): ResultadoLeituraBackup {
  const textoLimpo = conteudoTexto.replace(/^\uFEFF/, "").trim();
  if (!textoLimpo) {
    return { valido: false, erro: "O arquivo selecionado está vazio." };
  }

  let json: unknown;
  try {
    json = JSON.parse(textoLimpo);
  } catch {
    return {
      valido: false,
      erro: "Arquivo inválido: não está no formato JSON esperado.",
    };
  }

  if (!isObj(json) || json.app !== "financeiro" || !isObj(json.dados)) {
    return {
      valido: false,
      erro: "Este arquivo não é um backup válido do Controle Financeiro.",
    };
  }

  const raw = json.dados;
  const chavesObrigatorias = [
    "contas_bancarias",
    "cartoes_credito",
    "lancamentos",
    "despesas_diarias",
    "compras_cartao",
    "parcelas_cartao",
  ] as const;

  for (const chave of chavesObrigatorias) {
    if (!Array.isArray(raw[chave])) {
      return {
        valido: false,
        erro: `Backup incompleto: seção "${chave}" ausente ou inválida.`,
      };
    }
  }

  const origemRaw = strOrNull(json.origem);
  // Se veio do PHP/MySQL, os registros ja existem no servidor (pendente_sync = 0)
  const zerarPendente = origemRaw === "web_php";

  const dados: BancoLocal = {
    contas_bancarias: normalizarContas(
      raw.contas_bancarias as unknown[],
      zerarPendente,
    ),
    cartoes_credito: normalizarCartoes(
      raw.cartoes_credito as unknown[],
      zerarPendente,
    ),
    lancamentos: normalizarLancamentos(
      raw.lancamentos as unknown[],
      zerarPendente,
    ),
    despesas_diarias: normalizarDespesasDiarias(
      raw.despesas_diarias as unknown[],
      zerarPendente,
    ),
    compras_cartao: normalizarComprasCartao(
      raw.compras_cartao as unknown[],
      zerarPendente,
    ),
    parcelas_cartao: normalizarParcelasCartao(
      raw.parcelas_cartao as unknown[],
      zerarPendente,
    ),
  };

  const resumo: ResumoBackupJson = {
    contas: dados.contas_bancarias.length,
    cartoes: dados.cartoes_credito.length,
    lancamentos: dados.lancamentos.length,
    despesasDiarias: dados.despesas_diarias.length,
    comprasCartao: dados.compras_cartao.length,
    parcelasCartao: dados.parcelas_cartao.length,
  };

  const origemLabel =
    origemRaw === "web_php"
      ? "Sistema Web (PHP/MySQL)"
      : origemRaw === "app"
        ? "Aplicativo Mobile"
        : origemRaw || "Desconhecida";

  return {
    valido: true,
    origem: origemLabel,
    gerado_em: strOrNull(json.gerado_em) || "Data não informada",
    dados,
    resumo,
  };
}

export function formatarMensagemConfirmacaoBackup(
  leitura: Extract<ResultadoLeituraBackup, { valido: true }>,
): string {
  const { resumo, origem, gerado_em } = leitura;
  return [
    `Origem: ${origem}`,
    `Gerado em: ${gerado_em}`,
    "",
    `• Contas bancárias: ${resumo.contas}`,
    `• Cartões de crédito: ${resumo.cartoes}`,
    `• Lançamentos: ${resumo.lancamentos}`,
    `• Despesas diárias: ${resumo.despesasDiarias}`,
    `• Compras no cartão: ${resumo.comprasCartao}`,
    `• Parcelas do cartão: ${resumo.parcelasCartao}`,
    "",
    "Deseja SUBSTITUIR todos os dados locais atuais por este backup?",
  ].join("\n");
}
