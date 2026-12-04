//   src/services/financeiroServices.ts

import {
  agoraIso,
  CartaoCredito,
  ContaBancaria,
  DespesaDiaria,
  gerarUuid,
  Lancamento,
  lerBanco,
  ParcelaCartao,
  salvarBanco,
} from "../database/db";
import {
  AvisoDataNaoUtil,
  deslocarCompetencia,
  mesEstaFechado,
  verificarDataNaoUtil,
} from "./calendarioHelper";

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

export interface DadosMes {
  lancamentos: Lancamento[];
  diarias: DespesaDiaria[];
  cartoesAtivos: CartaoCredito[];
  parcelasCartao: ParcelaDetalhada[];
  saldoMesAnterior: number;
  totais: {
    despesa_p1: number;
    despesa_p2: number;
    receita_prevista: number;
    receita_paga: number;
    despesa_paga: number;
    aplicacao_paga: number;
    gastos_diversos: number;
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

export async function getDadosMes(competencia: string): Promise<DadosMes> {
  const banco = await lerBanco();

  const lancamentos = banco.lancamentos
    .filter((l) => l.competencia === competencia)
    .sort((a, b) => {
      if (a.tipo !== b.tipo) return a.tipo.localeCompare(b.tipo);
      const pa = a.periodo ?? "";
      const pb = b.periodo ?? "";
      if (pa !== pb) return pa.localeCompare(pb);
      const va = a.data_vencimento ?? "9999-99-99";
      const vb = b.data_vencimento ?? "9999-99-99";
      return va.localeCompare(vb);
    });

  const diarias = banco.despesas_diarias
    .filter((d) => d.competencia === competencia && !d.excluido_em)
    .sort((a, b) => b.data_gasto.localeCompare(a.data_gasto));

  const totalDiarias = diarias.reduce((acc, d) => acc + d.valor, 0);

  // Saldo acumulado (PAGO) de meses anteriores
  const saldoAntLanc = banco.lancamentos
    .filter(
      (l) =>
        l.competencia < competencia &&
        l.status === "PAGO" &&
        (l.tipo === "RECEITA" || l.tipo === "DESPESA"),
    )
    .reduce((acc, l) => acc + (l.tipo === "RECEITA" ? l.valor : -l.valor), 0);

  const saldoAntDiar = banco.despesas_diarias
    .filter((d) => d.competencia < competencia && !d.excluido_em)
    .reduce((acc, d) => acc + d.valor, 0);

  const saldoMesAnterior = saldoAntLanc - saldoAntDiar;

  let despesa_p1 = 0;
  let despesa_p2 = 0;
  let receita_prevista = 0;
  let receita_paga = 0;
  let despesa_paga = 0;
  let aplicacao_paga = 0;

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
      if (l.periodo === "ATE_25") despesa_p1 += l.valor;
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

    if (l.valor > 0 && l.status !== "PAGO") {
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

  despesa_p2 += totalDiarias;
  despesa_paga += totalDiarias;

  const total_despesas = despesa_p1 + despesa_p2;
  const total_geral = receita_prevista - total_despesas - aplicacao_paga;
  const saldo_real = receita_paga - despesa_paga - aplicacao_paga;
  const total_geral_projetado = saldoMesAnterior + total_geral;
  const saldo_real_acumulado = saldoMesAnterior + saldo_real;

  // Cheque especial (soma todos os bancos ativos)
  const limiteCheque = banco.contas_bancarias
    .filter((c) => !c.excluido_em)
    .reduce((acc, c) => acc + c.limite_cheque_especial, 0);

  const usandoCheque = saldo_real_acumulado < 0;
  const valorUsado = usandoCheque ? Math.abs(saldo_real_acumulado) : 0;
  const disponivel = Math.max(0, limiteCheque - valorUsado);
  const excedido = Math.max(0, valorUsado - limiteCheque);

  // Cartões ativos + parcelas do mês (parcelados primeiro, depois à vista/aleatórios)
  const cartoesAtivos = banco.cartoes_credito
    .filter((c) => c.ativo === 1)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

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
    lancamentos,
    diarias,
    cartoesAtivos,
    parcelasCartao,
    saldoMesAnterior,
    totais: {
      despesa_p1,
      despesa_p2,
      receita_prevista,
      receita_paga,
      despesa_paga,
      aplicacao_paga,
      gastos_diversos: totalDiarias,
      total_despesas,
      total_geral,
      saldo_real,
      total_geral_projetado,
      saldo_real_acumulado,
    },
    resumo,
    chequeEspecial: {
      limite: limiteCheque,
      usando: usandoCheque,
      valorUsado,
      disponivel,
      excedido,
    },
    alertasDiaNaoUtil,
  };
}

export async function salvarLancamento(params: {
  competencia: string;
  tipo: "DESPESA" | "RECEITA" | "APLICACAO";
  periodo: "ATE_25" | "APOS_25" | null;
  descricao: string;
  valor: number;
  status: "PENDENTE" | "AGENDADO" | "PAGO";
  frequencia: "UNICO" | "PARCELADO" | "INDETERMINADO";
  qtd_meses: number;
  data_agendamento: string | null;
  data_vencimento: string | null;
}): Promise<void> {
  if (mesEstaFechado(params.competencia)) {
    throw new Error("Este mês já está fechado para alterações.");
  }
  const descricao = params.descricao.trim();
  if (!descricao || params.valor <= 0) {
    throw new Error("Informe descrição e valor válidos.");
  }

  let totalRepeticoes = 1;
  if (params.frequencia === "PARCELADO")
    totalRepeticoes = Math.max(2, Math.min(120, params.qtd_meses));
  else if (params.frequencia === "INDETERMINADO") totalRepeticoes = 24;

  const grupoId = totalRepeticoes > 1 ? gerarUuid().replace(/-/g, "") : null;
  const diaVenc = params.data_vencimento
    ? Number(params.data_vencimento.split("-")[2])
    : null;
  const agora = agoraIso();
  const banco = await lerBanco();

  for (let i = 0; i < totalRepeticoes; i++) {
    const compParc = deslocarCompetencia(params.competencia, i);
    const descFinal =
      params.frequencia === "PARCELADO" && totalRepeticoes > 1
        ? `${descricao} (${i + 1}/${totalRepeticoes})`
        : descricao;

    const statusFinal = i === 0 ? params.status : "PENDENTE";
    const agendFinal =
      i === 0 && statusFinal !== "PENDENTE" ? params.data_agendamento : null;

    let vencFinal: string | null = null;
    if (diaVenc !== null && !Number.isNaN(diaVenc)) {
      const [ano, mes] = compParc.split("-").map(Number);
      const ultimoDia = new Date(ano, mes, 0).getDate();
      vencFinal = `${compParc}-${String(Math.min(diaVenc, ultimoDia)).padStart(2, "0")}`;
    }

    banco.lancamentos.push({
      sync_uuid: gerarUuid(),
      grupo_id: grupoId,
      competencia: compParc,
      tipo: params.tipo,
      periodo: params.tipo === "DESPESA" ? (params.periodo ?? "ATE_25") : null,
      descricao: descFinal,
      valor: Math.round(params.valor * 100) / 100,
      status: statusFinal,
      frequencia: params.frequencia,
      data_lancamento: agora,
      data_agendamento: agendFinal,
      data_vencimento: vencFinal,
      cartao_sync_uuid: null,
      atualizado_em: agora,
      pendente_sync: 1,
    });
  }

  await salvarBanco(banco);
}

export async function alterarStatusLancamento(params: {
  sync_uuid: string;
  status: "PENDENTE" | "AGENDADO" | "PAGO";
  data_agendamento: string | null;
  data_vencimento: string | null;
}): Promise<void> {
  const banco = await lerBanco();
  const item = banco.lancamentos.find((l) => l.sync_uuid === params.sync_uuid);
  if (!item) return;
  if (mesEstaFechado(item.competencia)) {
    throw new Error("Mês fechado para alterações.");
  }

  item.status = params.status;
  item.data_agendamento =
    params.status === "PENDENTE" ? null : params.data_agendamento || null;
  item.data_vencimento = params.data_vencimento || null;
  item.atualizado_em = agoraIso();
  item.pendente_sync = 1;

  await salvarBanco(banco);
}

export async function estornarLancamento(
  syncUuid: string,
  escopo: "UNICO" | "FUTUROS",
): Promise<void> {
  const banco = await lerBanco();
  const orig = banco.lancamentos.find((l) => l.sync_uuid === syncUuid);
  if (!orig || orig.valor <= 0 || mesEstaFechado(orig.competencia)) return;

  const alvos =
    escopo === "FUTUROS" && orig.grupo_id
      ? banco.lancamentos.filter(
          (l) =>
            l.grupo_id === orig.grupo_id &&
            l.competencia >= orig.competencia &&
            l.valor > 0,
        )
      : [orig];

  const agora = agoraIso();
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
  banco.despesas_diarias.push({
    sync_uuid: gerarUuid(),
    competencia: compData,
    data_gasto: params.data_gasto,
    descricao,
    valor: Math.round(params.valor * 100) / 100,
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
  item.valor = Math.round(params.valor * 100) / 100;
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
  return banco.contas_bancarias
    .filter((c) => !c.excluido_em)
    .sort((a, b) => {
      const cmpNome = a.nome.localeCompare(b.nome, "pt-BR");
      if (cmpNome !== 0) return cmpNome;
      const cmpAg = (a.agencia ?? "").localeCompare(b.agencia ?? "", "pt-BR");
      if (cmpAg !== 0) return cmpAg;
      return (a.conta_corrente ?? "").localeCompare(
        b.conta_corrente ?? "",
        "pt-BR",
      );
    });
}

export async function salvarContaBancaria(dados: {
  sync_uuid?: string;
  nome: string;
  agencia?: string;
  conta_corrente?: string;
  limite_cheque_especial: number;
}): Promise<void> {
  const nome = dados.nome.trim();
  if (!nome) throw new Error("Informe o nome do banco.");

  const agencia = (dados.agencia ?? "").trim();
  const contaCorrente = (dados.conta_corrente ?? "").trim();

  const banco = await lerBanco();
  const agora = agoraIso();
  const lim = Math.max(0, Math.round(dados.limite_cheque_especial * 100) / 100);

  if (dados.sync_uuid) {
    const idx = banco.contas_bancarias.findIndex(
      (c) => c.sync_uuid === dados.sync_uuid,
    );
    if (idx >= 0) {
      banco.contas_bancarias[idx] = {
        ...banco.contas_bancarias[idx],
        nome,
        agencia,
        conta_corrente: contaCorrente,
        limite_cheque_especial: lim,
        atualizado_em: agora,
        pendente_sync: 1,
      };
    }
  } else {
    banco.contas_bancarias.push({
      sync_uuid: gerarUuid(),
      nome,
      agencia,
      conta_corrente: contaCorrente,
      limite_cheque_especial: lim,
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

  const agora = agoraIso();
  item.excluido_em = agora;
  item.atualizado_em = agora;
  item.pendente_sync = 1;
  await salvarBanco(banco);
}
