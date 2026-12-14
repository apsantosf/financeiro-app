// src/services/graficosService.ts

import {
    BancoLocal,
    ContaBancaria,
    getConfig,
    getUsuarioSyncId,
    lerBanco,
    usuarioPodeOperar,
} from "../database/db";
import { deslocarCompetencia, NOMES_MESES } from "./calendarioHelper";
import { calcularUsoLimiteCartoesNoBanco } from "./cartaoService";

export const FILTRO_CONSOLIDADO = "CONSOLIDADO";

export interface OpcaoContaGrafico {
  sync_uuid: string;
  nome: string;
  titular_nome: string | null;
  eh_padrao_usuario: boolean;
}

export interface SaudeMesGrafico {
  saldoAnterior: number;
  receitasTotal: number;
  receitasPagas: number;
  receitasRestantes: number;
  despesasTotal: number;
  despesasPagas: number;
  despesasAgendadas: number;
  despesasPendentes: number;
  aplicacoesPagas: number;
  transfLiquido: number;
  transfLiquidoPg: number;
  resultadoMes: number; // Receitas - Despesas - Aplicações (somente do mês)
  totalGeralProjetado: number; // Igual ao "Total Geral (Projetado)" do Resumo
  saldoReal: number; // Igual ao "Saldo Real (PG)" do Resumo
  percentualComprometido: number; // Despesas / Receitas (%)
  percentualPagoDespesas: number; // Despesas Pagas / Despesas Total (%)
}

export interface FatiaGrafico {
  id: string;
  label: string;
  valor: number;
  percentual: number;
  cor: string;
}

export interface ItemRankingDespesa {
  id: string;
  label: string;
  valor: number;
  percentual: number;
  cor: string;
}

export interface PontoEvolucaoMensal {
  competencia: string;
  labelCurto: string; // Ex: "Dez"
  labelCompleto: string; // Ex: "Dez/26"
  saldoAnterior: number;
  receitas: number;
  despesas: number;
  aplicacoes: number;
  transfLiquido: number;
  resultadoMes: number;
  totalGeralProjetado: number;
  saldoReal: number;
}

export interface ItemCartaoGrafico {
  sync_uuid: string;
  nome: string;
  titular_nome: string | null;
  limite: number;
  usado: number;
  disponivel: number;
  percentualUso: number;
  faturaMes: number;
}

export interface ItemSaldoBancoGrafico {
  sync_uuid: string;
  nome: string;
  titular_nome: string | null;
  eh_padrao_usuario: boolean;
  saldo_atual: number;
  percentualPositivo: number;
}

export interface DadosGraficos {
  competencia: string;
  filtroAtual: string; // FILTRO_CONSOLIDADO ou sync_uuid de uma conta
  escopoLabel: string;
  contaPadraoUuid: string | null;
  contasDisponiveis: OpcaoContaGrafico[];
  saudeMes: SaudeMesGrafico;
  composicaoDespesas: FatiaGrafico[];
  topDespesas: ItemRankingDespesa[];
  evolucao6Meses: PontoEvolucaoMensal[];
  cartoes: ItemCartaoGrafico[];
  saldosBancos: ItemSaldoBancoGrafico[];
  somaTotalBancos: number;
}

const CORES_TOP_DESPESAS = [
  "#dc3545",
  "#fd7e14",
  "#0d6efd",
  "#6f42c1",
  "#0dcaf0",
  "#198754",
  "#6c757d",
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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

function normalizarDescricaoAgrupamento(desc: string): string {
  return String(desc || "")
    .trim()
    .replace(/^ESTORNO:\s*/i, "")
    .trim()
    .toLowerCase();
}

function limparDescricaoExibicao(desc: string): string {
  return String(desc || "")
    .trim()
    .replace(/^ESTORNO:\s*/i, "")
    .trim();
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

function formatarLabelsCompetencia(competencia: string): {
  labelCurto: string;
  labelCompleto: string;
} {
  const [anoStr, mesStr] = competencia.split("-");
  const mesIdx = Math.max(0, Math.min(11, (Number(mesStr) || 1) - 1));
  const nomeMes = NOMES_MESES[mesIdx] ?? "Mês";
  const abrev = nomeMes.slice(0, 3);
  const anoCurto = (anoStr ?? "").slice(-2);
  return {
    labelCurto: abrev,
    labelCompleto: `${abrev}/${anoCurto}`,
  };
}

async function resolverContaPadraoUsuario(
  banco: BancoLocal,
  usuarioId: number,
): Promise<{
  conta: ContaBancaria | null;
  padraoGlobal: ContaBancaria | null;
}> {
  const ativas = ordenarContasAtivas(banco.contas_bancarias);
  const padraoGlobal = ativas.length > 0 ? ativas[0] : null;

  const [localUuid, usuarioPcUuid] = await Promise.all([
    getConfig("conta_principal_local_uuid", ""),
    getConfig("sync_usuario_conta_padrao_uuid", ""),
  ]);

  const operavel = (
    c: ContaBancaria | undefined | null,
  ): ContaBancaria | null =>
    c && usuarioPodeOperar(c.usuario_id, usuarioId) ? c : null;

  let escolhida: ContaBancaria | null = null;
  if (localUuid) {
    escolhida = operavel(ativas.find((c) => c.sync_uuid === localUuid));
  }
  if (!escolhida && usuarioPcUuid) {
    escolhida = operavel(ativas.find((c) => c.sync_uuid === usuarioPcUuid));
  }
  if (!escolhida && usuarioId > 0) {
    escolhida = ativas.find((c) => c.usuario_id === usuarioId) ?? null;
  }
  if (!escolhida) {
    escolhida = operavel(padraoGlobal);
  }
  if (!escolhida) {
    escolhida = ativas.find((c) => !c.usuario_id) ?? null;
  }
  if (!escolhida) {
    escolhida = padraoGlobal;
  }

  return { conta: escolhida, padraoGlobal };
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
        !d.excluido_em &&
        pertenceAConta(d.conta_sync_uuid, conta.sync_uuid, incluirSemConta) &&
        d.competencia < competencia,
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
        !d.excluido_em &&
        pertenceAConta(d.conta_sync_uuid, conta.sync_uuid, incluirSemConta) &&
        d.competencia <= competencia,
    )
    .reduce((acc, d) => acc + d.valor, 0);

  return round2(Number(conta.saldo_inicial ?? 0) + saldoLanc - saldoDiar);
}

function calcularSaldoAnteriorEscopo(
  banco: BancoLocal,
  contasAtivas: ContaBancaria[],
  padraoGlobalUuid: string | null,
  contaAlvo: ContaBancaria | null,
  competencia: string,
): number {
  if (contaAlvo) {
    const ehPadraoGlobal =
      padraoGlobalUuid !== null && contaAlvo.sync_uuid === padraoGlobalUuid;
    return calcularSaldoAnteriorConta(
      banco,
      contaAlvo,
      competencia,
      ehPadraoGlobal,
    );
  }

  if (contasAtivas.length === 0) {
    const saldoLanc = banco.lancamentos
      .filter(
        (l) =>
          !l.excluido_em && l.competencia < competencia && l.status === "PAGO",
      )
      .reduce((acc, l) => acc + (l.tipo === "RECEITA" ? l.valor : -l.valor), 0);
    const saldoDiar = banco.despesas_diarias
      .filter((d) => !d.excluido_em && d.competencia < competencia)
      .reduce((acc, d) => acc + d.valor, 0);
    return round2(saldoLanc - saldoDiar);
  }

  let soma = 0;
  for (const c of contasAtivas) {
    const ehPadraoGlobal =
      padraoGlobalUuid !== null && c.sync_uuid === padraoGlobalUuid;
    soma += calcularSaldoAnteriorConta(banco, c, competencia, ehPadraoGlobal);
  }
  return round2(soma);
}

interface ResumoMesEscopo {
  receitasTotal: number;
  receitasPagas: number;
  receitasRestantes: number;
  despesasTotal: number;
  despesasPagas: number;
  despesasAgendadas: number;
  despesasPendentes: number;
  aplicacoesPagas: number;
  transfLiquido: number;
  transfLiquidoPg: number;
  desp1Quinzena: number;
  desp2Quinzena: number;
  despCartoes: number;
  despDiarias: number;
}

function calcularResumoEscopoMes(
  banco: BancoLocal,
  competencia: string,
  contaAlvo: ContaBancaria | null,
  ehPadraoGlobal: boolean,
): ResumoMesEscopo {
  const filtraItem = (contaUuid: string | null | undefined): boolean => {
    if (!contaAlvo) return true; // Consolidado
    return pertenceAConta(contaUuid, contaAlvo.sync_uuid, ehPadraoGlobal);
  };

  const lancs = banco.lancamentos.filter(
    (l) =>
      !l.excluido_em &&
      l.competencia === competencia &&
      filtraItem(l.conta_sync_uuid),
  );

  const despDiarias = round2(
    banco.despesas_diarias
      .filter(
        (d) =>
          !d.excluido_em &&
          d.competencia === competencia &&
          filtraItem(d.conta_sync_uuid),
      )
      .reduce((acc, d) => acc + d.valor, 0),
  );

  let receitasTotal = 0;
  let receitasPagas = 0;
  let receitasRestantes = 0;
  let despesasTotal = despDiarias;
  let despesasPagas = despDiarias;
  let despesasAgendadas = 0;
  let despesasPendentes = 0;
  let aplicacoesPagas = 0;
  let transfLiquido = 0;
  let transfLiquidoPg = 0;
  let desp1Quinzena = 0;
  let desp2Quinzena = 0;
  let despCartoes = 0;

  for (const l of lancs) {
    if (l.eh_transferencia === 1) {
      if (l.tipo === "RECEITA") {
        transfLiquido += l.valor;
        if (l.status === "PAGO") transfLiquidoPg += l.valor;
      } else {
        transfLiquido -= l.valor;
        if (l.status === "PAGO") transfLiquidoPg -= l.valor;
      }
      continue;
    }

    if (l.tipo === "RECEITA") {
      receitasTotal += l.valor;
      if (l.status === "PAGO") receitasPagas += l.valor;
      else receitasRestantes += l.valor;
    } else if (l.tipo === "DESPESA") {
      despesasTotal += l.valor;
      if (l.status === "PAGO") despesasPagas += l.valor;
      else if (l.status === "AGENDADO") despesasAgendadas += l.valor;
      else despesasPendentes += l.valor;

      if (l.cartao_sync_uuid) {
        despCartoes += l.valor;
      } else if (l.periodo === "ATE_15") {
        desp1Quinzena += l.valor;
      } else {
        desp2Quinzena += l.valor;
      }
    } else if (l.tipo === "APLICACAO" && l.status === "PAGO") {
      aplicacoesPagas += l.valor;
    }
  }

  return {
    receitasTotal: round2(receitasTotal),
    receitasPagas: round2(receitasPagas),
    receitasRestantes: round2(receitasRestantes),
    despesasTotal: round2(despesasTotal),
    despesasPagas: round2(despesasPagas),
    despesasAgendadas: round2(despesasAgendadas),
    despesasPendentes: round2(despesasPendentes),
    aplicacoesPagas: round2(aplicacoesPagas),
    transfLiquido: round2(transfLiquido),
    transfLiquidoPg: round2(transfLiquidoPg),
    desp1Quinzena: round2(desp1Quinzena),
    desp2Quinzena: round2(desp2Quinzena),
    despCartoes: round2(despCartoes),
    despDiarias,
  };
}

export async function getDadosGraficos(
  competencia: string,
  filtroContaSolicitado?: string | null,
): Promise<DadosGraficos> {
  const [banco, usuarioId] = await Promise.all([
    lerBanco(),
    getUsuarioSyncId(),
  ]);

  const contasAtivas = ordenarContasAtivas(banco.contas_bancarias);
  const { conta: contaPadraoUsuario, padraoGlobal } =
    await resolverContaPadraoUsuario(banco, usuarioId);
  const padraoGlobalUuid = padraoGlobal?.sync_uuid ?? null;
  const contaPadraoUuid = contaPadraoUsuario?.sync_uuid ?? null;

  const contasDisponiveis: OpcaoContaGrafico[] = [...contasAtivas]
    .sort((a, b) => {
      const aPad = a.sync_uuid === contaPadraoUuid ? 1 : 0;
      const bPad = b.sync_uuid === contaPadraoUuid ? 1 : 0;
      if (bPad !== aPad) return bPad - aPad;
      return a.nome.localeCompare(b.nome, "pt-BR");
    })
    .map((c) => ({
      sync_uuid: c.sync_uuid,
      nome: c.nome,
      titular_nome: c.titular_nome ?? null,
      eh_padrao_usuario: c.sync_uuid === contaPadraoUuid,
    }));

  let filtroAtual =
    filtroContaSolicitado ?? contaPadraoUuid ?? FILTRO_CONSOLIDADO;
  let contaAlvo: ContaBancaria | null = null;

  if (filtroAtual !== FILTRO_CONSOLIDADO) {
    const encontrada = contasAtivas.find((c) => c.sync_uuid === filtroAtual);
    if (encontrada) {
      contaAlvo = encontrada;
    } else {
      filtroAtual = contaPadraoUuid ?? FILTRO_CONSOLIDADO;
      contaAlvo =
        filtroAtual !== FILTRO_CONSOLIDADO
          ? (contasAtivas.find((c) => c.sync_uuid === filtroAtual) ?? null)
          : null;
    }
  }

  const ehPadraoGlobal = Boolean(
    contaAlvo && padraoGlobalUuid && contaAlvo.sync_uuid === padraoGlobalUuid,
  );

  const escopoLabel = contaAlvo
    ? `${contaAlvo.nome}${contaAlvo.sync_uuid === contaPadraoUuid ? " (Seu padrão)" : ""}`
    : "Consolidado (Todos os Bancos)";

  // 1. Saúde Financeira do Mês (em paridade total com o Resumo do Mês)
  const saldoAnteriorAtual = calcularSaldoAnteriorEscopo(
    banco,
    contasAtivas,
    padraoGlobalUuid,
    contaAlvo,
    competencia,
  );
  const resumoAtual = calcularResumoEscopoMes(
    banco,
    competencia,
    contaAlvo,
    ehPadraoGlobal,
  );

  const resultadoMes = round2(
    resumoAtual.receitasTotal -
      resumoAtual.despesasTotal -
      resumoAtual.aplicacoesPagas,
  );

  const totalGeralProjetado = round2(
    saldoAnteriorAtual +
      resumoAtual.receitasTotal -
      resumoAtual.despesasTotal -
      resumoAtual.aplicacoesPagas +
      resumoAtual.transfLiquido,
  );

  const saldoReal = round2(
    saldoAnteriorAtual +
      resumoAtual.receitasPagas -
      resumoAtual.despesasPagas -
      resumoAtual.aplicacoesPagas +
      resumoAtual.transfLiquidoPg,
  );

  const percentualComprometido =
    resumoAtual.receitasTotal > 0
      ? round2((resumoAtual.despesasTotal / resumoAtual.receitasTotal) * 100)
      : resumoAtual.despesasTotal > 0
        ? 100
        : 0;

  const percentualPagoDespesas =
    resumoAtual.despesasTotal > 0
      ? round2(
          Math.max(
            0,
            Math.min(
              100,
              (resumoAtual.despesasPagas / resumoAtual.despesasTotal) * 100,
            ),
          ),
        )
      : 0;

  const saudeMes: SaudeMesGrafico = {
    saldoAnterior: saldoAnteriorAtual,
    receitasTotal: resumoAtual.receitasTotal,
    receitasPagas: resumoAtual.receitasPagas,
    receitasRestantes: resumoAtual.receitasRestantes,
    despesasTotal: resumoAtual.despesasTotal,
    despesasPagas: resumoAtual.despesasPagas,
    despesasAgendadas: resumoAtual.despesasAgendadas,
    despesasPendentes: resumoAtual.despesasPendentes,
    aplicacoesPagas: resumoAtual.aplicacoesPagas,
    transfLiquido: resumoAtual.transfLiquido,
    transfLiquidoPg: resumoAtual.transfLiquidoPg,
    resultadoMes,
    totalGeralProjetado,
    saldoReal,
    percentualComprometido,
    percentualPagoDespesas,
  };

  // 2. Composição das Despesas (Gráfico de Rosca)
  const gruposBrutos = [
    {
      id: "p1",
      label: "Contas 1ª Quinzena",
      valor: Math.max(0, resumoAtual.desp1Quinzena),
      cor: "#0d6efd",
    },
    {
      id: "p2",
      label: "Contas 2ª Quinzena",
      valor: Math.max(0, resumoAtual.desp2Quinzena),
      cor: "#6f42c1",
    },
    {
      id: "cartoes",
      label: "Faturas de Cartão",
      valor: Math.max(0, resumoAtual.despCartoes),
      cor: "#dc3545",
    },
    {
      id: "diarias",
      label: "Gastos Diários",
      valor: Math.max(0, resumoAtual.despDiarias),
      cor: "#fd7e14",
    },
  ].filter((g) => g.valor > 0.005);

  const somaComposicao = gruposBrutos.reduce((acc, g) => acc + g.valor, 0);
  const composicaoDespesas: FatiaGrafico[] = gruposBrutos
    .sort((a, b) => b.valor - a.valor)
    .map((g) => ({
      ...g,
      valor: round2(g.valor),
      percentual:
        somaComposicao > 0 ? round2((g.valor / somaComposicao) * 100) : 0,
    }));

  // 3. Top Maiores Despesas do Mês (descontando estornos pela soma líquida)
  const mapaTop = new Map<string, { label: string; valor: number }>();

  for (const l of banco.lancamentos) {
    if (l.excluido_em || l.eh_transferencia === 1) continue;
    if (l.competencia !== competencia || l.tipo !== "DESPESA") continue;
    if (
      contaAlvo &&
      !pertenceAConta(l.conta_sync_uuid, contaAlvo.sync_uuid, ehPadraoGlobal)
    ) {
      continue;
    }

    const chave = normalizarDescricaoAgrupamento(l.descricao);
    if (!chave) continue;

    const atual = mapaTop.get(chave);
    const labelLimpo = limparDescricaoExibicao(l.descricao);
    if (atual) {
      atual.valor = round2(atual.valor + l.valor);
      if (l.valor > 0 && labelLimpo) {
        atual.label = labelLimpo;
      }
    } else {
      mapaTop.set(chave, {
        label: labelLimpo || "Despesa",
        valor: round2(l.valor),
      });
    }
  }

  if (resumoAtual.despDiarias > 0.005) {
    mapaTop.set("__gastos_diarios__", {
      label: "Gastos Diários (Diversos)",
      valor: resumoAtual.despDiarias,
    });
  }

  const itensOrdenados = Array.from(mapaTop.entries())
    .map(([key, item]) => ({ id: key, label: item.label, valor: item.valor }))
    .filter((item) => item.valor > 0.005)
    .sort((a, b) => b.valor - a.valor);

  const somaTopTotal = itensOrdenados.reduce((acc, it) => acc + it.valor, 0);
  const limiteTop = 6;
  const principais = itensOrdenados.slice(0, limiteTop);
  const restantes = itensOrdenados.slice(limiteTop);

  const topDespesas: ItemRankingDespesa[] = principais.map((item, idx) => ({
    id: item.id,
    label: item.label,
    valor: round2(item.valor),
    percentual:
      somaTopTotal > 0 ? round2((item.valor / somaTopTotal) * 100) : 0,
    cor: CORES_TOP_DESPESAS[idx % CORES_TOP_DESPESAS.length],
  }));

  if (restantes.length > 0) {
    const somaRestante = round2(
      restantes.reduce((acc, it) => acc + it.valor, 0),
    );
    topDespesas.push({
      id: "__outras__",
      label: `Outras despesas (${restantes.length} ${restantes.length === 1 ? "item" : "itens"})`,
      valor: somaRestante,
      percentual:
        somaTopTotal > 0 ? round2((somaRestante / somaTopTotal) * 100) : 0,
      cor: "#6c757d",
    });
  }

  // 4. Evolução dos Últimos 6 Meses
  const evolucao6Meses: PontoEvolucaoMensal[] = [];
  for (let offset = -5; offset <= 0; offset++) {
    const compMes = deslocarCompetencia(competencia, offset);
    const { labelCurto, labelCompleto } = formatarLabelsCompetencia(compMes);
    const saldoAntMes = calcularSaldoAnteriorEscopo(
      banco,
      contasAtivas,
      padraoGlobalUuid,
      contaAlvo,
      compMes,
    );
    const resMes = calcularResumoEscopoMes(
      banco,
      compMes,
      contaAlvo,
      ehPadraoGlobal,
    );
    const resLiqMes = round2(
      resMes.receitasTotal - resMes.despesasTotal - resMes.aplicacoesPagas,
    );
    const projMes = round2(
      saldoAntMes +
        resMes.receitasTotal -
        resMes.despesasTotal -
        resMes.aplicacoesPagas +
        resMes.transfLiquido,
    );
    const realMes = round2(
      saldoAntMes +
        resMes.receitasPagas -
        resMes.despesasPagas -
        resMes.aplicacoesPagas +
        resMes.transfLiquidoPg,
    );

    evolucao6Meses.push({
      competencia: compMes,
      labelCurto,
      labelCompleto,
      saldoAnterior: saldoAntMes,
      receitas: resMes.receitasTotal,
      despesas: resMes.despesasTotal,
      aplicacoes: resMes.aplicacoesPagas,
      transfLiquido: resMes.transfLiquido,
      resultadoMes: resLiqMes,
      totalGeralProjetado: projMes,
      saldoReal: realMes,
    });
  }

  // 5. Cartões de Crédito (Fatura do Mês + Uso de Limite)
  const usoLimite = calcularUsoLimiteCartoesNoBanco(banco, competencia);
  const faturaPorCartao: Record<string, number> = {};
  for (const p of banco.parcelas_cartao) {
    if (p.competencia !== competencia) continue;
    faturaPorCartao[p.cartao_sync_uuid] = round2(
      (faturaPorCartao[p.cartao_sync_uuid] ?? 0) + p.valor_parcela,
    );
  }

  const cartoes: ItemCartaoGrafico[] = banco.cartoes_credito
    .filter((c) => c.ativo === 1)
    .map((c) => {
      const uso = usoLimite[c.sync_uuid] ?? {
        limite: Math.max(0, Number(c.limite || 0)),
        usado: 0,
        disponivel: Math.max(0, Number(c.limite || 0)),
        percentual: 0,
      };
      return {
        sync_uuid: c.sync_uuid,
        nome: c.nome,
        titular_nome: c.titular_nome ?? null,
        limite: uso.limite,
        usado: uso.usado,
        disponivel: uso.disponivel,
        percentualUso: uso.percentual,
        faturaMes: Math.max(0, round2(faturaPorCartao[c.sync_uuid] ?? 0)),
      };
    })
    .sort((a, b) => {
      if (b.faturaMes !== a.faturaMes) return b.faturaMes - a.faturaMes;
      if (b.usado !== a.usado) return b.usado - a.usado;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });

  // 6. Distribuição de Saldos por Banco (sempre consolidado)
  const bancosBrutos = contasAtivas.map((c) => {
    const ehPadraoG =
      padraoGlobalUuid !== null && c.sync_uuid === padraoGlobalUuid;
    const saldo = calcularSaldoAcumuladoConta(banco, c, competencia, ehPadraoG);
    return {
      sync_uuid: c.sync_uuid,
      nome: c.nome,
      titular_nome: c.titular_nome ?? null,
      eh_padrao_usuario: c.sync_uuid === contaPadraoUuid,
      saldo_atual: saldo,
    };
  });

  const somaTotalBancos = round2(
    bancosBrutos.reduce((acc, b) => acc + b.saldo_atual, 0),
  );
  const somaPositivos = bancosBrutos.reduce(
    (acc, b) => acc + (b.saldo_atual > 0 ? b.saldo_atual : 0),
    0,
  );

  const saldosBancos: ItemSaldoBancoGrafico[] = bancosBrutos
    .sort((a, b) => b.saldo_atual - a.saldo_atual)
    .map((b) => ({
      ...b,
      percentualPositivo:
        b.saldo_atual > 0 && somaPositivos > 0
          ? round2((b.saldo_atual / somaPositivos) * 100)
          : 0,
    }));

  return {
    competencia,
    filtroAtual,
    escopoLabel,
    contaPadraoUuid,
    contasDisponiveis,
    saudeMes,
    composicaoDespesas,
    topDespesas,
    evolucao6Meses,
    cartoes,
    saldosBancos,
    somaTotalBancos,
  };
}
