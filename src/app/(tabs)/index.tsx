// src/app/(tabs)/index.tsx

import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { CampoDataBr } from "../../components/CampoDataBr";
import { getUsuarioSyncPerfil } from "../../database/db";
import {
  competenciaHoje,
  dataLimiteFechamentoBr,
  deslocarCompetencia,
  hojeIso,
  mesEstaFechado,
  tituloCompetencia,
  verificarDataNaoUtil,
} from "../../services/calendarioHelper";
import { TipoValorParcelado } from "../../services/cartaoService";
import {
  alterarStatusLancamento,
  DadosMes,
  editarLancamento,
  estornarLancamento,
  excluirLancamento,
  getDadosMes,
  getOcultarEstornados,
  identificarLancamentosEstornados,
  LancamentoDetalhado,
  podeEditarOuExcluirLancamento,
  salvarLancamento,
  setOcultarEstornados,
  transferirEntreBancos,
} from "../../services/financeiroService";
import {
  brParaIso,
  formatarMoedaEntrada,
  gerarPreviaParcelas,
  isoParaBr,
  numeroParaMoedaInput,
  parseMoedaInput,
} from "../../utils/mascaras";
import { webTooltip } from "../../utils/tooltip";
import { avisar, brl } from "../../utils/ui";

function formatarDataCurta(iso: string | null): string {
  if (!iso || iso.length < 10) return "";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y.slice(2)}`;
}

const COR_BADGE: Record<string, { bg: string; fg: string }> = {
  PAGO: { bg: "#198754", fg: "#fff" },
  AGENDADO: { bg: "#ffc107", fg: "#111827" },
  PENDENTE: { bg: "#6c757d", fg: "#fff" },
};

export default function TelaResumo() {
  const router = useRouter();
  const [comp, setComp] = useState(competenciaHoje());
  const [dados, setDados] = useState<DadosMes | null>(null);
  const [perfilSync, setPerfilSync] = useState("");
  const [ocultarEstornados, setOcultarEstornadosState] = useState(false);

  // Modal Novo Lançamento
  const [modalNovo, setModalNovo] = useState(false);
  const [contaLancUuid, setContaLancUuid] = useState("");
  const [tipo, setTipo] = useState<"DESPESA" | "RECEITA" | "APLICACAO">(
    "DESPESA",
  );
  const [descricao, setDescricao] = useState("");
  const [valorTxt, setValorTxt] = useState("");
  const [status, setStatus] = useState<"PENDENTE" | "AGENDADO" | "PAGO">(
    "PENDENTE",
  );
  const [dataVenc, setDataVenc] = useState("");
  const [dataAgend, setDataAgend] = useState("");
  const [frequencia, setFrequencia] = useState<
    "UNICO" | "PARCELADO" | "INDETERMINADO"
  >("UNICO");
  const [qtdMeses, setQtdMeses] = useState("2");
  const [tipoValorLanc, setTipoValorLanc] =
    useState<TipoValorParcelado>("VALOR_PARCELA");

  // Modal Editar Lançamento
  const [itemEdicao, setItemEdicao] = useState<LancamentoDetalhado | null>(
    null,
  );
  const [edTipo, setEdTipo] = useState<"DESPESA" | "RECEITA" | "APLICACAO">(
    "DESPESA",
  );
  const [edDescricao, setEdDescricao] = useState("");
  const [edValorTxt, setEdValorTxt] = useState("");
  const [edStatus, setEdStatus] = useState<"PENDENTE" | "AGENDADO" | "PAGO">(
    "PENDENTE",
  );
  const [edDataVenc, setEdDataVenc] = useState("");
  const [edDataAgend, setEdDataAgend] = useState("");
  const [edObs, setEdObs] = useState("");
  const [escopoEdicao, setEscopoEdicao] = useState<"UNICO" | "FUTUROS">(
    "UNICO",
  );

  // Modal Excluir Lançamento
  const [itemExclusao, setItemExclusao] = useState<LancamentoDetalhado | null>(
    null,
  );
  const [escopoExclusao, setEscopoExclusao] = useState<"UNICO" | "FUTUROS">(
    "UNICO",
  );

  // Modal Transferência entre Bancos
  const [modalTransf, setModalTransf] = useState(false);
  const [trOrigemUuid, setTrOrigemUuid] = useState("");
  const [trDestinoUuid, setTrDestinoUuid] = useState("");
  const [trValorTxt, setTrValorTxt] = useState("");
  const [trDataTxt, setTrDataTxt] = useState(isoParaBr(hojeIso()));
  const [trObs, setTrObs] = useState("");

  // Modal Alterar Status
  const [itemStatus, setItemStatus] = useState<LancamentoDetalhado | null>(
    null,
  );
  const [stStatus, setStStatus] = useState<"PENDENTE" | "AGENDADO" | "PAGO">(
    "PENDENTE",
  );
  const [stAgend, setStAgend] = useState("");
  const [stVenc, setStVenc] = useState("");

  // Modal Estorno
  const [itemEstorno, setItemEstorno] = useState<LancamentoDetalhado | null>(
    null,
  );
  const [escopoEstorno, setEscopoEstorno] = useState<"UNICO" | "FUTUROS">(
    "UNICO",
  );

  const fechado = mesEstaFechado(comp);
  const podeEscrever = perfilSync !== "VISUALIZADOR";
  const podeEditar = !fechado && podeEscrever;

  const carregar = useCallback(async () => {
    const [res, prefOcultar, perfil] = await Promise.all([
      getDadosMes(comp),
      getOcultarEstornados(),
      getUsuarioSyncPerfil(),
    ]);
    setDados(res);
    setOcultarEstornadosState(prefOcultar);
    setPerfilSync(perfil);
  }, [comp]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  const contasOperaveis = useMemo(
    () => (dados?.resumoBancos.todasContas ?? []).filter((c) => c.pode_operar),
    [dados?.resumoBancos.todasContas],
  );

  async function handleAlternarOcultarEstornados(valor: boolean) {
    setOcultarEstornadosState(valor);
    await setOcultarEstornados(valor);
  }

  function abrirNovoLancamento() {
    const contaInicial = dados?.contaPadrao?.pode_operar
      ? dados.contaPadrao.sync_uuid
      : (contasOperaveis[0]?.sync_uuid ?? "");
    setContaLancUuid(contaInicial);
    setTipo("DESPESA");
    setDescricao("");
    setValorTxt("");
    setStatus("PENDENTE");
    setDataVenc("");
    setDataAgend("");
    setFrequencia("UNICO");
    setQtdMeses("2");
    setTipoValorLanc("VALOR_PARCELA");
    setModalNovo(true);
  }

  function abrirModalEdicao(item: LancamentoDetalhado) {
    if (!podeEditar || !item.pode_operar) return;
    setItemEdicao(item);
    setEdTipo(item.tipo);
    setEdDescricao(item.descricao);
    setEdValorTxt(numeroParaMoedaInput(item.valor, false));
    setEdStatus(item.status);
    setEdDataVenc(isoParaBr(item.data_vencimento));
    setEdDataAgend(isoParaBr(item.data_agendamento));
    setEdObs(item.observacao ?? "");
    setEscopoEdicao("UNICO");
  }

  async function handleSalvarEdicao() {
    if (!itemEdicao) return;
    try {
      const valor = parseMoedaInput(edValorTxt, false);
      const vencIso = edDataVenc.trim() ? brParaIso(edDataVenc) : null;
      const agendIso = edDataAgend.trim() ? brParaIso(edDataAgend) : null;

      if (edDataVenc.trim() && !vencIso) {
        avisar("Data inválida", "Informe o vencimento no formato dd/mm/aaaa.");
        return;
      }
      if (edDataAgend.trim() && !agendIso) {
        avisar("Data inválida", "Informe o agendamento no formato dd/mm/aaaa.");
        return;
      }

      const qtd = await editarLancamento({
        sync_uuid: itemEdicao.sync_uuid,
        escopo: escopoEdicao,
        tipo: edTipo,
        descricao: edDescricao,
        valor,
        status: edStatus,
        data_agendamento: agendIso,
        data_vencimento: vencIso,
        observacao: edObs,
      });
      setItemEdicao(null);
      await carregar();
      if (qtd > 1) {
        avisar("Atualizado", `${qtd} lançamentos atualizados com sucesso.`);
      }
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível atualizar o lançamento.");
    }
  }

  function abrirModalExclusao(item: LancamentoDetalhado) {
    if (!podeEditar || !item.pode_operar) return;
    setItemExclusao(item);
    setEscopoExclusao("UNICO");
  }

  async function handleConfirmarExclusao() {
    if (!itemExclusao) return;
    try {
      const qtd = await excluirLancamento(
        itemExclusao.sync_uuid,
        escopoExclusao,
      );
      setItemExclusao(null);
      await carregar();
      if (qtd > 1) {
        avisar("Excluído", `${qtd} lançamentos excluídos com sucesso.`);
      }
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível excluir o lançamento.");
    }
  }

  function abrirModalTransferencia() {
    const contas = dados?.resumoBancos.todasContas ?? [];
    if (contas.length < 2 || contasOperaveis.length === 0) {
      avisar(
        "Bancos",
        "É necessário possuir ao menos 1 banco operável e 2 bancos ativos para transferir.",
      );
      return;
    }
    const orig = dados?.contaPadrao?.pode_operar
      ? dados.contaPadrao.sync_uuid
      : contasOperaveis[0].sync_uuid;
    const dest =
      contas.find((c) => c.sync_uuid !== orig)?.sync_uuid ??
      contas[0].sync_uuid;
    setTrOrigemUuid(orig);
    setTrDestinoUuid(dest);
    setTrValorTxt("");
    setTrDataTxt(isoParaBr(hojeIso()));
    setTrObs("");
    setModalTransf(true);
  }

  async function handleConfirmarTransferencia() {
    try {
      const valor = parseMoedaInput(trValorTxt);
      const dataIso = brParaIso(trDataTxt);
      if (!dataIso) {
        avisar(
          "Data inválida",
          "Informe uma data válida no formato dd/mm/aaaa.",
        );
        return;
      }
      await transferirEntreBancos({
        conta_origem_uuid: trOrigemUuid,
        conta_destino_uuid: trDestinoUuid,
        valor,
        data_transferencia: dataIso,
        observacao: trObs,
      });
      setModalTransf(false);
      await carregar();
      avisar("Sucesso", "Transferência registrada entre os dois bancos.");
    } catch (e: any) {
      avisar(
        "Erro",
        e?.message || "Não foi possível realizar a transferência.",
      );
    }
  }

  async function handleSalvarNovo() {
    try {
      const valor = parseMoedaInput(valorTxt);
      const vencIso = dataVenc.trim() ? brParaIso(dataVenc) : null;
      const agendIso = dataAgend.trim() ? brParaIso(dataAgend) : null;

      if (dataVenc.trim() && !vencIso) {
        avisar("Data inválida", "Informe o vencimento no formato dd/mm/aaaa.");
        return;
      }
      if (dataAgend.trim() && !agendIso) {
        avisar("Data inválida", "Informe o agendamento no formato dd/mm/aaaa.");
        return;
      }

      await salvarLancamento({
        competencia: comp,
        tipo,
        descricao,
        valor,
        status,
        frequencia,
        qtd_meses: Number(qtdMeses) || 2,
        tipo_valor: tipoValorLanc,
        data_agendamento: agendIso,
        data_vencimento: vencIso,
        conta_sync_uuid: contaLancUuid || dados?.contaPadrao?.sync_uuid || null,
      });
      setModalNovo(false);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar.");
    }
  }

  function abrirModalStatus(item: LancamentoDetalhado) {
    if (!podeEditar || !item.pode_operar || item.eh_transferencia === 1) return;
    setItemStatus(item);
    setStStatus(item.status);
    setStAgend(isoParaBr(item.data_agendamento));
    setStVenc(isoParaBr(item.data_vencimento));
  }

  async function handleSalvarStatus() {
    if (!itemStatus) return;
    try {
      const agendIso = stAgend.trim() ? brParaIso(stAgend) : null;
      const vencIso = stVenc.trim() ? brParaIso(stVenc) : null;
      if (stAgend.trim() && !agendIso) {
        avisar("Data inválida", "Data de agendamento inválida (dd/mm/aaaa).");
        return;
      }
      if (stVenc.trim() && !vencIso) {
        avisar("Data inválida", "Data de vencimento inválida (dd/mm/aaaa).");
        return;
      }
      await alterarStatusLancamento({
        sync_uuid: itemStatus.sync_uuid,
        status: stStatus,
        data_agendamento: agendIso,
        data_vencimento: vencIso,
      });
      setItemStatus(null);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível atualizar.");
    }
  }

  function abrirModalEstorno(item: LancamentoDetalhado) {
    if (!podeEditar || !item.pode_operar) return;
    setItemEstorno(item);
    setEscopoEstorno("UNICO");
  }

  async function handleConfirmarEstorno() {
    if (!itemEstorno) return;
    try {
      await estornarLancamento(itemEstorno.sync_uuid, escopoEstorno);
      setItemEstorno(null);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível estornar.");
    }
  }

  const idsEstornados = useMemo(
    () => identificarLancamentosEstornados(dados?.lancamentos ?? []),
    [dados?.lancamentos],
  );

  const previaNovoLanc = useMemo(() => {
    if (frequencia !== "PARCELADO") return "";
    const val = parseMoedaInput(valorTxt);
    const qtd = Math.max(2, parseInt(qtdMeses || "2", 10) || 2);
    return gerarPreviaParcelas(val, qtd, tipoValorLanc);
  }, [frequencia, valorTxt, qtdMeses, tipoValorLanc]);

  function renderLinhaLancamento(l: LancamentoDetalhado) {
    const ehEstorno = l.valor < 0;
    const jaEstornado = !ehEstorno && idsEstornados.has(l.sync_uuid);
    const envolvidoEstorno = ehEstorno || jaEstornado;

    if (ocultarEstornados && envolvidoEstorno) {
      return null;
    }

    const itemPodeOperar = podeEditar && l.pode_operar;
    const podeEditarExcluir =
      itemPodeOperar && podeEditarOuExcluirLancamento(l, idsEstornados);
    const donoBloqueado =
      l.conta_titular_nome || l.cartao_titular_nome || "outro usuário";
    const cor = COR_BADGE[l.status] ?? COR_BADGE.PENDENTE;
    const avisoVenc =
      !envolvidoEstorno && l.status !== "PAGO"
        ? verificarDataNaoUtil(l.data_vencimento)
        : null;
    const avisoAgend =
      !envolvidoEstorno && l.status === "AGENDADO"
        ? verificarDataNaoUtil(l.data_agendamento)
        : null;

    const estiloLinha = envolvidoEstorno
      ? styles.rowEstorno
      : l.status === "PAGO"
        ? styles.rowPago
        : l.status === "AGENDADO"
          ? styles.rowAgendado
          : null;

    const partesMeta: string[] = [];
    if (l.conta_nome) {
      partesMeta.push(
        `Banco: ${l.conta_nome}${l.conta_titular_nome ? ` (${l.conta_titular_nome})` : ""}`,
      );
    }
    if (l.data_vencimento) {
      partesMeta.push(`Venc: ${formatarDataCurta(l.data_vencimento)}`);
    }
    if (l.data_agendamento) {
      partesMeta.push(`Agend: ${formatarDataCurta(l.data_agendamento)}`);
    }

    return (
      <View key={l.sync_uuid} style={[styles.rowItem, estiloLinha]}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <View style={styles.descLinha}>
            <Text
              style={[styles.itemDesc, envolvidoEstorno && styles.textoEstorno]}
            >
              {l.descricao}
            </Text>
            {jaEstornado ? (
              <View
                style={styles.badgeEstornado}
                {...webTooltip("Lançamento já estornado neste mês")}
              >
                <Text style={styles.badgeEstornadoText}>Estornado</Text>
              </View>
            ) : null}
          </View>

          {partesMeta.length > 0 ? (
            <Text
              style={[styles.metaText, envolvidoEstorno && styles.metaEstorno]}
            >
              {partesMeta.join(" • ")}
            </Text>
          ) : null}

          {avisoVenc ? (
            <View
              {...webTooltip(
                `${avisoVenc.motivo} — escolha o dia útil anterior (${avisoVenc.dia_util_anterior}) ou posterior (${avisoVenc.dia_util_posterior})`,
              )}
            >
              <Text style={styles.alertaInline}>
                ⚠ {avisoVenc.motivo} ({avisoVenc.dia_util_curto} ou{" "}
                {avisoVenc.dia_util_post_curto})
              </Text>
            </View>
          ) : null}
          {avisoAgend ? (
            <View
              {...webTooltip(
                `Agendamento em ${avisoAgend.motivo} — escolha o dia útil anterior (${avisoAgend.dia_util_anterior}) ou posterior (${avisoAgend.dia_util_posterior})`,
              )}
            >
              <Text style={styles.alertaInline}>
                ⚠ Agend. em {avisoAgend.motivo} ({avisoAgend.dia_util_curto} ou{" "}
                {avisoAgend.dia_util_post_curto})
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.rowRight}>
          <Text
            style={[styles.itemValor, envolvidoEstorno && styles.textoEstorno]}
          >
            {brl(l.valor)}
          </Text>
          <View style={styles.acoesRow}>
            <Pressable
              style={[styles.badge, { backgroundColor: cor.bg }]}
              onPress={() => abrirModalStatus(l)}
              disabled={!itemPodeOperar || envolvidoEstorno}
              {...webTooltip(
                itemPodeOperar && !envolvidoEstorno
                  ? "Clique para alterar status ou datas (Pendente / Agendado / Pago)"
                  : undefined,
              )}
            >
              <Text style={[styles.badgeText, { color: cor.fg }]}>
                {l.status}
              </Text>
            </Pressable>

            {podeEditarExcluir ? (
              <>
                <Pressable
                  style={styles.btnEditar}
                  onPress={() => abrirModalEdicao(l)}
                  accessibilityLabel="Editar lançamento"
                  {...webTooltip("Editar lançamento")}
                >
                  <Text style={styles.btnEditarText}>✎ Editar</Text>
                </Pressable>
                <Pressable
                  style={styles.btnExcluir}
                  onPress={() => abrirModalExclusao(l)}
                  accessibilityLabel="Excluir lançamento"
                  {...webTooltip("Excluir lançamento")}
                >
                  <Text style={styles.btnExcluirText}>✕ Excluir</Text>
                </Pressable>
              </>
            ) : itemPodeOperar && !envolvidoEstorno ? (
              <Pressable
                style={styles.btnEstorno}
                onPress={() => abrirModalEstorno(l)}
                accessibilityLabel="Estornar lançamento"
                {...webTooltip(
                  "Estornar lançamento (gera lançamento negativo)",
                )}
              >
                <Text style={styles.btnEstornoText}>↩ Estornar</Text>
              </Pressable>
            ) : podeEditar && !l.pode_operar && !envolvidoEstorno ? (
              <View
                style={styles.badgeBloqueado}
                {...webTooltip(
                  `Particular de ${donoBloqueado} — somente visualização`,
                )}
              >
                <Text style={styles.badgeBloqueadoText}>
                  🔒 {donoBloqueado}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    );
  }

  const nomePadrao = dados?.contaPadrao?.nome ?? "Principal";
  const resumoPadrao = dados?.resumoContaPadrao;
  const despP1 =
    dados?.lancamentos.filter(
      (l) => l.tipo === "DESPESA" && l.periodo === "ATE_15",
    ) ?? [];
  const despP2 =
    dados?.lancamentos.filter(
      (l) => l.tipo === "DESPESA" && l.periodo !== "ATE_15",
    ) ?? [];
  const receitas = dados?.lancamentos.filter((l) => l.tipo === "RECEITA") ?? [];
  const transferencias = dados?.transferencias ?? [];

  const transfEstornadas = new Set(
    transferencias
      .filter((t) => t.valor < 0 && t.transferencia_uuid)
      .map((t) => t.transferencia_uuid as string),
  );

  return (
    <View style={styles.screen}>
      {/* Barra de navegação de mês */}
      <View style={styles.navBar}>
        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, -1))}
          {...webTooltip("Mês anterior")}
        >
          <Text style={styles.navBtnText}>«</Text>
        </Pressable>

        <View style={styles.navCenter}>
          <Text style={styles.navTitle}>{tituloCompetencia(comp)}</Text>
          <View style={styles.navSubRow}>
            <View style={styles.badgePadraoTopo}>
              <Text style={styles.badgePadraoTopoText}>
                🏦 Seu padrão: {nomePadrao}
              </Text>
            </View>
            {comp !== competenciaHoje() ? (
              <Pressable
                onPress={() => setComp(competenciaHoje())}
                {...webTooltip("Voltar para o mês atual")}
              >
                <Text style={styles.hojeLink}>Hoje</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, 1))}
          {...webTooltip("Próximo mês")}
        >
          <Text style={styles.navBtnText}>»</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Ação principal + switch ocultar estornados */}
        <View style={styles.topActionRow}>
          {fechado ? (
            <View style={styles.badgeFechado}>
              <Text style={styles.badgeFechadoText}>
                Mês Fechado (após {dataLimiteFechamentoBr(comp)})
              </Text>
            </View>
          ) : !podeEscrever ? (
            <View style={styles.badgeSomenteLeitura}>
              <Text style={styles.badgeSomenteLeituraText}>
                Somente Leitura (Visualizador)
              </Text>
            </View>
          ) : contasOperaveis.length > 0 ? (
            <Pressable
              style={styles.btnNovo}
              onPress={abrirNovoLancamento}
              {...webTooltip("Incluir nova despesa, receita ou aplicação")}
            >
              <Text style={styles.btnNovoText}>+ Novo Lançamento</Text>
            </Pressable>
          ) : null}

          <View
            style={styles.filtroEstornoRow}
            {...webTooltip(
              "Esconde visualmente os lançamentos estornados e seus estornos negativos sem alterar os saldos",
            )}
          >
            <Text style={styles.filtroEstornoLabel}>Ocultar estornados</Text>
            <Switch
              value={ocultarEstornados}
              onValueChange={handleAlternarOcultarEstornados}
              trackColor={{ false: "#cbd5e1", true: "#86efac" }}
              thumbColor={ocultarEstornados ? "#198754" : "#f8fafc"}
            />
          </View>
        </View>

        {/* Alertas de fim de semana / feriado */}
        {dados && dados.alertasDiaNaoUtil.length > 0 ? (
          <View style={styles.alertaBox}>
            <Text style={styles.alertaTitulo}>
              ⚠ Atenção: data em fim de semana ou feriado — escolha o dia útil
              anterior ou posterior conforme o tipo de conta:
            </Text>
            {dados.alertasDiaNaoUtil.map((al, i) => (
              <Text key={i} style={styles.alertaItem}>
                • {al.descricao} ({al.campo} em {al.aviso.data_br} —{" "}
                {al.aviso.motivo}) → útil ant.: {al.aviso.dia_util_anterior} ou
                post.: {al.aviso.dia_util_posterior}
              </Text>
            ))}
          </View>
        ) : null}

        {dados && resumoPadrao ? (
          <>
            {/* Resumo do Mês (exclusivamente do Banco Padrão do usuário) */}
            <View style={styles.card}>
              <View style={[styles.cardHeader, { backgroundColor: "#1f2937" }]}>
                <Text style={styles.cardHeaderWhite}>
                  Resumo do Mês ({nomePadrao})
                </Text>
              </View>
              <View style={styles.cardBody}>
                <View style={styles.resumoRowDestaque}>
                  <Text style={styles.bold}>Saldo Mês Anterior</Text>
                  <Text
                    style={[
                      styles.bold,
                      resumoPadrao.saldo_anterior < 0 ? styles.neg : styles.pos,
                    ]}
                  >
                    {brl(resumoPadrao.saldo_anterior)}
                  </Text>
                </View>

                <View style={styles.resumoRow}>
                  <Text style={styles.bold}>Receitas (Total)</Text>
                  <Text style={[styles.bold, styles.pos]}>
                    {brl(resumoPadrao.rec_total)}
                  </Text>
                </View>
                <Text style={styles.subResumo}>
                  Pagas: {brl(resumoPadrao.rec_pago)} • Agend:{" "}
                  {brl(resumoPadrao.rec_agendado)} • Pend:{" "}
                  {brl(resumoPadrao.rec_pendente)}
                </Text>

                <View style={[styles.resumoRow, { marginTop: 6 }]}>
                  <Text style={styles.bold}>Despesas (Total)</Text>
                  <Text style={[styles.bold, styles.neg]}>
                    {brl(resumoPadrao.desp_total)}
                  </Text>
                </View>
                <Text style={styles.subResumo}>
                  Pagas (c/ Diários): {brl(resumoPadrao.desp_pago)} • Agend:{" "}
                  {brl(resumoPadrao.desp_agendado)} • Pend:{" "}
                  {brl(resumoPadrao.desp_pendente)}
                </Text>

                {Math.abs(resumoPadrao.transf_liquido) > 0.001 ? (
                  <View style={[styles.resumoRow, { marginTop: 6 }]}>
                    <Text style={[styles.bold, { color: "#0d6efd" }]}>
                      Transferências (Líq.)
                    </Text>
                    <Text
                      style={[
                        styles.bold,
                        resumoPadrao.transf_liquido < 0
                          ? styles.neg
                          : styles.pos,
                      ]}
                    >
                      {resumoPadrao.transf_liquido >= 0 ? "+" : "-"}
                      {brl(Math.abs(resumoPadrao.transf_liquido))}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.divider} />
                <View style={styles.resumoRow}>
                  <Text style={styles.bold}>Total Geral (Projetado)</Text>
                  <Text
                    style={[
                      styles.bold,
                      resumoPadrao.total_geral_projetado < 0
                        ? styles.neg
                        : styles.pos,
                    ]}
                  >
                    {brl(resumoPadrao.total_geral_projetado)}
                  </Text>
                </View>
                <View style={[styles.resumoRow, styles.saldoRealBox]}>
                  <Text style={styles.bold}>Saldo Real (PG)</Text>
                  <Text
                    style={[
                      styles.bold,
                      resumoPadrao.saldo_real < 0 ? styles.neg : styles.pos,
                    ]}
                  >
                    {brl(resumoPadrao.saldo_real)}
                  </Text>
                </View>
              </View>
            </View>

            {/* Cheque Especial (Banco Padrão) */}
            <View
              style={[
                styles.card,
                {
                  borderColor: dados.chequeEspecial.usando
                    ? "#dc3545"
                    : "#198754",
                },
              ]}
            >
              <View
                style={[
                  styles.cardHeader,
                  {
                    backgroundColor: dados.chequeEspecial.usando
                      ? "#dc3545"
                      : "#198754",
                  },
                ]}
              >
                <Text style={styles.cardHeaderWhite}>
                  Cheque Especial ({nomePadrao})
                </Text>
              </View>
              <View style={styles.cardBody}>
                <View style={styles.resumoRow}>
                  <Text style={styles.muted}>Limite total</Text>
                  <Text style={styles.bold}>
                    {brl(dados.chequeEspecial.limite)}
                  </Text>
                </View>
                <View style={styles.resumoRow}>
                  <Text
                    style={
                      dados.chequeEspecial.usando ? styles.neg : styles.pos
                    }
                  >
                    Em uso
                  </Text>
                  <Text
                    style={[
                      styles.bold,
                      dados.chequeEspecial.usando ? styles.neg : styles.pos,
                    ]}
                  >
                    {brl(dados.chequeEspecial.valorUsado)}
                  </Text>
                </View>
                <View style={styles.resumoRow}>
                  <Text style={styles.muted}>Ainda disponível</Text>
                  <Text style={styles.bold}>
                    {brl(dados.chequeEspecial.disponivel)}
                  </Text>
                </View>
                {dados.chequeEspecial.excedido > 0 ? (
                  <View style={styles.excedidoBox}>
                    <Text style={styles.excedidoText}>
                      Limite excedido em {brl(dados.chequeEspecial.excedido)}!
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            {/* Card: Saldo Soma dos Bancos (Consolidado de TODOS os bancos) */}
            <View style={[styles.card, { borderColor: "#0d6efd" }]}>
              <View style={[styles.cardHeader, styles.bancosHeader]}>
                <Text style={styles.cardHeaderWhite}>
                  Saldo Soma dos Bancos
                </Text>
                {podeEditar &&
                contasOperaveis.length > 0 &&
                dados.resumoBancos.todasContas.length >= 2 ? (
                  <Pressable
                    style={styles.btnTransferirHeader}
                    onPress={abrirModalTransferencia}
                    {...webTooltip("Registrar transferência entre dois bancos")}
                  >
                    <Text style={styles.btnTransferirHeaderText}>
                      ⇄ Transferir
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={styles.cardBody}>
                <View style={styles.consolidadoRow}>
                  <Text style={styles.mutedBold}>Consolidado (PG):</Text>
                  <Text
                    style={[
                      styles.consolidadoValor,
                      dados.resumoBancos.somaTotal < 0
                        ? styles.neg
                        : { color: "#0d6efd" },
                    ]}
                  >
                    {brl(dados.resumoBancos.somaTotal)}
                  </Text>
                </View>

                {dados.resumoBancos.contaPadrao ? (
                  <>
                    <Text style={styles.bancosSubLabel}>
                      Seu banco padrão (toque para extrato):
                    </Text>
                    <Pressable
                      style={styles.bancoPadraoBox}
                      onPress={() =>
                        router.push({
                          pathname: "/conta-extrato" as any,
                          params: {
                            conta_uuid:
                              dados.resumoBancos.contaPadrao!.sync_uuid,
                            comp,
                          },
                        })
                      }
                      {...webTooltip(
                        `Abrir extrato de ${dados.resumoBancos.contaPadrao.nome}`,
                      )}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          flexWrap: "wrap",
                          flex: 1,
                        }}
                      >
                        <Text style={styles.bold}>
                          {dados.resumoBancos.contaPadrao.nome}
                        </Text>
                        <View style={styles.badgePadrao}>
                          <Text style={styles.badgePadraoText}>Seu padrão</Text>
                        </View>
                      </View>
                      <Text
                        style={[
                          styles.bold,
                          dados.resumoBancos.contaPadrao.saldo_atual < 0
                            ? styles.neg
                            : dados.resumoBancos.contaPadrao.saldo_atual > 0
                              ? styles.pos
                              : styles.muted,
                        ]}
                      >
                        {brl(dados.resumoBancos.contaPadrao.saldo_atual)}
                      </Text>
                    </Pressable>
                  </>
                ) : null}

                {dados.resumoBancos.contasSecundarias.length > 0 ? (
                  <>
                    <Text style={styles.bancosSubLabel}>
                      Demais bancos (toque para extrato):
                    </Text>
                    <View style={{ gap: 6 }}>
                      {dados.resumoBancos.contasSecundarias.map((bSec) => (
                        <Pressable
                          key={bSec.sync_uuid}
                          style={styles.bancoSecBtn}
                          onPress={() =>
                            router.push({
                              pathname: "/conta-extrato" as any,
                              params: { conta_uuid: bSec.sync_uuid, comp },
                            })
                          }
                          {...webTooltip(
                            `Abrir extrato e lançamentos de ${bSec.nome}`,
                          )}
                        >
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              flexWrap: "wrap",
                              gap: 5,
                              flex: 1,
                              paddingRight: 8,
                            }}
                          >
                            <Text style={styles.bancoSecNome}>{bSec.nome}</Text>
                            {!bSec.pode_operar ? (
                              <View style={styles.badgeBloqueado}>
                                <Text style={styles.badgeBloqueadoText}>
                                  🔒 {bSec.titular_nome || "Particular"}
                                </Text>
                              </View>
                            ) : bSec.titular_nome ? (
                              <View style={styles.badgeTitular}>
                                <Text style={styles.badgeTitularText}>
                                  {bSec.titular_nome}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          <Text
                            style={[
                              styles.bold,
                              bSec.saldo_atual < 0
                                ? styles.neg
                                : bSec.saldo_atual > 0
                                  ? styles.pos
                                  : styles.muted,
                            ]}
                          >
                            {brl(bSec.saldo_atual)}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                ) : (
                  <Text style={styles.emptyText}>
                    Nenhum banco secundário ativo.
                  </Text>
                )}
              </View>
            </View>

            {/* 1ª Parte */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardHeaderText}>
                  A pagar na 1ª quinzena (1ª parte)
                </Text>
              </View>
              {despP1.length === 0 ? (
                <Text style={styles.emptyText}>
                  Nenhum lançamento na 1ª quinzena.
                </Text>
              ) : (
                despP1.map(renderLinhaLancamento)
              )}
              <View style={styles.subtotalRow}>
                <Text style={styles.bold}>Sub-Total (1ª parte)</Text>
                <Text style={styles.bold}>{brl(dados.totais.despesa_p1)}</Text>
              </View>
            </View>

            {/* 2ª Parte */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardHeaderText}>
                  A pagar na 2ª quinzena (2ª parte)
                </Text>
              </View>
              {despP2.map(renderLinhaLancamento)}
              <Pressable
                style={[styles.rowItem, styles.rowPago]}
                onPress={() => router.push("/(tabs)/diarias")}
                {...webTooltip("Abrir lista e lançamento de gastos diários")}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemDesc}>
                    Gastos Diversos (Diários — Todos os Bancos)
                  </Text>
                  <Text style={styles.metaText}>Toque para ver ou lançar</Text>
                </View>
                <View style={styles.rowRight}>
                  <Text style={styles.itemValor}>
                    {brl(dados.totais.gastos_diversos)}
                  </Text>
                  <View style={[styles.badge, { backgroundColor: "#198754" }]}>
                    <Text style={[styles.badgeText, { color: "#fff" }]}>
                      PAGO
                    </Text>
                  </View>
                </View>
              </Pressable>
              <View style={styles.subtotalRow}>
                <Text style={styles.bold}>Sub-Total (2ª parte)</Text>
                <Text style={styles.bold}>{brl(dados.totais.despesa_p2)}</Text>
              </View>
            </View>

            {/* Receitas */}
            <View style={styles.card}>
              <View style={[styles.cardHeader, { backgroundColor: "#198754" }]}>
                <Text style={styles.cardHeaderWhite}>Receitas</Text>
              </View>
              {receitas.length === 0 ? (
                <Text style={styles.emptyText}>Nenhuma receita lançada.</Text>
              ) : (
                receitas.map(renderLinhaLancamento)
              )}
              <View style={styles.subtotalRow}>
                <Text style={styles.bold}>Total Receitas</Text>
                <Text style={[styles.bold, styles.pos]}>
                  {brl(dados.totais.receita_prevista)}
                </Text>
              </View>
            </View>

            {/* Transferências do Mês (Consolidado) */}
            {transferencias.length > 0 ? (
              <View style={[styles.card, { borderColor: "#9ec5fe" }]}>
                <View
                  style={[styles.cardHeader, { backgroundColor: "#cfe2ff" }]}
                >
                  <Text style={[styles.cardHeaderText, { color: "#052c65" }]}>
                    ⇄ Transferências do Mês (Consolidado)
                  </Text>
                </View>
                {transferencias.map((t) => {
                  const ehEstorno = t.valor < 0;
                  const jaEstornada =
                    !ehEstorno &&
                    !!t.transferencia_uuid &&
                    transfEstornadas.has(t.transferencia_uuid);
                  const envolvidoEstorno = ehEstorno || jaEstornada;
                  if (ocultarEstornados && envolvidoEstorno) {
                    return null;
                  }
                  const valSigned = t.tipo === "RECEITA" ? t.valor : -t.valor;
                  const itemPodeOperar = podeEditar && t.pode_operar;
                  const donoBloqueado = t.conta_titular_nome || "outro usuário";
                  return (
                    <View
                      key={t.sync_uuid}
                      style={[
                        styles.rowItem,
                        envolvidoEstorno
                          ? styles.rowEstorno
                          : styles.rowTransferencia,
                      ]}
                    >
                      <View style={{ flex: 1, paddingRight: 8 }}>
                        <View style={styles.descLinha}>
                          <Text
                            style={[
                              styles.itemDesc,
                              envolvidoEstorno && styles.textoEstorno,
                            ]}
                          >
                            {t.descricao}
                          </Text>
                          {jaEstornada ? (
                            <View
                              style={styles.badgeEstornado}
                              {...webTooltip("Transferência já estornada")}
                            >
                              <Text style={styles.badgeEstornadoText}>
                                Estornada
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        {t.conta_nome ? (
                          <Text
                            style={[
                              styles.metaText,
                              envolvidoEstorno && styles.metaEstorno,
                            ]}
                          >
                            Banco: {t.conta_nome}
                            {t.data_vencimento
                              ? ` • Data: ${formatarDataCurta(t.data_vencimento)}`
                              : ""}
                          </Text>
                        ) : t.data_vencimento ? (
                          <Text
                            style={[
                              styles.metaText,
                              envolvidoEstorno && styles.metaEstorno,
                            ]}
                          >
                            Data: {formatarDataCurta(t.data_vencimento)}
                          </Text>
                        ) : null}
                        {t.observacao ? (
                          <Text
                            style={[
                              styles.metaText,
                              envolvidoEstorno && styles.metaEstorno,
                            ]}
                          >
                            Obs.: {t.observacao}
                          </Text>
                        ) : null}
                      </View>
                      <View style={styles.rowRight}>
                        <Text
                          style={[
                            styles.itemValor,
                            valSigned >= 0 ? styles.pos : styles.neg,
                            envolvidoEstorno && styles.textoEstorno,
                          ]}
                        >
                          {valSigned >= 0 ? "+" : "-"}
                          {brl(Math.abs(valSigned))}
                        </Text>
                        {itemPodeOperar && !envolvidoEstorno ? (
                          <Pressable
                            style={styles.btnEstorno}
                            onPress={() => abrirModalEstorno(t)}
                            {...webTooltip(
                              "Estornar transferência nos dois bancos (origem e destino)",
                            )}
                          >
                            <Text style={styles.btnEstornoText}>
                              ↩ Estornar
                            </Text>
                          </Pressable>
                        ) : podeEditar &&
                          !t.pode_operar &&
                          !envolvidoEstorno ? (
                          <View style={styles.badgeBloqueado}>
                            <Text style={styles.badgeBloqueadoText}>
                              🔒 {donoBloqueado}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
                <View style={styles.subtotalRow}>
                  <Text style={styles.bold}>Líquido Transferências</Text>
                  <Text
                    style={[
                      styles.bold,
                      dados.totais.transferencia_liquido >= 0
                        ? styles.pos
                        : styles.neg,
                    ]}
                  >
                    {dados.totais.transferencia_liquido >= 0 ? "+" : "-"}
                    {brl(Math.abs(dados.totais.transferencia_liquido))}
                  </Text>
                </View>
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {/* Modal: Novo Lançamento */}
      <Modal visible={modalNovo} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>
                Novo Lançamento ({tituloCompetencia(comp)})
              </Text>

              <Text style={styles.label}>Banco / Conta</Text>
              <View style={styles.chipRow}>
                {(dados?.resumoBancos.todasContas ?? []).map((c) => {
                  const ativo = contaLancUuid === c.sync_uuid;
                  const bloqueado = !c.pode_operar;
                  return (
                    <Pressable
                      key={`novo-conta-${c.sync_uuid}`}
                      disabled={bloqueado}
                      style={[
                        styles.chip,
                        ativo && styles.chipAzulAtivo,
                        bloqueado && styles.chipDesabilitado,
                      ]}
                      onPress={() => setContaLancUuid(c.sync_uuid)}
                      {...webTooltip(
                        bloqueado
                          ? `Particular de ${c.titular_nome || "outro usuário"} — bloqueado para lançamento`
                          : undefined,
                      )}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          ativo && styles.chipTextAtivo,
                          bloqueado && styles.chipTextDesabilitado,
                        ]}
                      >
                        {bloqueado ? "🔒 " : ""}
                        {c.nome}
                        {!bloqueado && c.eh_padrao_usuario
                          ? " (Seu padrão)"
                          : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Tipo</Text>
              <View style={styles.chipRow}>
                {(["DESPESA", "RECEITA", "APLICACAO"] as const).map((t) => (
                  <Pressable
                    key={t}
                    style={[styles.chip, tipo === t && styles.chipAtivo]}
                    onPress={() => setTipo(t)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        tipo === t && styles.chipTextAtivo,
                      ]}
                    >
                      {t}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Descrição</Text>
              <TextInput
                style={styles.input}
                value={descricao}
                onChangeText={setDescricao}
                placeholder="Ex: Condomínio, Salário..."
                placeholderTextColor="#9ca3af"
              />

              <Text style={styles.label}>
                {frequencia === "PARCELADO"
                  ? tipoValorLanc === "VALOR_TOTAL"
                    ? "Valor Total"
                    : "Valor da Parcela"
                  : "Valor"}
              </Text>
              <TextInput
                style={styles.input}
                value={valorTxt}
                onChangeText={(txt) =>
                  setValorTxt(formatarMoedaEntrada(txt, false))
                }
                keyboardType="number-pad"
                placeholder="R$ 0,00"
                placeholderTextColor="#9ca3af"
              />

              <Text style={styles.label}>Status</Text>
              <View style={styles.chipRow}>
                {(["PENDENTE", "AGENDADO", "PAGO"] as const).map((s) => (
                  <Pressable
                    key={s}
                    style={[styles.chip, status === s && styles.chipAtivo]}
                    onPress={() => setStatus(s)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        status === s && styles.chipTextAtivo,
                      ]}
                    >
                      {s}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Data Vencimento</Text>
              <CampoDataBr
                value={dataVenc}
                onChangeText={setDataVenc}
                placeholder="dd/mm/aaaa (vazio = hoje)"
              />

              {status !== "PENDENTE" ? (
                <>
                  <Text style={styles.label}>Data Agendamento</Text>
                  <CampoDataBr
                    value={dataAgend}
                    onChangeText={setDataAgend}
                    placeholder="dd/mm/aaaa (opcional)"
                  />
                </>
              ) : null}

              <Text style={styles.label}>Frequência</Text>
              <View style={styles.chipRow}>
                {(["UNICO", "PARCELADO", "INDETERMINADO"] as const).map((f) => (
                  <Pressable
                    key={f}
                    style={[styles.chip, frequencia === f && styles.chipAtivo]}
                    onPress={() => setFrequencia(f)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        frequencia === f && styles.chipTextAtivo,
                      ]}
                    >
                      {f === "INDETERMINADO" ? "FIXO" : f}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {frequencia === "PARCELADO" ? (
                <>
                  <Text style={styles.label}>Qtd. de Parcelas</Text>
                  <TextInput
                    style={styles.input}
                    value={qtdMeses}
                    onChangeText={(t) => setQtdMeses(t.replace(/\D/g, ""))}
                    keyboardType="number-pad"
                  />

                  <Text style={styles.label}>O valor informado acima é:</Text>
                  <View style={styles.chipRow}>
                    <Pressable
                      style={[
                        styles.chip,
                        { flex: 1, alignItems: "center" },
                        tipoValorLanc === "VALOR_PARCELA" &&
                          styles.chipAzulAtivo,
                      ]}
                      onPress={() => setTipoValorLanc("VALOR_PARCELA")}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          tipoValorLanc === "VALOR_PARCELA" &&
                            styles.chipTextAtivo,
                        ]}
                      >
                        Valor da Parcela (repetir)
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.chip,
                        { flex: 1, alignItems: "center" },
                        tipoValorLanc === "VALOR_TOTAL" && styles.chipAzulAtivo,
                      ]}
                      onPress={() => setTipoValorLanc("VALOR_TOTAL")}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          tipoValorLanc === "VALOR_TOTAL" &&
                            styles.chipTextAtivo,
                        ]}
                      >
                        Valor Total (dividir)
                      </Text>
                    </Pressable>
                  </View>

                  {previaNovoLanc ? (
                    <View style={styles.previaBox}>
                      <Text style={styles.previaText}>{previaNovoLanc}</Text>
                    </View>
                  ) : null}
                </>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.btnSec}
                  onPress={() => setModalNovo(false)}
                >
                  <Text style={styles.btnSecText}>Cancelar</Text>
                </Pressable>
                <Pressable style={styles.btnPrim} onPress={handleSalvarNovo}>
                  <Text style={styles.btnPrimText}>Salvar</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Editar Lançamento */}
      <Modal visible={!!itemEdicao} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Editar Lançamento</Text>

              {itemEdicao?.grupo_id ? (
                <>
                  <Text style={styles.label}>Aplicar alteração em</Text>
                  <View style={styles.chipRow}>
                    <Pressable
                      style={[
                        styles.chip,
                        escopoEdicao === "UNICO" && styles.chipAzulAtivo,
                      ]}
                      onPress={() => setEscopoEdicao("UNICO")}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          escopoEdicao === "UNICO" && styles.chipTextAtivo,
                        ]}
                      >
                        Só este mês
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.chip,
                        escopoEdicao === "FUTUROS" && styles.chipAzulAtivo,
                      ]}
                      onPress={() => setEscopoEdicao("FUTUROS")}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          escopoEdicao === "FUTUROS" && styles.chipTextAtivo,
                        ]}
                      >
                        Este e futuros
                      </Text>
                    </Pressable>
                  </View>
                  {escopoEdicao === "FUTUROS" ? (
                    <Text
                      style={[styles.muted, { marginTop: 4, fontSize: 11 }]}
                    >
                      Atualiza este e os próximos meses pendentes/agendados do
                      grupo, preservando a numeração (x/N) das parcelas.
                    </Text>
                  ) : null}
                </>
              ) : null}

              <Text style={styles.label}>Tipo</Text>
              <View style={styles.chipRow}>
                {(["DESPESA", "RECEITA", "APLICACAO"] as const).map((t) => (
                  <Pressable
                    key={t}
                    style={[styles.chip, edTipo === t && styles.chipAtivo]}
                    onPress={() => setEdTipo(t)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        edTipo === t && styles.chipTextAtivo,
                      ]}
                    >
                      {t}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Descrição</Text>
              <TextInput
                style={styles.input}
                value={edDescricao}
                onChangeText={setEdDescricao}
                placeholder="Descrição"
                placeholderTextColor="#9ca3af"
              />

              <Text style={styles.label}>Valor</Text>
              <TextInput
                style={styles.input}
                value={edValorTxt}
                onChangeText={(txt) =>
                  setEdValorTxt(formatarMoedaEntrada(txt, false))
                }
                keyboardType="number-pad"
                placeholder="R$ 0,00"
                placeholderTextColor="#9ca3af"
              />

              <Text style={styles.label}>Status (deste mês)</Text>
              <View style={styles.chipRow}>
                {(["PENDENTE", "AGENDADO", "PAGO"] as const).map((s) => (
                  <Pressable
                    key={s}
                    style={[styles.chip, edStatus === s && styles.chipAtivo]}
                    onPress={() => setEdStatus(s)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        edStatus === s && styles.chipTextAtivo,
                      ]}
                    >
                      {s}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Data Vencimento</Text>
              <CampoDataBr
                value={edDataVenc}
                onChangeText={setEdDataVenc}
                placeholder="dd/mm/aaaa (vazio = data do cadastro)"
              />

              {edStatus !== "PENDENTE" ? (
                <>
                  <Text style={styles.label}>Data Agendamento</Text>
                  <CampoDataBr
                    value={edDataAgend}
                    onChangeText={setEdDataAgend}
                    placeholder="dd/mm/aaaa (opcional)"
                  />
                </>
              ) : null}

              <Text style={styles.label}>Observação (opcional)</Text>
              <TextInput
                style={styles.input}
                value={edObs}
                onChangeText={setEdObs}
                placeholder="Detalhes adicionais"
                placeholderTextColor="#9ca3af"
              />

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.btnSec}
                  onPress={() => setItemEdicao(null)}
                >
                  <Text style={styles.btnSecText}>Cancelar</Text>
                </Pressable>
                <Pressable
                  style={[styles.btnPrim, { backgroundColor: "#0d6efd" }]}
                  onPress={handleSalvarEdicao}
                >
                  <Text style={styles.btnPrimText}>Salvar Alterações</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Confirmar Exclusão */}
      <Modal visible={!!itemExclusao} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Excluir Lançamento</Text>
            <Text style={styles.muted}>
              Tem certeza que deseja excluir este lançamento?
            </Text>
            <Text style={[styles.bold, { marginTop: 6 }]}>
              {itemExclusao?.descricao}
            </Text>
            <Text style={[styles.bold, styles.neg, { marginBottom: 10 }]}>
              {itemExclusao ? brl(itemExclusao.valor) : ""}
            </Text>

            {itemExclusao?.grupo_id ? (
              <>
                <Text style={styles.label}>Escopo da exclusão</Text>
                <View style={styles.chipRow}>
                  <Pressable
                    style={[
                      styles.chip,
                      escopoExclusao === "UNICO" && styles.chipVermelhoAtivo,
                    ]}
                    onPress={() => setEscopoExclusao("UNICO")}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        escopoExclusao === "UNICO" && styles.chipTextAtivo,
                      ]}
                    >
                      Só este mês
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.chip,
                      escopoExclusao === "FUTUROS" && styles.chipVermelhoAtivo,
                    ]}
                    onPress={() => setEscopoExclusao("FUTUROS")}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        escopoExclusao === "FUTUROS" && styles.chipTextAtivo,
                      ]}
                    >
                      Este e futuros
                    </Text>
                  </Pressable>
                </View>
                {escopoExclusao === "FUTUROS" ? (
                  <Text style={[styles.muted, { marginTop: 6, fontSize: 11 }]}>
                    Exclui este lançamento e todos os próximos pendentes ou
                    agendados desta série (ideal para quitação antecipada ou
                    encerramento de recorrência).
                  </Text>
                ) : null}
              </>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                style={styles.btnSec}
                onPress={() => setItemExclusao(null)}
              >
                <Text style={styles.btnSecText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={[styles.btnPrim, { backgroundColor: "#dc3545" }]}
                onPress={handleConfirmarExclusao}
              >
                <Text style={styles.btnPrimText}>Confirmar Exclusão</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Transferência entre Bancos */}
      <Modal visible={modalTransf} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>
                ⇄ Transferência entre Bancos
              </Text>

              <Text style={styles.label}>Banco de Origem (Saída)</Text>
              <View style={styles.chipRow}>
                {(dados?.resumoBancos.todasContas ?? []).map((c) => {
                  const ativo = trOrigemUuid === c.sync_uuid;
                  const bloqueado = !c.pode_operar;
                  return (
                    <Pressable
                      key={`orig-${c.sync_uuid}`}
                      disabled={bloqueado}
                      style={[
                        styles.chip,
                        ativo && styles.chipAzulAtivo,
                        bloqueado && styles.chipDesabilitado,
                      ]}
                      onPress={() => setTrOrigemUuid(c.sync_uuid)}
                      {...webTooltip(
                        bloqueado
                          ? `Particular de ${c.titular_nome || "outro usuário"} — não pode ser origem`
                          : undefined,
                      )}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          ativo && styles.chipTextAtivo,
                          bloqueado && styles.chipTextDesabilitado,
                        ]}
                      >
                        {bloqueado ? "🔒 " : ""}
                        {c.nome}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Banco de Destino (Entrada)</Text>
              <View style={styles.chipRow}>
                {(dados?.resumoBancos.todasContas ?? []).map((c) => (
                  <Pressable
                    key={`dest-${c.sync_uuid}`}
                    style={[
                      styles.chip,
                      trDestinoUuid === c.sync_uuid && styles.chipAtivo,
                    ]}
                    onPress={() => setTrDestinoUuid(c.sync_uuid)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        trDestinoUuid === c.sync_uuid && styles.chipTextAtivo,
                      ]}
                    >
                      {c.nome}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Valor</Text>
              <TextInput
                style={styles.input}
                value={trValorTxt}
                onChangeText={(txt) =>
                  setTrValorTxt(formatarMoedaEntrada(txt, false))
                }
                keyboardType="number-pad"
                placeholder="R$ 0,00"
                placeholderTextColor="#9ca3af"
              />

              <Text style={styles.label}>Data</Text>
              <CampoDataBr value={trDataTxt} onChangeText={setTrDataTxt} />

              <Text style={styles.label}>Observação (opcional)</Text>
              <TextInput
                style={styles.input}
                value={trObs}
                onChangeText={setTrObs}
                placeholder="Ex: PIX para reserva na XP"
                placeholderTextColor="#9ca3af"
              />

              <Text style={[styles.muted, { marginTop: 8, fontSize: 11 }]}>
                Grava saída na origem e entrada no destino como PAGO. Não altera
                Receitas nem Despesas do mês.
              </Text>

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.btnSec}
                  onPress={() => setModalTransf(false)}
                >
                  <Text style={styles.btnSecText}>Cancelar</Text>
                </Pressable>
                <Pressable
                  style={[styles.btnPrim, { backgroundColor: "#0d6efd" }]}
                  onPress={handleConfirmarTransferencia}
                >
                  <Text style={styles.btnPrimText}>Confirmar</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Modal: Alterar Status / Datas */}
      <Modal visible={!!itemStatus} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Atualizar Status</Text>
            <Text style={styles.muted}>{itemStatus?.descricao}</Text>

            <Text style={[styles.label, { marginTop: 10 }]}>Status</Text>
            <View style={styles.chipRow}>
              {(["PENDENTE", "AGENDADO", "PAGO"] as const).map((s) => (
                <Pressable
                  key={s}
                  style={[styles.chip, stStatus === s && styles.chipAtivo]}
                  onPress={() => setStStatus(s)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      stStatus === s && styles.chipTextAtivo,
                    ]}
                  >
                    {s}
                  </Text>
                </Pressable>
              ))}
            </View>

            {stStatus !== "PENDENTE" ? (
              <>
                <Text style={styles.label}>Data Agendamento</Text>
                <CampoDataBr value={stAgend} onChangeText={setStAgend} />
              </>
            ) : null}

            <Text style={styles.label}>Data Vencimento</Text>
            <CampoDataBr
              value={stVenc}
              onChangeText={setStVenc}
              placeholder="dd/mm/aaaa (vazio = data do cadastro)"
            />

            <View style={styles.modalActions}>
              <Pressable
                style={styles.btnSec}
                onPress={() => setItemStatus(null)}
              >
                <Text style={styles.btnSecText}>Cancelar</Text>
              </Pressable>
              <Pressable style={styles.btnPrim} onPress={handleSalvarStatus}>
                <Text style={styles.btnPrimText}>Salvar</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal: Confirmar Estorno */}
      <Modal visible={!!itemEstorno} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirmar Estorno</Text>
            <Text style={styles.muted}>
              Será criado um lançamento negativo para:
            </Text>
            <Text style={[styles.bold, { marginTop: 6 }]}>
              {itemEstorno?.descricao}
            </Text>
            <Text style={[styles.bold, styles.neg, { marginBottom: 10 }]}>
              {itemEstorno ? brl(itemEstorno.valor) : ""}
            </Text>

            {itemEstorno?.eh_transferencia === 1 ? (
              <View style={styles.avisoTransfBox}>
                <Text style={styles.avisoTransfText}>
                  ⇄ Transferência entre bancos: a saída na origem e a entrada no
                  destino serão estornadas automaticamente.
                </Text>
              </View>
            ) : itemEstorno?.grupo_id ? (
              <View style={styles.chipRow}>
                <Pressable
                  style={[
                    styles.chip,
                    escopoEstorno === "UNICO" && styles.chipAtivo,
                  ]}
                  onPress={() => setEscopoEstorno("UNICO")}
                >
                  <Text
                    style={[
                      styles.chipText,
                      escopoEstorno === "UNICO" && styles.chipTextAtivo,
                    ]}
                  >
                    Só este mês
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.chip,
                    escopoEstorno === "FUTUROS" && styles.chipAtivo,
                  ]}
                  onPress={() => setEscopoEstorno("FUTUROS")}
                >
                  <Text
                    style={[
                      styles.chipText,
                      escopoEstorno === "FUTUROS" && styles.chipTextAtivo,
                    ]}
                  >
                    Este e futuros
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                style={styles.btnSec}
                onPress={() => setItemEstorno(null)}
              >
                <Text style={styles.btnSecText}>Cancelar</Text>
              </Pressable>
              <Pressable
                style={[styles.btnPrim, { backgroundColor: "#d97706" }]}
                onPress={handleConfirmarEstorno}
              >
                <Text style={styles.btnPrimText}>Confirmar Estorno</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#f3f4f6" },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
  },
  navBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: "#f3f4f6",
    borderRadius: 6,
  },
  navBtnText: { fontSize: 16, fontWeight: "700", color: "#374151" },
  navCenter: { alignItems: "center", flex: 1, paddingHorizontal: 6 },
  navTitle: { fontSize: 15, fontWeight: "700", color: "#111827" },
  navSubRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 3,
    flexWrap: "wrap",
  },
  badgePadraoTopo: {
    backgroundColor: "#fff8db",
    borderWidth: 1,
    borderColor: "#f0d57a",
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 99,
  },
  badgePadraoTopoText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#664d03",
  },
  hojeLink: { fontSize: 12, color: "#0d6efd", fontWeight: "600" },
  scrollContent: { padding: 12, paddingBottom: 28 },
  topActionRow: { marginBottom: 10, gap: 8 },
  btnNovo: {
    backgroundColor: "#198754",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnNovoText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  badgeFechado: {
    backgroundColor: "#6c757d",
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  badgeFechadoText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  badgeSomenteLeitura: {
    backgroundColor: "#cff4fc",
    borderWidth: 1,
    borderColor: "#9eeaf9",
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
  },
  badgeSomenteLeituraText: {
    color: "#055160",
    fontSize: 13,
    fontWeight: "700",
  },
  filtroEstornoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  filtroEstornoLabel: { fontSize: 12, fontWeight: "600", color: "#4b5563" },
  alertaBox: {
    backgroundColor: "#fff3cd",
    borderColor: "#ffecb5",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  alertaTitulo: {
    fontWeight: "700",
    fontSize: 12,
    color: "#664d03",
    marginBottom: 4,
  },
  alertaItem: { fontSize: 11, color: "#664d03", marginBottom: 2 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 12,
    overflow: "hidden",
  },
  cardHeader: {
    backgroundColor: "#f8f9fa",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
  },
  bancosHeader: {
    backgroundColor: "#0d6efd",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  btnTransferirHeader: {
    backgroundColor: "#fff",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
  },
  btnTransferirHeaderText: {
    color: "#0d6efd",
    fontWeight: "700",
    fontSize: 11,
  },
  consolidadoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: 8,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
  },
  mutedBold: { fontSize: 13, fontWeight: "700", color: "#4b5563" },
  consolidadoValor: { fontSize: 18, fontWeight: "800" },
  bancoPadraoBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#fff8db",
    borderWidth: 1,
    borderColor: "#f0d57a",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
  },
  badgePadrao: {
    backgroundColor: "#ffc107",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 99,
  },
  badgePadraoText: { color: "#111827", fontSize: 10, fontWeight: "700" },
  badgeBloqueado: {
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeBloqueadoText: { fontSize: 10, fontWeight: "600", color: "#6b7280" },
  badgeTitular: {
    backgroundColor: "#e0f2fe",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeTitularText: { fontSize: 10, fontWeight: "600", color: "#0369a1" },
  bancosSubLabel: { fontSize: 11, color: "#6b7280", marginBottom: 6 },
  bancoSecBtn: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: "#fff",
  },
  bancoSecNome: { fontSize: 13, fontWeight: "600", color: "#111827" },
  cardHeaderText: { fontWeight: "700", fontSize: 13, color: "#1f2937" },
  cardHeaderWhite: { fontWeight: "700", fontSize: 13, color: "#fff" },
  cardBody: { padding: 12 },
  resumoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginVertical: 2,
  },
  resumoRowDestaque: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#f3f4f6",
    padding: 6,
    borderRadius: 6,
    marginBottom: 8,
  },
  subResumo: { fontSize: 11, color: "#6b7280", marginTop: 2 },
  divider: { height: 1, backgroundColor: "#e5e7eb", marginVertical: 8 },
  saldoRealBox: {
    backgroundColor: "#cff4fc",
    padding: 6,
    borderRadius: 6,
    marginTop: 6,
  },
  excedidoBox: {
    marginTop: 8,
    backgroundColor: "#f8d7da",
    padding: 6,
    borderRadius: 6,
    alignItems: "center",
  },
  excedidoText: { color: "#842029", fontWeight: "700", fontSize: 12 },
  rowItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: "#f3f4f6",
    backgroundColor: "#fff",
  },
  rowPago: { backgroundColor: "#eefaf1" },
  rowAgendado: { backgroundColor: "#fffbe6" },
  rowEstorno: { backgroundColor: "#fdecec" },
  rowTransferencia: { backgroundColor: "#eef6ff" },
  descLinha: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 5,
  },
  itemDesc: { fontSize: 13, color: "#111827", fontWeight: "500" },
  textoEstorno: { color: "#842029", fontStyle: "italic" },
  badgeEstornado: {
    backgroundColor: "#f8d7da",
    borderWidth: 1,
    borderColor: "#f1aeb5",
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  badgeEstornadoText: {
    fontSize: 9,
    fontWeight: "700",
    color: "#842029",
  },
  metaText: { fontSize: 11, color: "#6b7280", marginTop: 2 },
  metaEstorno: { color: "#9b4b52" },
  alertaInline: {
    fontSize: 11,
    color: "#997404",
    fontWeight: "700",
    marginTop: 2,
  },
  rowRight: { alignItems: "flex-end", maxWidth: "56%" },
  itemValor: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 4,
  },
  acoesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 5,
  },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 4 },
  badgeText: { fontSize: 10, fontWeight: "700" },
  btnEditar: {
    borderWidth: 1,
    borderColor: "#0d6efd",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    backgroundColor: "#fff",
  },
  btnEditarText: { fontSize: 10, color: "#0d6efd", fontWeight: "700" },
  btnExcluir: {
    borderWidth: 1,
    borderColor: "#dc3545",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    backgroundColor: "#fff",
  },
  btnExcluirText: { fontSize: 10, color: "#dc3545", fontWeight: "700" },
  btnEstorno: {
    borderWidth: 1,
    borderColor: "#d97706",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    backgroundColor: "#fff",
  },
  btnEstornoText: { fontSize: 10, color: "#b45309", fontWeight: "700" },
  subtotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#e5e7eb",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    fontSize: 12,
    padding: 12,
  },
  bold: { fontWeight: "700", fontSize: 13, color: "#111827" },
  muted: { fontSize: 12, color: "#6b7280" },
  pos: { color: "#198754" },
  neg: { color: "#dc3545" },
  avisoTransfBox: {
    backgroundColor: "#cff4fc",
    borderColor: "#9eeaf9",
    borderWidth: 1,
    borderRadius: 6,
    padding: 8,
    marginBottom: 8,
  },
  avisoTransfText: { fontSize: 12, color: "#055160" },
  previaBox: {
    marginTop: 8,
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    borderRadius: 6,
    padding: 8,
  },
  previaText: { fontSize: 12, fontWeight: "600", color: "#0c4a6e" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    width: "100%",
    maxWidth: 400,
    maxHeight: "88%",
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
    marginBottom: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    color: "#374151",
    marginTop: 8,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: "#111827",
    backgroundColor: "#fff",
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "#f8fafc",
  },
  chipAtivo: { backgroundColor: "#198754", borderColor: "#198754" },
  chipAzulAtivo: { backgroundColor: "#0d6efd", borderColor: "#0d6efd" },
  chipVermelhoAtivo: { backgroundColor: "#dc3545", borderColor: "#dc3545" },
  chipDesabilitado: {
    backgroundColor: "#f3f4f6",
    borderColor: "#e5e7eb",
    opacity: 0.65,
  },
  chipText: { fontSize: 12, color: "#374151", fontWeight: "600" },
  chipTextAtivo: { color: "#fff" },
  chipTextDesabilitado: { color: "#9ca3af" },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 16,
  },
  btnSec: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "#e5e7eb",
  },
  btnSecText: { color: "#374151", fontWeight: "600", fontSize: 13 },
  btnPrim: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: "#198754",
  },
  btnPrimText: { color: "#fff", fontWeight: "700", fontSize: 13 },
});
