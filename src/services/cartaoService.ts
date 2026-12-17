// src/services/cartaoService.ts

import {
  agoraIso,
  BancoLocal,
  CartaoCredito,
  gerarUuid,
  getConfig,
  getUsuarioSyncId,
  getUsuarioSyncPerfil,
  lerBanco,
  PeriodoDespesa,
  salvarBanco,
  setConfig,
  usuarioPodeOperar,
} from "../database/db";
import {
  formatarValidadeCartao,
  normalizarAnoValidade,
  normalizarMesValidade,
  verificarDuplicidadeCartao,
} from "../utils/validacaoCadastro";
import { deslocarCompetencia } from "./calendarioHelper";

export type TipoValorParcelado = "VALOR_TOTAL" | "VALOR_PARCELA";

export interface UsoLimiteCartao {
  limite: number;
  usado: number;
  disponivel: number;
  percentual: number;
}

export type ResultadoSalvarCartao =
  | { status: "SALVO" }
  | {
      status: "AVISO_VALIDADE_DIFERENTE";
      mensagem: string;
    };

export interface VinculosCartao {
  compras: number;
  parcelas: number;
  lancamentosFatura: number;
  total: number;
}

export function contarVinculosCartaoNoBanco(
  banco: BancoLocal,
  cartaoSyncUuid: string,
): VinculosCartao {
  const compras = banco.compras_cartao.filter(
    (cp) => cp.cartao_sync_uuid === cartaoSyncUuid,
  ).length;
  const parcelas = banco.parcelas_cartao.filter(
    (p) => p.cartao_sync_uuid === cartaoSyncUuid,
  ).length;
  const lancamentosFatura = banco.lancamentos.filter(
    (l) => !l.excluido_em && l.cartao_sync_uuid === cartaoSyncUuid,
  ).length;

  return {
    compras,
    parcelas,
    lancamentosFatura,
    total: compras + parcelas + lancamentosFatura,
  };
}

export async function obterVinculosCartao(
  cartaoSyncUuid: string,
): Promise<VinculosCartao> {
  const banco = await lerBanco();
  return contarVinculosCartaoNoBanco(banco, cartaoSyncUuid);
}

export function descreverVinculosCartao(v: VinculosCartao): string {
  const partes: string[] = [];
  if (v.compras > 0) {
    partes.push(`${v.compras} ${v.compras === 1 ? "compra" : "compras"}`);
  } else if (v.parcelas > 0) {
    partes.push(`${v.parcelas} ${v.parcelas === 1 ? "parcela" : "parcelas"}`);
  }
  if (v.lancamentosFatura > 0) {
    partes.push(
      `${v.lancamentosFatura} ${v.lancamentosFatura === 1 ? "fatura" : "faturas"}`,
    );
  }
  return partes.join(" e ");
}

function verificarPermissaoCartao(
  cartao: CartaoCredito | undefined,
  usuarioId: number,
): void {
  if (!cartao) return;
  if (!usuarioPodeOperar(cartao.usuario_id, usuarioId)) {
    const dono = cartao.titular_nome || "outro usuário";
    throw new Error(
      `Acesso negado: o cartão '${cartao.nome}' é particular de ${dono}.`,
    );
  }
}

function getContaPadraoUuid(banco: BancoLocal): string | null {
  const ativas = banco.contas_bancarias
    .filter((c) => !c.excluido_em)
    .sort((a, b) => {
      const pA = a.eh_padrao === 1 ? 1 : 0;
      const pB = b.eh_padrao === 1 ? 1 : 0;
      if (pB !== pA) return pB - pA;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });
  return ativas.length > 0 ? ativas[0].sync_uuid : null;
}

function resolverContaCartaoUuid(
  banco: BancoLocal,
  cartao: CartaoCredito,
): string | null {
  if (cartao.conta_sync_uuid) {
    const existeAtiva = banco.contas_bancarias.some(
      (c) => c.sync_uuid === cartao.conta_sync_uuid && !c.excluido_em,
    );
    if (existeAtiva) return cartao.conta_sync_uuid;
  }
  return getContaPadraoUuid(banco);
}

export function calcularCompetenciaInicial(
  dataCompra: string,
  diaFechamento: number,
): string {
  const [y, m, d] = dataCompra.split("-").map(Number);
  const baseComp = `${y}-${String(m).padStart(2, "0")}`;
  return d >= diaFechamento ? deslocarCompetencia(baseComp, 1) : baseComp;
}

export function calcularUsoLimiteCartoesNoBanco(
  banco: BancoLocal,
  competenciaBase: string,
): Record<string, UsoLimiteCartao> {
  const faturasPagas = new Set<string>();
  for (const l of banco.lancamentos) {
    if (
      !l.excluido_em &&
      l.cartao_sync_uuid &&
      l.competencia >= competenciaBase &&
      l.tipo === "DESPESA" &&
      l.valor > 0 &&
      l.status === "PAGO"
    ) {
      faturasPagas.add(`${l.cartao_sync_uuid}|${l.competencia}`);
    }
  }

  const somaPorCartao: Record<string, number> = {};
  for (const p of banco.parcelas_cartao) {
    if (p.competencia < competenciaBase) continue;
    if (faturasPagas.has(`${p.cartao_sync_uuid}|${p.competencia}`)) continue;
    somaPorCartao[p.cartao_sync_uuid] =
      Math.round(
        ((somaPorCartao[p.cartao_sync_uuid] ?? 0) + p.valor_parcela) * 100,
      ) / 100;
  }

  const resultado: Record<string, UsoLimiteCartao> = {};
  for (const c of banco.cartoes_credito) {
    if (c.excluido_em) continue;
    const limite = Math.max(0, Number(c.limite || 0));
    const usado = Math.max(0, somaPorCartao[c.sync_uuid] ?? 0);
    const disponivel = Math.max(0, Math.round((limite - usado) * 100) / 100);
    const percentual =
      limite > 0 ? Math.round((usado / limite) * 1000) / 10 : 0;

    resultado[c.sync_uuid] = { limite, usado, disponivel, percentual };
  }

  return resultado;
}

export async function obterUsoLimiteCartoes(
  competenciaBase: string,
): Promise<Record<string, UsoLimiteCartao>> {
  const banco = await lerBanco();
  return calcularUsoLimiteCartoesNoBanco(banco, competenciaBase);
}

export function sincronizarFaturaNoBanco(
  banco: BancoLocal,
  cartaoSyncUuid: string,
  competencia: string,
): void {
  const cartao = banco.cartoes_credito.find(
    (c) => c.sync_uuid === cartaoSyncUuid && !c.excluido_em,
  );
  if (!cartao) return;

  const totalFatura =
    Math.round(
      banco.parcelas_cartao
        .filter(
          (p) =>
            p.cartao_sync_uuid === cartaoSyncUuid &&
            p.competencia === competencia,
        )
        .reduce((acc, p) => acc + p.valor_parcela, 0) * 100,
    ) / 100;

  const idxExistente = banco.lancamentos.findIndex(
    (l) =>
      !l.excluido_em &&
      l.cartao_sync_uuid === cartaoSyncUuid &&
      l.competencia === competencia &&
      l.tipo === "DESPESA" &&
      l.valor > 0,
  );

  // Se já foi pago no Contas a Pagar, não altera automaticamente
  if (idxExistente >= 0 && banco.lancamentos[idxExistente].status === "PAGO") {
    return;
  }

  const agora = agoraIso();

  if (totalFatura <= 0) {
    if (idxExistente >= 0) {
      banco.lancamentos[idxExistente] = {
        ...banco.lancamentos[idxExistente],
        excluido_em: agora,
        atualizado_em: agora,
        pendente_sync: 1,
      };
    }
    return;
  }

  const contaAlvoUuid = resolverContaCartaoUuid(banco, cartao);
  const [ano, mes] = competencia.split("-").map(Number);
  const ultimoDia = new Date(ano, mes, 0).getDate();
  const diaVenc = Math.min(cartao.dia_vencimento, ultimoDia);
  const dataVenc = `${competencia}-${String(diaVenc).padStart(2, "0")}`;
  const periodo: PeriodoDespesa =
    cartao.dia_vencimento <= 15 ? "ATE_15" : "APOS_15";
  const descricao = `Fatura Cartão: ${cartao.nome}`;

  if (idxExistente >= 0) {
    banco.lancamentos[idxExistente] = {
      ...banco.lancamentos[idxExistente],
      valor: totalFatura,
      periodo,
      descricao,
      data_vencimento: dataVenc,
      conta_sync_uuid: contaAlvoUuid,
      atualizado_em: agora,
      pendente_sync: 1,
    };
  } else {
    banco.lancamentos.push({
      sync_uuid: gerarUuid(),
      grupo_id: null,
      competencia,
      tipo: "DESPESA",
      periodo,
      descricao,
      valor: totalFatura,
      status: "PENDENTE",
      frequencia: "UNICO",
      data_lancamento: agora,
      data_agendamento: null,
      data_vencimento: dataVenc,
      cartao_sync_uuid: cartaoSyncUuid,
      conta_sync_uuid: contaAlvoUuid,
      eh_transferencia: 0,
      transferencia_uuid: null,
      observacao: null,
      excluido_em: null,
      atualizado_em: agora,
      pendente_sync: 1,
    });
  }
}

export async function listarCartoes(): Promise<CartaoCredito[]> {
  const banco = await lerBanco();
  return banco.cartoes_credito
    .filter((c) => !c.excluido_em)
    .sort((a, b) => {
      if (b.ativo !== a.ativo) return b.ativo - a.ativo;
      return a.nome.localeCompare(b.nome, "pt-BR");
    });
}

export async function salvarCartao(dados: {
  sync_uuid?: string;
  nome: string;
  ultimos_4_digitos?: string | null;
  mes_validade?: number | null;
  ano_validade?: number | null;
  limite: number;
  dia_fechamento: number;
  dia_vencimento: number;
  ativo?: number;
  conta_sync_uuid?: string | null;
  usuario_id?: number | null;
  titular_nome?: string | null;
  permitirValidadeDiferente?: boolean;
}): Promise<ResultadoSalvarCartao> {
  const nome = dados.nome.trim();
  if (!nome) throw new Error("Informe o nome do cartão.");

  const ult4Digitos = String(dados.ultimos_4_digitos ?? "").replace(/\D/g, "");
  if (ult4Digitos.length > 0 && ult4Digitos.length !== 4) {
    throw new Error(
      "Informe exatamente os 4 últimos dígitos do cartão (ou deixe em branco).",
    );
  }
  const ultimos4 = ult4Digitos.length === 4 ? ult4Digitos : null;

  const temMesInformado =
    dados.mes_validade !== null && dados.mes_validade !== undefined;
  const temAnoInformado =
    dados.ano_validade !== null && dados.ano_validade !== undefined;

  const mesValidade = normalizarMesValidade(dados.mes_validade);
  const anoValidade = normalizarAnoValidade(dados.ano_validade);

  if (temMesInformado && mesValidade === null) {
    throw new Error("Mês de validade inválido (informe de 01 a 12).");
  }
  if (temAnoInformado && anoValidade === null) {
    throw new Error("Ano de validade inválido (ex: 2028).");
  }
  if ((mesValidade !== null) !== (anoValidade !== null)) {
    throw new Error(
      "Informe tanto o mês quanto o ano de validade do cartão (ou deixe ambos em branco).",
    );
  }

  const [banco, usuarioId, perfil] = await Promise.all([
    lerBanco(),
    getUsuarioSyncId(),
    getUsuarioSyncPerfil(),
  ]);

  const dup = verificarDuplicidadeCartao(
    banco.cartoes_credito,
    {
      nome,
      ultimos_4_digitos: ultimos4,
      mes_validade: mesValidade,
      ano_validade: anoValidade,
    },
    dados.sync_uuid,
  );

  if (dup.tipo === "EXATO") {
    const detFinal = dup.cartao.ultimos_4_digitos
      ? ` final ${dup.cartao.ultimos_4_digitos}`
      : "";
    const detVal = formatarValidadeCartao(
      dup.cartao.mes_validade,
      dup.cartao.ano_validade,
    );
    throw new Error(
      `Este cartão já está cadastrado (${dup.cartao.nome}${detFinal}${detVal ? `, validade ${detVal}` : ""}).`,
    );
  }

  if (
    dup.tipo === "MESMO_FINAL_VALIDADE_DIFERENTE" &&
    !dados.permitirValidadeDiferente
  ) {
    const valExist = formatarValidadeCartao(
      dup.cartao.mes_validade,
      dup.cartao.ano_validade,
    );
    const valNova = formatarValidadeCartao(mesValidade, anoValidade);
    return {
      status: "AVISO_VALIDADE_DIFERENTE",
      mensagem: `Já existe um cartão "${dup.cartao.nome}" final ${dup.cartao.ultimos_4_digitos} com validade ${valExist}. Deseja cadastrar mesmo assim com a validade ${valNova}?`,
    };
  }

  const ehAdmin = perfil === "ADMIN";
  const agora = agoraIso();
  const diaFech = Math.max(1, Math.min(31, Math.round(dados.dia_fechamento)));
  const diaVenc = Math.max(1, Math.min(31, Math.round(dados.dia_vencimento)));

  if (dados.sync_uuid) {
    const idx = banco.cartoes_credito.findIndex(
      (c) => c.sync_uuid === dados.sync_uuid && !c.excluido_em,
    );
    if (idx >= 0) {
      const anterior = banco.cartoes_credito[idx];
      if (!ehAdmin && !usuarioPodeOperar(anterior.usuario_id, usuarioId)) {
        throw new Error(
          `Acesso negado: o cartão '${anterior.nome}' é particular de ${anterior.titular_nome || "outro usuário"}.`,
        );
      }

      const novaContaUuid =
        dados.conta_sync_uuid !== undefined
          ? dados.conta_sync_uuid || null
          : (anterior.conta_sync_uuid ?? null);

      banco.cartoes_credito[idx] = {
        ...anterior,
        nome,
        ultimos_4_digitos: ultimos4,
        mes_validade: mesValidade,
        ano_validade: anoValidade,
        limite: Math.max(0, dados.limite),
        dia_fechamento: diaFech,
        dia_vencimento: diaVenc,
        ativo: dados.ativo ?? 1,
        conta_sync_uuid: novaContaUuid,
        usuario_id:
          dados.usuario_id !== undefined
            ? dados.usuario_id
            : anterior.usuario_id,
        titular_nome:
          dados.titular_nome !== undefined
            ? dados.titular_nome
            : anterior.titular_nome,
        atualizado_em: agora,
        pendente_sync: 1,
      };

      // Se mudou o banco do cartão, migra faturas ainda não pagas para o novo banco
      if ((anterior.conta_sync_uuid ?? null) !== novaContaUuid) {
        const contaAlvo = resolverContaCartaoUuid(
          banco,
          banco.cartoes_credito[idx],
        );
        for (const l of banco.lancamentos) {
          if (
            !l.excluido_em &&
            l.cartao_sync_uuid === dados.sync_uuid &&
            l.tipo === "DESPESA" &&
            l.status !== "PAGO"
          ) {
            l.conta_sync_uuid = contaAlvo;
            l.atualizado_em = agora;
            l.pendente_sync = 1;
          }
        }
      }
    }
  } else {
    banco.cartoes_credito.push({
      sync_uuid: gerarUuid(),
      nome,
      ultimos_4_digitos: ultimos4,
      mes_validade: mesValidade,
      ano_validade: anoValidade,
      limite: Math.max(0, dados.limite),
      dia_fechamento: diaFech,
      dia_vencimento: diaVenc,
      ativo: 1,
      conta_sync_uuid: dados.conta_sync_uuid || null,
      usuario_id: dados.usuario_id ?? null,
      titular_nome: dados.titular_nome ?? null,
      excluido_em: null,
      atualizado_em: agora,
      pendente_sync: 1,
    });
  }

  await salvarBanco(banco);
  return { status: "SALVO" };
}

export async function excluirCartao(syncUuid: string): Promise<void> {
  const [banco, usuarioId, perfil] = await Promise.all([
    lerBanco(),
    getUsuarioSyncId(),
    getUsuarioSyncPerfil(),
  ]);

  const item = banco.cartoes_credito.find(
    (c) => c.sync_uuid === syncUuid && !c.excluido_em,
  );
  if (!item) return;

  if (perfil !== "ADMIN" && !usuarioPodeOperar(item.usuario_id, usuarioId)) {
    throw new Error(
      `Acesso negado: o cartão '${item.nome}' é particular de ${item.titular_nome || "outro usuário"}.`,
    );
  }

  const vinculos = contarVinculosCartaoNoBanco(banco, syncUuid);
  if (vinculos.total > 0) {
    throw new Error(
      `Não é possível excluir o cartão "${item.nome}" porque há lançamentos vinculados (${descreverVinculosCartao(vinculos)}). Se não usa mais este cartão, edite-o e marque como Inativo.`,
    );
  }

  const agora = agoraIso();
  item.excluido_em = agora;
  item.ativo = 0;
  item.atualizado_em = agora;
  item.pendente_sync = 1;
  await salvarBanco(banco);

  const localUuid = await getConfig("cartao_principal_local_uuid", "");
  if (localUuid === syncUuid) {
    await setConfig("cartao_principal_local_uuid", "");
  }
}

export async function registrarCompraCartao(params: {
  cartao_sync_uuid: string;
  data_compra: string;
  descricao: string;
  valor_total: number;
  total_parcelas: number;
  tipo_valor?: TipoValorParcelado;
}): Promise<string> {
  const descricao = params.descricao.trim();
  if (!descricao) throw new Error("Informe a descrição da compra.");
  if (params.valor_total <= 0) throw new Error("Informe um valor válido.");

  const [banco, usuarioId] = await Promise.all([
    lerBanco(),
    getUsuarioSyncId(),
  ]);
  const cartao = banco.cartoes_credito.find(
    (c) =>
      c.sync_uuid === params.cartao_sync_uuid &&
      c.ativo === 1 &&
      !c.excluido_em,
  );
  if (!cartao) throw new Error("Cartão não encontrado ou inativo.");

  // Blindagem v1.5.0: impede lançar compra em cartão particular de outro usuário
  verificarPermissaoCartao(cartao, usuarioId);

  const totalParcelas = Math.max(
    1,
    Math.min(48, Math.round(params.total_parcelas)),
  );
  const tipoValor: TipoValorParcelado =
    params.tipo_valor === "VALOR_PARCELA" ? "VALOR_PARCELA" : "VALOR_TOTAL";

  const valorInformado = Math.round(params.valor_total * 100) / 100;
  let valorBase: number;
  let valorUltima: number;
  let valorTotalCompra: number;

  if (totalParcelas > 1 && tipoValor === "VALOR_PARCELA") {
    valorBase = valorInformado;
    valorUltima = valorInformado;
    valorTotalCompra = Math.round(valorInformado * totalParcelas * 100) / 100;
  } else {
    valorTotalCompra = valorInformado;
    valorBase =
      Math.floor((valorTotalCompra * 100) / totalParcelas + 1e-9) / 100;
    const somaBase = Math.round(valorBase * (totalParcelas - 1) * 100) / 100;
    valorUltima = Math.round((valorTotalCompra - somaBase) * 100) / 100;
  }

  const compInicial = calcularCompetenciaInicial(
    params.data_compra,
    cartao.dia_fechamento,
  );
  const agora = agoraIso();
  const compraUuid = gerarUuid();

  banco.compras_cartao.push({
    sync_uuid: compraUuid,
    cartao_sync_uuid: cartao.sync_uuid,
    data_compra: params.data_compra,
    descricao,
    valor_total: valorTotalCompra,
    total_parcelas: totalParcelas,
    atualizado_em: agora,
    pendente_sync: 1,
  });

  const compsAfetadas: string[] = [];
  for (let i = 1; i <= totalParcelas; i++) {
    const compParc = deslocarCompetencia(compInicial, i - 1);
    banco.parcelas_cartao.push({
      sync_uuid: gerarUuid(),
      compra_sync_uuid: compraUuid,
      cartao_sync_uuid: cartao.sync_uuid,
      competencia: compParc,
      numero_parcela: i,
      total_parcelas: totalParcelas,
      valor_parcela: i === totalParcelas ? valorUltima : valorBase,
      conciliado: 0,
      atualizado_em: agora,
      pendente_sync: 1,
    });
    compsAfetadas.push(compParc);
  }

  for (const c of compsAfetadas) {
    sincronizarFaturaNoBanco(banco, cartao.sync_uuid, c);
  }

  await salvarBanco(banco);
  return compInicial;
}

export async function alternarConciliacaoParcela(
  parcelaSyncUuid: string,
): Promise<void> {
  const [banco, usuarioId] = await Promise.all([
    lerBanco(),
    getUsuarioSyncId(),
  ]);
  const p = banco.parcelas_cartao.find(
    (item) => item.sync_uuid === parcelaSyncUuid,
  );
  if (!p) return;

  const cartao = banco.cartoes_credito.find(
    (c) => c.sync_uuid === p.cartao_sync_uuid,
  );
  verificarPermissaoCartao(cartao, usuarioId);

  p.conciliado = p.conciliado === 1 ? 0 : 1;
  p.atualizado_em = agoraIso();
  p.pendente_sync = 1;
  await salvarBanco(banco);
}

export async function estornarCompraCartao(
  compraSyncUuid: string,
  compAtual: string,
): Promise<void> {
  const [banco, usuarioId] = await Promise.all([
    lerBanco(),
    getUsuarioSyncId(),
  ]);
  const compra = banco.compras_cartao.find(
    (c) => c.sync_uuid === compraSyncUuid,
  );
  if (!compra || compra.valor_total <= 0) return;

  const cartao = banco.cartoes_credito.find(
    (c) => c.sync_uuid === compra.cartao_sync_uuid,
  );
  verificarPermissaoCartao(cartao, usuarioId);

  const parcelasAlvo = banco.parcelas_cartao
    .filter(
      (p) =>
        p.compra_sync_uuid === compraSyncUuid &&
        p.competencia >= compAtual &&
        p.valor_parcela > 0,
    )
    .sort((a, b) => a.competencia.localeCompare(b.competencia));

  if (parcelasAlvo.length === 0) return;

  const somaEstorno =
    Math.round(
      parcelasAlvo.reduce((acc, p) => acc + p.valor_parcela, 0) * 100,
    ) / 100;
  const agora = agoraIso();
  const estornoCompraUuid = gerarUuid();

  banco.compras_cartao.push({
    sync_uuid: estornoCompraUuid,
    cartao_sync_uuid: compra.cartao_sync_uuid,
    data_compra: agora.slice(0, 10),
    descricao: `ESTORNO: ${compra.descricao}`,
    valor_total: -Math.abs(somaEstorno),
    total_parcelas: parcelasAlvo.length,
    atualizado_em: agora,
    pendente_sync: 1,
  });

  const compsAfetadas = new Set<string>();
  for (const p of parcelasAlvo) {
    banco.parcelas_cartao.push({
      sync_uuid: gerarUuid(),
      compra_sync_uuid: estornoCompraUuid,
      cartao_sync_uuid: compra.cartao_sync_uuid,
      competencia: p.competencia,
      numero_parcela: p.numero_parcela,
      total_parcelas: p.total_parcelas,
      valor_parcela: -Math.abs(p.valor_parcela),
      conciliado: 0,
      atualizado_em: agora,
      pendente_sync: 1,
    });
    compsAfetadas.add(p.competencia);
  }

  for (const c of compsAfetadas) {
    sincronizarFaturaNoBanco(banco, compra.cartao_sync_uuid, c);
  }

  await salvarBanco(banco);
}
