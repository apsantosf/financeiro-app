// src/services/financeiroService.ts

import {
  agoraIso,
  BancoLocal,
  CartaoCredito,
  ContaBancaria,
  DespesaDiaria,
  gerarUuid,
  getConfig,
  Lancamento,
  lerBanco,
  ParcelaCartao,
  PeriodoDespesa,
  salvarBanco,
  setConfig,
} from "../database/db";
import {
  AvisoDataNaoUtil,
  competenciaHoje,
  deslocarCompetencia,
  hojeIso,
  mesEstaFechado,
  verificarDataNaoUtil,
} from "./calendarioHelper";
import {
  calcularUsoLimiteCartoesNoBanco,
  TipoValorParcelado,
  UsoLimiteCartao,
} from "./cartaoService";

export interface ParcelaDetalhada extends ParcelaCartao {
  descricao: string;
  data_compra: string;
  cartao_nome: string;
}

export interface AlertaNaoUtil {
  descricao: string;
  campo: "Vencimento" | "Agendamento";
  aviso: AvisoDataNaoUtil;
}

export interface ContaComSaldo extends ContaBancaria {
  saldo_atual: number;
}

export interface ResumoBancos {
  contaPadrao: ContaComSaldo | null;
  contasSecundarias: ContaComSaldo[];
  todasContas: ContaComSaldo[];
  somaTotal: number;
}

export interface ExtratoConta {
  conta: ContaBancaria;
  movimentos: Lancamento[];
  totalDiarias: number;
  saldoAnterior: number;
  entradasMes: number;
  saidasMes: number;
  transfLiquido: number;
  saldoProjetado: number;
  saldoReal: number;
}

export interface DadosMes {
  contaPadrao: ContaBancaria | null;
  ehPadraoGlobal: boolean;
  lancamentos: Lancamento[];
  transferencias: Lancamento[];
  diarias: DespesaDiaria[];
  cartoesAtivos: CartaoCredito[];
  usoLimiteCartoes: Record<string, UsoLimiteCartao>;
  parcelasCartao: ParcelaDetalhada[];
  saldoMesAnterior: number;
  resumoBancos: ResumoBancos;
  totais: {
    despesa_p1: number;
    despesa_p2: number;
    receita_prevista: number;
    receita_paga: number;
    despesa_paga: number;
    aplicacao_paga: number;
    gastos_diversos: number;
    transferencia_entradas: number;
    transferencia_saidas: number;
    transferencia_liquido: number;
    transferencia_liquido_pg: number;
    total_despesas: number;
    total_geral: number;
    saldo_real: number;
    total_geral_projetado: number;
    saldo_real_acumulado: number;
  };
  resumo: {
    rec_pago: number;
    rec_agendado: number;
    rec_pendente: number;
    desp_pago: number;
    desp_agendado: number;
    desp_pendente: number;
  };
  chequeEspecial: {
    limite: number;
    usando: boolean;
    valorUsado: number;
    disponivel: number;
    excedido: number;
  };
  alertasDiaNaoUtil: AlertaNaoUtil[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function dataCadastroFallback(
  dataLancamento: string | null | undefined,
): string {
  if (dataLancamento && dataLancamento.length >= 10) {
    const parte = dataLancamento.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(parte)) return parte;
  }
  return hojeIso();
}

export function periodoPorData(
  dataIso: string | null | undefined,
): PeriodoDespesa {
  const ref = dataIso && dataIso.length >= 10 ? dataIso : hojeIso();
  const dia = Number(ref.slice(8, 10));
  return !Number.isNaN(dia) && dia <= 15 ? "ATE_15" : "APOS_15";
}

function normalizarDescEstorno(desc: string): string {
  return String(desc || "")
    .trim()
    .replace(/^ESTORNO:\s*/i, "")
    .trim()
    .toLowerCase();
}

function separarBaseESufixoParcela(desc: string): {
  base: string;
  sufixo: string;
} {
  const limpo = desc.trim();
  const match = limpo.match(/^(.*?)\s*(\(\d+\/\d+\))$/);
  if (match && match[1].trim()) {
    return { base: match[1].trim(), sufixo: match[2] };
  }
  return { base: limpo, sufixo: "" };
}

function ajustarDiaNaCompetencia(
  competencia: string,
  dia: number,
): string | null {
  if (!Number.isFinite(dia) || dia < 1) return null;
  const [ano, mes] = competencia.split("-").map(Number);
  if (!ano || !mes) return null;
  const ultimoDia = new Date(ano, mes, 0).getDate();
  return `${competencia}-${String(Math.min(dia, ultimoDia)).padStart(2, "0")}`;
}

export function identificarLancamentosEstornados(
  lancamentos: Lancamento[],
): Set<string> {
  const ativos = lancamentos.filter((l) => !l.excluido_em);
  const ordenados = [...ativos].sort((a, b) =>
    (a.data_lancamento || "").localeCompare(b.data_lancamento || ""),
  );

  const chaveLanc = (l: Lancamento): string =>
    [
      l.tipo,
      l.periodo ?? "",
      l.grupo_id ?? "",
      normalizarDescEstorno(l.descricao),
      Math.abs(l.valor).toFixed(2),
    ].join("|");

  const estornosPorChave: Record<string, number> = {};
  for (const l of ordenados) {
    if (l.eh_transferencia !== 1 && l.valor < 0) {
      const k = chaveLanc(l);
      estornosPorChave[k] = (estornosPorChave[k] ?? 0) + 1;
    }
  }

  const estornados = new Set<string>();
  for (const l of ordenados) {
    if (l.eh_transferencia !== 1 && l.valor > 0) {
      const k = chaveLanc(l);
      if ((estornosPorChave[k] ?? 0) > 0) {
        estornados.add(l.sync_uuid);
        estornosPorChave[k]--;
      }
    }
  }

  return estornados;
}

export function podeEditarOuExcluirLancamento(
  l: Lancamento,
  estornadosSet?: Set<string>,
): boolean {
  if (l.excluido_em) return false;
  if (l.valor <= 0) return false;
  if (l.eh_transferencia === 1) return false;
  if (l.cartao_sync_uuid) return false;
  if (l.status === "PAGO") return false;
  if (estornadosSet && estornadosSet.has(l.sync_uuid)) return false;
  if (l.competencia < competenciaHoje()) return false;
  if (mesEstaFechado(l.competencia)) return false;
  return true;
}

export function identificarParcelasEstornadas(
  parcelas: ParcelaDetalhada[],
): Set<string> {
  const ordenadas = [...parcelas].sort((a, b) =>
    (a.atualizado_em || "").localeCompare(b.atualizado_em || ""),
  );

  const chaveParc = (p: ParcelaDetalhada): string =>
    [
      p.cartao_sync_uuid,
      normalizarDescEstorno(p.descricao),
      p.numero_parcela,
      p.total_parcelas,
      Math.abs(p.valor_parcela).toFixed(2),
    ].join("|");

  const estornosPorChave: Record<string, number> = {};
  for (const p of ordenadas) {
    if (p.valor_parcela < 0) {
      const k = chaveParc(p);
      estornosPorChave[k] = (estornosPorChave[k] ?? 0) + 1;
    }
  }

  const estornadas = new Set<string>();
  for (const p of ordenadas) {
    if (p.valor_parcela > 0) {
      const k = chaveParc(p);
      if ((estornosPorChave[k] ?? 0) > 0) {
        estornadas.add(p.sync_uuid);
        estornosPorChave[k]--;
      }
    }
  }

  return estornadas;
}

export async function getOcultarEstornados(): Promise<boolean> {
  const v = await getConfig("ui_ocultar_estornados", "0");
  return v === "1";
}

export async function setOcultarEstornados(ocultar: boolean): Promise<void> {
  await setConfig("ui_ocultar_estornados", ocultar ? "1" : "0");
}

function ordenarContasAtivas(contas: ContaBancaria[]): ContaBancaria[] {
  return contas
    .filter((c) => !c.excluido_em)
    .sort((a, b) => {
      const pA = a.eh_padrao === 1 ? 1 : 0;
      const pB = b.eh_padrao === 1 ? 1 : 0;
      if (pB !== pA) return pB - pA;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });
}

function encontrarContaPadraoGlobal(banco: BancoLocal): ContaBancaria | null {
  const ativas = ordenarContasAtivas(banco.contas_bancarias);
  return ativas.length > 0 ? ativas[0] : null;
}

export async function getContaPrincipalLocalUuid(): Promise<string> {
  return getConfig("conta_principal_local_uuid", "");
}

export async function setContaPrincipalLocalUuid(
  contaUuid: string,
): Promise<void> {
  await setConfig("conta_principal_local_uuid", contaUuid.trim());
}

/**
 * Resolve o banco efetivo neste aparelho (fora do sync, sem conflito entre celulares):
 * 1) Escolha local explícita no aparelho (Config)
 * 2) Banco padrão do usuário definido no PC (recebido no sync)
 * 3) Banco padrão global do sistema (eh_padrao = 1)
 */
async function resolverContaEfetiva(banco: BancoLocal): Promise<{
  conta: ContaBancaria | null;
  padraoGlobal: ContaBancaria | null;
  ehPadraoGlobal: boolean;
}> {
  const ativas = ordenarContasAtivas(banco.contas_bancarias);
  const padraoGlobal = ativas.length > 0 ? ativas[0] : null;

  const [localUuid, usuarioPcUuid] = await Promise.all([
    getConfig("conta_principal_local_uuid", ""),
    getConfig("sync_usuario_conta_padrao_uuid", ""),
  ]);

  let escolhida: ContaBancaria | null = null;
  if (localUuid) {
    escolhida = ativas.find((c) => c.sync_uuid === localUuid) ?? null;
  }
  if (!escolhida && usuarioPcUuid) {
    escolhida = ativas.find((c) => c.sync_uuid === usuarioPcUuid) ?? null;
  }
  if (!escolhida) {
    escolhida = padraoGlobal;
  }

  const ehPadraoGlobal = Boolean(
    escolhida && padraoGlobal && escolhida.sync_uuid === padraoGlobal.sync_uuid,
  );

  return { conta: escolhida, padraoGlobal, ehPadraoGlobal };
}

function pertenceAConta(
  itemContaUuid: string | null | undefined,
  contaUuid: string,
  incluirSemConta: boolean,
): boolean {
  if (itemContaUuid === contaUuid) return true;
  if (incluirSemConta && !itemContaUuid) return true;
  return false;
}

function calcularSaldoAnteriorConta(
  banco: BancoLocal,
  conta: ContaBancaria,
  competencia: string,
  incluirSemConta: boolean,
): number {
  const saldoLanc = banco.lancamentos
    .filter(
      (l) =>
        !l.excluido_em &&
        pertenceAConta(l.conta_sync_uuid, conta.sync_uuid, incluirSemConta) &&
        l.competencia < competencia &&
        l.status === "PAGO",
    )
    .reduce((acc, l) => acc + (l.tipo === "RECEITA" ? l.valor : -l.valor), 0);

  const saldoDiar = banco.despesas_diarias
    .filter(
      (d) =>
        pertenceAConta(d.conta_sync_uuid, conta.sync_uuid, incluirSemConta) &&
        d.competencia < competencia &&
        !d.excluido_em,
    )
    .reduce((acc, d) => acc + d.valor, 0);

  return round2(Number(conta.saldo_inicial ?? 0) + saldoLanc - saldoDiar);
}

function calcularSaldoAcumuladoConta(
  banco: BancoLocal,
  conta: ContaBancaria,
  competencia: string,
  incluirSemConta: boolean,
): number {
  const saldoLanc = banco.lancamentos
    .filter(
      (l) =>
        !l.excluido_em &&
        pertenceAConta(l.conta_sync_uuid, conta.sync_uuid, incluirSemConta) &&
        l.competencia <= competencia &&
        l.status === "PAGO",
    )
    .reduce((acc, l) => acc + (l.tipo === "RECEITA" ? l.valor : -l.valor), 0);

  const saldoDiar = banco.despesas_diarias
    .filter(
      (d) =>
        pertenceAConta(d.conta_sync_uuid, conta.sync_uuid, incluirSemConta) &&
        d.competencia <= competencia &&
        !d.excluido_em,
    )
    .reduce((acc, d) => acc + d.valor, 0);

  return round2(Number(conta.saldo_inicial ?? 0) + saldoLanc - saldoDiar);
}

function montarResumoBancos(
  banco: BancoLocal,
  competencia: string,
  contaDestaqueUuid?: string | null,
): ResumoBancos {
  const ativas = ordenarContasAtivas(banco.contas_bancarias);
  const padraoGlobalUuid = ativas.length > 0 ? ativas[0].sync_uuid : null;

  const destaqueUuid =
    contaDestaqueUuid && ativas.some((c) => c.sync_uuid === contaDestaqueUuid)
      ? contaDestaqueUuid
      : padraoGlobalUuid;

  let contaDestaque: ContaComSaldo | null = null;
  const contasSecundarias: ContaComSaldo[] = [];
  let somaTotal = 0;

  for (const c of ativas) {
    const ehPadraoGlobal =
      padraoGlobalUuid !== null && c.sync_uuid === padraoGlobalUuid;
    const saldoAtual = calcularSaldoAcumuladoConta(
      banco,
      c,
      competencia,
      ehPadraoGlobal,
    );
    const comSaldo: ContaComSaldo = { ...c, saldo_atual: saldoAtual };
    somaTotal += saldoAtual;

    if (
      destaqueUuid !== null &&
      c.sync_uuid === destaqueUuid &&
      contaDestaque === null
    ) {
      contaDestaque = comSaldo;
    } else {
      contasSecundarias.push(comSaldo);
    }
  }

  const todasContas = contaDestaque
    ? [contaDestaque, ...contasSecundarias]
    : contasSecundarias;

  return {
    contaPadrao: contaDestaque,
    contasSecundarias,
    todasContas,
    somaTotal: round2(somaTotal),
  };
}

export async function getResumoBancos(
  competencia: string,
): Promise<ResumoBancos> {
  const banco = await lerBanco();
  const { conta } = await resolverContaEfetiva(banco);
  return montarResumoBancos(banco, competencia, conta?.sync_uuid ?? null);
}

export async function getDadosMes(competencia: string): Promise<DadosMes> {
  const banco = await lerBanco();
  const { conta: contaFoco, ehPadraoGlobal } =
    await resolverContaEfetiva(banco);
  const resumoBancos = montarResumoBancos(
    banco,
    competencia,
    contaFoco?.sync_uuid ?? null,
  );
  const contaPadrao = resumoBancos.contaPadrao;

  const todosLancMes = banco.lancamentos
    .filter((l) => {
      if (l.excluido_em) return false;
      if (l.competencia !== competencia) return false;
      if (!contaPadrao) return true;
      return pertenceAConta(
        l.conta_sync_uuid,
        contaPadrao.sync_uuid,
        ehPadraoGlobal,
      );
    })
    .sort((a, b) => {
      if (a.eh_transferencia !== b.eh_transferencia) {
        return a.eh_transferencia - b.eh_transferencia;
      }
      if (a.tipo !== b.tipo) return a.tipo.localeCompare(b.tipo);
      const pa = a.periodo ?? "";
      const pb = b.periodo ?? "";
      if (pa !== pb) return pa.localeCompare(pb);
      const va = a.data_vencimento ?? "9999-99-99";
      const vb = b.data_vencimento ?? "9999-99-99";
      return va.localeCompare(vb);
    });

  const lancamentos = todosLancMes.filter((l) => l.eh_transferencia !== 1);
  const transferencias = todosLancMes.filter((l) => l.eh_transferencia === 1);
  const estornadosSet = identificarLancamentosEstornados(lancamentos);

  const diarias = banco.despesas_diarias
    .filter((d) => {
      if (d.competencia !== competencia || d.excluido_em) return false;
      if (!contaPadrao) return true;
      return pertenceAConta(
        d.conta_sync_uuid,
        contaPadrao.sync_uuid,
        ehPadraoGlobal,
      );
    })
    .sort((a, b) => b.data_gasto.localeCompare(a.data_gasto));

  const totalDiarias = round2(diarias.reduce((acc, d) => acc + d.valor, 0));

  // Saldo acumulado (PAGO) de meses anteriores + saldo_inicial da conta em foco
  let saldoMesAnterior = 0;
  if (contaPadrao) {
    saldoMesAnterior = calcularSaldoAnteriorConta(
      banco,
      contaPadrao,
      competencia,
      ehPadraoGlobal,
    );
  } else {
    const saldoAntLanc = banco.lancamentos
      .filter(
        (l) =>
          !l.excluido_em && l.competencia < competencia && l.status === "PAGO",
      )
      .reduce((acc, l) => acc + (l.tipo === "RECEITA" ? l.valor : -l.valor), 0);
    const saldoAntDiar = banco.despesas_diarias
      .filter((d) => d.competencia < competencia && !d.excluido_em)
      .reduce((acc, d) => acc + d.valor, 0);
    saldoMesAnterior = round2(saldoAntLanc - saldoAntDiar);
  }

  let despesa_p1 = 0;
  let despesa_p2 = 0;
  let receita_prevista = 0;
  let receita_paga = 0;
  let despesa_paga = 0;
  let aplicacao_paga = 0;

  let transferencia_entradas = 0;
  let transferencia_saidas = 0;
  let transferencia_liquido = 0;
  let transferencia_liquido_pg = 0;

  const resumo = {
    rec_pago: 0,
    rec_agendado: 0,
    rec_pendente: 0,
    desp_pago: totalDiarias,
    desp_agendado: 0,
    desp_pendente: 0,
  };

  const alertasDiaNaoUtil: AlertaNaoUtil[] = [];

  for (const l of lancamentos) {
    if (l.tipo === "DESPESA") {
      if (l.periodo === "ATE_15") despesa_p1 += l.valor;
      else despesa_p2 += l.valor;

      if (l.status === "PAGO") {
        despesa_paga += l.valor;
        resumo.desp_pago += l.valor;
      } else if (l.status === "AGENDADO") {
        resumo.desp_agendado += l.valor;
      } else {
        resumo.desp_pendente += l.valor;
      }
    } else if (l.tipo === "RECEITA") {
      receita_prevista += l.valor;
      if (l.status === "PAGO") {
        receita_paga += l.valor;
        resumo.rec_pago += l.valor;
      } else if (l.status === "AGENDADO") {
        resumo.rec_agendado += l.valor;
      } else {
        resumo.rec_pendente += l.valor;
      }
    } else if (l.tipo === "APLICACAO" && l.status === "PAGO") {
      aplicacao_paga += l.valor;
    }

    if (l.valor > 0 && l.status !== "PAGO" && !estornadosSet.has(l.sync_uuid)) {
      const avVenc = verificarDataNaoUtil(l.data_vencimento);
      if (avVenc) {
        alertasDiaNaoUtil.push({
          descricao: l.descricao,
          campo: "Vencimento",
          aviso: avVenc,
        });
      }
      if (l.status === "AGENDADO") {
        const avAgend = verificarDataNaoUtil(l.data_agendamento);
        if (avAgend) {
          alertasDiaNaoUtil.push({
            descricao: l.descricao,
            campo: "Agendamento",
            aviso: avAgend,
          });
        }
      }
    }
  }

  for (const t of transferencias) {
    if (t.tipo === "RECEITA") {
      transferencia_entradas += t.valor;
      transferencia_liquido += t.valor;
      if (t.status === "PAGO") transferencia_liquido_pg += t.valor;
    } else {
      transferencia_saidas += t.valor;
      transferencia_liquido -= t.valor;
      if (t.status === "PAGO") transferencia_liquido_pg -= t.valor;
    }
  }

  despesa_p2 += totalDiarias;
  despesa_paga += totalDiarias;

  const total_despesas = round2(despesa_p1 + despesa_p2);
  const total_geral = round2(
    receita_prevista - total_despesas - aplicacao_paga + transferencia_liquido,
  );
  const saldo_real = round2(
    receita_paga - despesa_paga - aplicacao_paga + transferencia_liquido_pg,
  );
  const total_geral_projetado = round2(saldoMesAnterior + total_geral);
  const saldo_real_acumulado = round2(saldoMesAnterior + saldo_real);

  // Cheque especial (conta em foco; fallback para soma dos bancos ativos)
  const limiteCheque = contaPadrao
    ? Number(contaPadrao.limite_cheque_especial ?? 0)
    : banco.contas_bancarias
        .filter((c) => !c.excluido_em)
        .reduce((acc, c) => acc + c.limite_cheque_especial, 0);

  const usandoCheque = saldo_real_acumulado < 0;
  const valorUsado = usandoCheque ? Math.abs(saldo_real_acumulado) : 0;
  const disponivel = Math.max(0, round2(limiteCheque - valorUsado));
  const excedido = Math.max(0, round2(valorUsado - limiteCheque));

  // Cartões ativos (priorizando os vinculados à conta em foco) + limite + parcelas do mês
  const cartaoEhFoco = (ct: CartaoCredito): boolean => {
    if (!contaPadrao) return false;
    if (ct.conta_sync_uuid === contaPadrao.sync_uuid) return true;
    return ehPadraoGlobal && !ct.conta_sync_uuid;
  };

  const cartoesAtivos = banco.cartoes_credito
    .filter((c) => c.ativo === 1)
    .sort((a, b) => {
      const fA = cartaoEhFoco(a) ? 0 : 1;
      const fB = cartaoEhFoco(b) ? 0 : 1;
      if (fA !== fB) return fA - fB;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });

  const usoLimiteCartoes = calcularUsoLimiteCartoesNoBanco(banco, competencia);

  const mapaCartoes = new Map(
    banco.cartoes_credito.map((c) => [c.sync_uuid, c]),
  );
  const mapaCompras = new Map(
    banco.compras_cartao.map((c) => [c.sync_uuid, c]),
  );

  const parcelasCartao: ParcelaDetalhada[] = banco.parcelas_cartao
    .filter((p) => p.competencia === competencia)
    .map((p) => {
      const compra = mapaCompras.get(p.compra_sync_uuid);
      const cartao = mapaCartoes.get(p.cartao_sync_uuid);
      return {
        ...p,
        descricao: compra?.descricao ?? "Compra",
        data_compra: compra?.data_compra ?? `${competencia}-01`,
        cartao_nome: cartao?.nome ?? "Cartão",
      };
    })
    .sort((a, b) => {
      const cmpNome = a.cartao_nome.localeCompare(b.cartao_nome, "pt-BR");
      if (cmpNome !== 0) return cmpNome;
      const aParc = a.total_parcelas > 1 ? 1 : 0;
      const bParc = b.total_parcelas > 1 ? 1 : 0;
      if (bParc !== aParc) return bParc - aParc;
      return a.data_compra.localeCompare(b.data_compra);
    });

  return {
    contaPadrao,
    ehPadraoGlobal,
    lancamentos,
    transferencias,
    diarias,
    cartoesAtivos,
    usoLimiteCartoes,
    parcelasCartao,
    saldoMesAnterior,
    resumoBancos,
    totais: {
      despesa_p1: round2(despesa_p1),
      despesa_p2: round2(despesa_p2),
      receita_prevista: round2(receita_prevista),
      receita_paga: round2(receita_paga),
      despesa_paga: round2(despesa_paga),
      aplicacao_paga: round2(aplicacao_paga),
      gastos_diversos: totalDiarias,
      transferencia_entradas: round2(transferencia_entradas),
      transferencia_saidas: round2(transferencia_saidas),
      transferencia_liquido: round2(transferencia_liquido),
      transferencia_liquido_pg: round2(transferencia_liquido_pg),
      total_despesas,
      total_geral,
      saldo_real,
      total_geral_projetado,
      saldo_real_acumulado,
    },
    resumo: {
      rec_pago: round2(resumo.rec_pago),
      rec_agendado: round2(resumo.rec_agendado),
      rec_pendente: round2(resumo.rec_pendente),
      desp_pago: round2(resumo.desp_pago),
      desp_agendado: round2(resumo.desp_agendado),
      desp_pendente: round2(resumo.desp_pendente),
    },
    chequeEspecial: {
      limite: round2(limiteCheque),
      usando: usandoCheque,
      valorUsado: round2(valorUsado),
      disponivel,
      excedido,
    },
    alertasDiaNaoUtil,
  };
}

export async function getExtratoConta(
  contaSyncUuid: string,
  competencia: string,
): Promise<ExtratoConta | null> {
  const banco = await lerBanco();
  const conta = banco.contas_bancarias.find(
    (c) => c.sync_uuid === contaSyncUuid && !c.excluido_em,
  );
  if (!conta) return null;

  const contaPadraoGlobal = encontrarContaPadraoGlobal(banco);
  const ehPadraoGlobal = contaPadraoGlobal?.sync_uuid === conta.sync_uuid;

  const saldoAnterior = calcularSaldoAnteriorConta(
    banco,
    conta,
    competencia,
    ehPadraoGlobal,
  );

  const movimentos = banco.lancamentos
    .filter(
      (l) =>
        !l.excluido_em &&
        l.competencia === competencia &&
        pertenceAConta(l.conta_sync_uuid, conta.sync_uuid, ehPadraoGlobal),
    )
    .sort((a, b) => {
      const da = a.data_vencimento ?? (a.data_lancamento ?? "").slice(0, 10);
      const db = b.data_vencimento ?? (b.data_lancamento ?? "").slice(0, 10);
      return da.localeCompare(db);
    });

  const totalDiarias = round2(
    banco.despesas_diarias
      .filter(
        (d) =>
          d.competencia === competencia &&
          !d.excluido_em &&
          pertenceAConta(d.conta_sync_uuid, conta.sync_uuid, ehPadraoGlobal),
      )
      .reduce((acc, d) => acc + d.valor, 0),
  );

  let entradasMes = 0;
  let saidasMes = totalDiarias;
  let transfLiquido = 0;
  let saldoRealMes = -totalDiarias;
  let saldoProjetadoMes = -totalDiarias;

  for (const m of movimentos) {
    const sinal = m.tipo === "RECEITA" ? 1 : -1;
    saldoProjetadoMes += sinal * m.valor;
    if (m.status === "PAGO") {
      saldoRealMes += sinal * m.valor;
    }
    if (m.eh_transferencia === 1) {
      transfLiquido += sinal * m.valor;
    } else if (m.tipo === "RECEITA") {
      entradasMes += m.valor;
    } else {
      saidasMes += m.valor;
    }
  }

  return {
    conta,
    movimentos,
    totalDiarias,
    saldoAnterior,
    entradasMes: round2(entradasMes),
    saidasMes: round2(saidasMes),
    transfLiquido: round2(transfLiquido),
    saldoProjetado: round2(saldoAnterior + saldoProjetadoMes),
    saldoReal: round2(saldoAnterior + saldoRealMes),
  };
}

export async function salvarLancamento(params: {
  competencia: string;
  tipo: "DESPESA" | "RECEITA" | "APLICACAO";
  periodo?: PeriodoDespesa | null;
  descricao: string;
  valor: number;
  status: "PENDENTE" | "AGENDADO" | "PAGO";
  frequencia: "UNICO" | "PARCELADO" | "INDETERMINADO";
  qtd_meses: number;
  tipo_valor?: TipoValorParcelado;
  data_agendamento: string | null;
  data_vencimento: string | null;
  conta_sync_uuid?: string | null;
  observacao?: string | null;
}): Promise<void> {
  if (mesEstaFechado(params.competencia)) {
    throw new Error("Este mês já está fechado para alterações.");
  }
  const descricao = params.descricao.trim();
  const valorInformado = round2(params.valor);
  if (!descricao || valorInformado <= 0) {
    throw new Error("Informe descrição e valor válidos.");
  }

  let totalRepeticoes = 1;
  if (params.frequencia === "PARCELADO") {
    totalRepeticoes = Math.max(2, Math.min(120, Math.round(params.qtd_meses)));
  } else if (params.frequencia === "INDETERMINADO") {
    totalRepeticoes = 24;
  }

  const dividirTotal =
    params.frequencia === "PARCELADO" &&
    totalRepeticoes > 1 &&
    params.tipo_valor === "VALOR_TOTAL";

  let valorBase: number;
  let valorUltima: number;
  if (dividirTotal) {
    valorBase =
      Math.floor((valorInformado * 100) / totalRepeticoes + 1e-9) / 100;
    const somaBase = round2(valorBase * (totalRepeticoes - 1));
    valorUltima = round2(valorInformado - somaBase);
  } else {
    valorBase = valorInformado;
    valorUltima = valorInformado;
  }

  const grupoId = totalRepeticoes > 1 ? gerarUuid().replace(/-/g, "") : null;
  const dataVencBase = (params.data_vencimento ?? "").trim() || hojeIso();
  const diaVenc = Number(dataVencBase.split("-")[2]);
  const agora = agoraIso();
  const banco = await lerBanco();

  const contaAlvoUuid =
    params.conta_sync_uuid ??
    (await resolverContaEfetiva(banco)).conta?.sync_uuid ??
    null;
  const obsLimpa = (params.observacao ?? "").trim() || null;

  for (let i = 0; i < totalRepeticoes; i++) {
    const compParc = deslocarCompetencia(params.competencia, i);
    const descFinal =
      params.frequencia === "PARCELADO" && totalRepeticoes > 1
        ? `${descricao} (${i + 1}/${totalRepeticoes})`
        : descricao;

    const statusFinal = i === 0 ? params.status : "PENDENTE";
    const agendFinal =
      i === 0 && statusFinal !== "PENDENTE" ? params.data_agendamento : null;
    const valorLinha = i === totalRepeticoes - 1 ? valorUltima : valorBase;

    const vencFinal =
      i === 0
        ? dataVencBase
        : (ajustarDiaNaCompetencia(compParc, diaVenc) ?? dataVencBase);
    const periodoFinal: PeriodoDespesa | null =
      params.tipo === "DESPESA" ? periodoPorData(vencFinal) : null;

    banco.lancamentos.push({
      sync_uuid: gerarUuid(),
      grupo_id: grupoId,
      competencia: compParc,
      tipo: params.tipo,
      periodo: periodoFinal,
      descricao: descFinal,
      valor: round2(valorLinha),
      status: statusFinal,
      frequencia: params.frequencia,
      data_lancamento: agora,
      data_agendamento: agendFinal,
      data_vencimento: vencFinal,
      cartao_sync_uuid: null,
      conta_sync_uuid: contaAlvoUuid,
      eh_transferencia: 0,
      transferencia_uuid: null,
      observacao: obsLimpa,
      excluido_em: null,
      atualizado_em: agora,
      pendente_sync: 1,
    });
  }

  await salvarBanco(banco);
}

export async function editarLancamento(params: {
  sync_uuid: string;
  escopo: "UNICO" | "FUTUROS";
  tipo: "DESPESA" | "RECEITA" | "APLICACAO";
  periodo?: PeriodoDespesa | null;
  descricao: string;
  valor: number;
  status: "PENDENTE" | "AGENDADO" | "PAGO";
  data_agendamento: string | null;
  data_vencimento: string | null;
  observacao?: string | null;
}): Promise<number> {
  const descricao = params.descricao.trim();
  const valor = round2(params.valor);
  if (!descricao || valor <= 0) {
    throw new Error("Informe descrição e valor válidos.");
  }

  const banco = await lerBanco();
  const orig = banco.lancamentos.find(
    (l) => l.sync_uuid === params.sync_uuid && !l.excluido_em,
  );
  if (!orig) {
    throw new Error("Lançamento não encontrado.");
  }

  const estornadosMes = identificarLancamentosEstornados(
    banco.lancamentos.filter(
      (l) => !l.excluido_em && l.competencia === orig.competencia,
    ),
  );
  if (!podeEditarOuExcluirLancamento(orig, estornadosMes)) {
    throw new Error(
      "Este lançamento não pode ser editado (apenas pendentes/agendados do mês atual ou futuro que não sejam de cartão ou transferência).",
    );
  }

  const alvos =
    params.escopo === "FUTUROS" && orig.grupo_id
      ? banco.lancamentos.filter((l) => {
          if (l.excluido_em) return false;
          if (l.grupo_id !== orig.grupo_id) return false;
          if (l.competencia < orig.competencia) return false;
          const estComp = identificarLancamentosEstornados(
            banco.lancamentos.filter(
              (x) => !x.excluido_em && x.competencia === l.competencia,
            ),
          );
          return podeEditarOuExcluirLancamento(l, estComp);
        })
      : [orig];

  const agora = agoraIso();
  const obsLimpa =
    params.observacao !== undefined
      ? (params.observacao ?? "").trim() || null
      : orig.observacao;
  const { base: novaBase } = separarBaseESufixoParcela(descricao);
  const vencBase =
    (params.data_vencimento ?? "").trim() ||
    dataCadastroFallback(orig.data_lancamento);
  const diaVenc = Number(vencBase.split("-")[2]);

  let alterados = 0;
  for (const item of alvos) {
    const ehOrigem = item.sync_uuid === orig.sync_uuid;
    item.tipo = params.tipo;
    item.valor = valor;
    item.observacao = obsLimpa;

    if (params.escopo === "FUTUROS" && orig.grupo_id) {
      const { sufixo } = separarBaseESufixoParcela(item.descricao);
      item.descricao = sufixo ? `${novaBase} ${sufixo}` : novaBase;
    } else {
      item.descricao = descricao;
    }

    const vencItem = ehOrigem
      ? vencBase
      : (ajustarDiaNaCompetencia(item.competencia, diaVenc) ?? vencBase);

    item.data_vencimento = vencItem;
    item.periodo = params.tipo === "DESPESA" ? periodoPorData(vencItem) : null;

    if (ehOrigem) {
      item.status = params.status;
      item.data_agendamento =
        params.status === "PENDENTE" ? null : params.data_agendamento || null;
    }

    item.atualizado_em = agora;
    item.pendente_sync = 1;
    alterados++;
  }

  await salvarBanco(banco);
  return alterados;
}

export async function excluirLancamento(
  syncUuid: string,
  escopo: "UNICO" | "FUTUROS",
): Promise<number> {
  const banco = await lerBanco();
  const orig = banco.lancamentos.find(
    (l) => l.sync_uuid === syncUuid && !l.excluido_em,
  );
  if (!orig) {
    throw new Error("Lançamento não encontrado.");
  }

  const estornadosMes = identificarLancamentosEstornados(
    banco.lancamentos.filter(
      (l) => !l.excluido_em && l.competencia === orig.competencia,
    ),
  );
  if (!podeEditarOuExcluirLancamento(orig, estornadosMes)) {
    throw new Error(
      "Este lançamento não pode ser excluído (apenas pendentes/agendados do mês atual ou futuro que não sejam de cartão ou transferência).",
    );
  }

  const alvos =
    escopo === "FUTUROS" && orig.grupo_id
      ? banco.lancamentos.filter((l) => {
          if (l.excluido_em) return false;
          if (l.grupo_id !== orig.grupo_id) return false;
          if (l.competencia < orig.competencia) return false;
          const estComp = identificarLancamentosEstornados(
            banco.lancamentos.filter(
              (x) => !x.excluido_em && x.competencia === l.competencia,
            ),
          );
          return podeEditarOuExcluirLancamento(l, estComp);
        })
      : [orig];

  const agora = agoraIso();
  let excluidos = 0;
  for (const item of alvos) {
    item.excluido_em = agora;
    item.atualizado_em = agora;
    item.pendente_sync = 1;
    excluidos++;
  }

  await salvarBanco(banco);
  return excluidos;
}

export async function transferirEntreBancos(params: {
  conta_origem_uuid: string;
  conta_destino_uuid: string;
  valor: number;
  data_transferencia: string; // YYYY-MM-DD
  observacao?: string | null;
}): Promise<string> {
  if (!params.conta_origem_uuid || !params.conta_destino_uuid) {
    throw new Error("Selecione os bancos de origem e destino.");
  }
  if (params.conta_origem_uuid === params.conta_destino_uuid) {
    throw new Error(
      "O banco de origem e o de destino precisam ser diferentes.",
    );
  }
  const valor = round2(params.valor);
  if (valor <= 0) {
    throw new Error("Informe um valor maior que zero.");
  }

  const comp = params.data_transferencia.slice(0, 7);
  if (mesEstaFechado(comp)) {
    throw new Error(`A competência ${comp} está fechada para lançamentos.`);
  }

  const banco = await lerBanco();
  const origem = banco.contas_bancarias.find(
    (c) => c.sync_uuid === params.conta_origem_uuid && !c.excluido_em,
  );
  const destino = banco.contas_bancarias.find(
    (c) => c.sync_uuid === params.conta_destino_uuid && !c.excluido_em,
  );

  if (!origem || !destino) {
    throw new Error("Uma das contas selecionadas não está ativa.");
  }

  const transfUuid = gerarUuid();
  const agora = agoraIso();
  const periodo = periodoPorData(params.data_transferencia);
  const obs = (params.observacao ?? "").trim() || null;

  // 1) Saída na origem
  banco.lancamentos.push({
    sync_uuid: gerarUuid(),
    grupo_id: null,
    competencia: comp,
    tipo: "DESPESA",
    periodo,
    descricao: `Transferência para ${destino.nome}`,
    valor,
    status: "PAGO",
    frequencia: "UNICO",
    data_lancamento: agora,
    data_agendamento: null,
    data_vencimento: params.data_transferencia,
    cartao_sync_uuid: null,
    conta_sync_uuid: origem.sync_uuid,
    eh_transferencia: 1,
    transferencia_uuid: transfUuid,
    observacao: obs,
    excluido_em: null,
    atualizado_em: agora,
    pendente_sync: 1,
  });

  // 2) Entrada no destino
  banco.lancamentos.push({
    sync_uuid: gerarUuid(),
    grupo_id: null,
    competencia: comp,
    tipo: "RECEITA",
    periodo: null,
    descricao: `Transferência de ${origem.nome}`,
    valor,
    status: "PAGO",
    frequencia: "UNICO",
    data_lancamento: agora,
    data_agendamento: null,
    data_vencimento: params.data_transferencia,
    cartao_sync_uuid: null,
    conta_sync_uuid: destino.sync_uuid,
    eh_transferencia: 1,
    transferencia_uuid: transfUuid,
    observacao: obs,
    excluido_em: null,
    atualizado_em: agora,
    pendente_sync: 1,
  });

  await salvarBanco(banco);
  return comp;
}

export async function alterarStatusLancamento(params: {
  sync_uuid: string;
  status: "PENDENTE" | "AGENDADO" | "PAGO";
  data_agendamento: string | null;
  data_vencimento: string | null;
}): Promise<void> {
  const banco = await lerBanco();
  const item = banco.lancamentos.find(
    (l) => l.sync_uuid === params.sync_uuid && !l.excluido_em,
  );
  if (!item) return;
  if (item.eh_transferencia === 1) {
    throw new Error("Transferências entre bancos permanecem sempre como PAGO.");
  }
  if (mesEstaFechado(item.competencia)) {
    throw new Error("Mês fechado para alterações.");
  }

  const vencFinal =
    (params.data_vencimento ?? "").trim() ||
    dataCadastroFallback(item.data_lancamento);

  item.status = params.status;
  item.data_agendamento =
    params.status === "PENDENTE" ? null : params.data_agendamento || null;
  item.data_vencimento = vencFinal;
  if (item.tipo === "DESPESA") {
    item.periodo = periodoPorData(vencFinal);
  }
  item.atualizado_em = agoraIso();
  item.pendente_sync = 1;

  await salvarBanco(banco);
}

export async function estornarLancamento(
  syncUuid: string,
  escopo: "UNICO" | "FUTUROS",
): Promise<void> {
  const banco = await lerBanco();
  const orig = banco.lancamentos.find(
    (l) => l.sync_uuid === syncUuid && !l.excluido_em,
  );
  if (!orig || orig.valor <= 0 || mesEstaFechado(orig.competencia)) return;

  const agora = agoraIso();

  // Estorno pareado de transferência entre bancos
  if (orig.eh_transferencia === 1 && orig.transferencia_uuid) {
    const transfUuid = orig.transferencia_uuid;
    const jaEstornada = banco.lancamentos.some(
      (l) =>
        !l.excluido_em && l.transferencia_uuid === transfUuid && l.valor < 0,
    );
    if (jaEstornada) {
      throw new Error("Esta transferência já foi estornada anteriormente.");
    }

    const par = banco.lancamentos.filter(
      (l) =>
        !l.excluido_em && l.transferencia_uuid === transfUuid && l.valor > 0,
    );

    for (const item of par) {
      if (mesEstaFechado(item.competencia)) {
        throw new Error("Não é possível estornar: competência fechada.");
      }
      banco.lancamentos.push({
        sync_uuid: gerarUuid(),
        grupo_id: null,
        competencia: item.competencia,
        tipo: item.tipo,
        periodo: item.periodo,
        descricao: `ESTORNO: ${item.descricao}`,
        valor: -Math.abs(item.valor),
        status: item.status,
        frequencia: "UNICO",
        data_lancamento: agora,
        data_agendamento: item.data_agendamento,
        data_vencimento: item.data_vencimento,
        cartao_sync_uuid: null,
        conta_sync_uuid: item.conta_sync_uuid,
        eh_transferencia: 1,
        transferencia_uuid: transfUuid,
        observacao: item.observacao,
        excluido_em: null,
        atualizado_em: agora,
        pendente_sync: 1,
      });
    }

    await salvarBanco(banco);
    return;
  }

  // Estorno normal (único ou futuros)
  const alvos =
    escopo === "FUTUROS" && orig.grupo_id
      ? banco.lancamentos.filter(
          (l) =>
            !l.excluido_em &&
            l.grupo_id === orig.grupo_id &&
            l.competencia >= orig.competencia &&
            l.valor > 0,
        )
      : [orig];

  for (const item of alvos) {
    if (mesEstaFechado(item.competencia)) continue;
    banco.lancamentos.push({
      sync_uuid: gerarUuid(),
      grupo_id: item.grupo_id,
      competencia: item.competencia,
      tipo: item.tipo,
      periodo: item.periodo,
      descricao: `ESTORNO: ${item.descricao}`,
      valor: -Math.abs(item.valor),
      status: item.status,
      frequencia: "UNICO",
      data_lancamento: agora,
      data_agendamento: item.data_agendamento,
      data_vencimento: item.data_vencimento,
      cartao_sync_uuid: item.cartao_sync_uuid,
      conta_sync_uuid: item.conta_sync_uuid,
      eh_transferencia: 0,
      transferencia_uuid: null,
      observacao: item.observacao,
      excluido_em: null,
      atualizado_em: agora,
      pendente_sync: 1,
    });
  }

  await salvarBanco(banco);
}

export async function salvarDiaria(params: {
  data_gasto: string;
  descricao: string;
  valor: number;
  conta_sync_uuid?: string | null;
}): Promise<string> {
  const compData = params.data_gasto.slice(0, 7);
  if (mesEstaFechado(compData)) {
    throw new Error("O mês desta data já está fechado.");
  }
  const descricao = params.descricao.trim();
  if (!descricao || params.valor === 0) {
    throw new Error("Informe descrição e valor válidos.");
  }

  const banco = await lerBanco();
  const contaUuid =
    params.conta_sync_uuid ??
    (await resolverContaEfetiva(banco)).conta?.sync_uuid ??
    null;

  banco.despesas_diarias.push({
    sync_uuid: gerarUuid(),
    competencia: compData,
    data_gasto: params.data_gasto,
    descricao,
    valor: round2(params.valor),
    conta_sync_uuid: contaUuid,
    excluido_em: null,
    atualizado_em: agoraIso(),
    pendente_sync: 1,
  });

  await salvarBanco(banco);
  return compData;
}

export async function editarDiaria(params: {
  sync_uuid: string;
  data_gasto: string;
  descricao: string;
  valor: number;
}): Promise<string> {
  const banco = await lerBanco();
  const item = banco.despesas_diarias.find(
    (d) => d.sync_uuid === params.sync_uuid,
  );
  if (!item) throw new Error("Gasto diário não encontrado.");

  const compNova = params.data_gasto.slice(0, 7);
  if (mesEstaFechado(item.competencia) || mesEstaFechado(compNova)) {
    throw new Error("Mês fechado para alterações.");
  }

  item.competencia = compNova;
  item.data_gasto = params.data_gasto;
  item.descricao = params.descricao.trim();
  item.valor = round2(params.valor);
  item.atualizado_em = agoraIso();
  item.pendente_sync = 1;

  await salvarBanco(banco);
  return compNova;
}

export async function excluirDiaria(syncUuid: string): Promise<void> {
  const banco = await lerBanco();
  const item = banco.despesas_diarias.find((d) => d.sync_uuid === syncUuid);
  if (!item || mesEstaFechado(item.competencia)) return;

  const agora = agoraIso();
  item.excluido_em = agora;
  item.atualizado_em = agora;
  item.pendente_sync = 1;
  await salvarBanco(banco);
}

export async function listarContasBancarias(): Promise<ContaBancaria[]> {
  const banco = await lerBanco();
  return ordenarContasAtivas(banco.contas_bancarias);
}

export async function salvarContaBancaria(dados: {
  sync_uuid?: string;
  nome: string;
  agencia?: string;
  conta_corrente?: string;
  limite_cheque_especial: number;
  saldo_inicial?: number;
  eh_padrao?: number;
}): Promise<void> {
  const nome = dados.nome.trim();
  if (!nome) throw new Error("Informe o nome do banco.");

  const agencia = (dados.agencia ?? "").trim();
  const contaCorrente = (dados.conta_corrente ?? "").trim();

  const banco = await lerBanco();
  const agora = agoraIso();
  const lim = Math.max(0, round2(dados.limite_cheque_especial));
  const ehPadraoNovo = dados.eh_padrao === 1 ? 1 : 0;

  if (ehPadraoNovo === 1) {
    for (const c of banco.contas_bancarias) {
      if (c.eh_padrao === 1 && c.sync_uuid !== dados.sync_uuid) {
        c.eh_padrao = 0;
        c.atualizado_em = agora;
        c.pendente_sync = 1;
      }
    }
  }

  if (dados.sync_uuid) {
    const idx = banco.contas_bancarias.findIndex(
      (c) => c.sync_uuid === dados.sync_uuid,
    );
    if (idx >= 0) {
      const atual = banco.contas_bancarias[idx];
      banco.contas_bancarias[idx] = {
        ...atual,
        nome,
        agencia,
        conta_corrente: contaCorrente,
        limite_cheque_especial: lim,
        saldo_inicial:
          dados.saldo_inicial !== undefined
            ? round2(dados.saldo_inicial)
            : Number(atual.saldo_inicial ?? 0),
        eh_padrao:
          dados.eh_padrao !== undefined
            ? ehPadraoNovo
            : Number(atual.eh_padrao ?? 0),
        atualizado_em: agora,
        pendente_sync: 1,
      };
    }
  } else {
    const jaTemAtiva = banco.contas_bancarias.some((c) => !c.excluido_em);
    banco.contas_bancarias.push({
      sync_uuid: gerarUuid(),
      nome,
      agencia,
      conta_corrente: contaCorrente,
      limite_cheque_especial: lim,
      saldo_inicial:
        dados.saldo_inicial !== undefined ? round2(dados.saldo_inicial) : 0,
      eh_padrao: !jaTemAtiva ? 1 : ehPadraoNovo,
      excluido_em: null,
      atualizado_em: agora,
      pendente_sync: 1,
    });
  }

  await salvarBanco(banco);
}

export async function excluirContaBancaria(syncUuid: string): Promise<void> {
  const banco = await lerBanco();
  const item = banco.contas_bancarias.find((c) => c.sync_uuid === syncUuid);
  if (!item) return;

  if (item.eh_padrao === 1) {
    throw new Error(
      "Não é possível excluir a conta padrão. Defina outra conta como padrão antes.",
    );
  }

  const agora = agoraIso();
  item.excluido_em = agora;
  item.eh_padrao = 0;
  item.atualizado_em = agora;
  item.pendente_sync = 1;
  await salvarBanco(banco);
}
