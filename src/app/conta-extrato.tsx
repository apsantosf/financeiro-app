// src/app/conta-extrato.tsx

import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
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
import { CampoDataBr } from "../components/CampoDataBr";
import { getUsuarioSyncPerfil } from "../database/db";
import {
  competenciaHoje,
  deslocarCompetencia,
  hojeIso,
  mesEstaFechado,
  tituloCompetencia,
} from "../services/calendarioHelper";
import {
  alterarStatusLancamento,
  ContaComSaldo,
  editarLancamento,
  estornarLancamento,
  excluirLancamento,
  ExtratoConta,
  getExtratoConta,
  getOcultarEstornados,
  getResumoBancos,
  identificarLancamentosEstornados,
  LancamentoDetalhado,
  podeEditarOuExcluirLancamento,
  salvarLancamento,
  setOcultarEstornados,
  transferirEntreBancos,
} from "../services/financeiroService";
import {
  brParaIso,
  formatarMoedaEntrada,
  isoParaBr,
  numeroParaMoedaInput,
  parseMoedaInput,
} from "../utils/mascaras";
import { webTooltip } from "../utils/tooltip";
import { avisar, brl } from "../utils/ui";

const COR_BADGE: Record<string, { bg: string; fg: string }> = {
  PAGO: { bg: "#198754", fg: "#fff" },
  AGENDADO: { bg: "#ffc107", fg: "#111827" },
  PENDENTE: { bg: "#6c757d", fg: "#fff" },
};

export default function TelaExtratoConta() {
  const router = useRouter();
  const params = useLocalSearchParams<{ conta_uuid?: string; comp?: string }>();
  const contaUuid = String(params.conta_uuid ?? "");

  const [comp, setComp] = useState(
    params.comp ? String(params.comp) : competenciaHoje(),
  );
  const [extrato, setExtrato] = useState<ExtratoConta | null>(null);
  const [todasContas, setTodasContas] = useState<ContaComSaldo[]>([]);
  const [perfilSync, setPerfilSync] = useState("");
  const [ocultarEstornados, setOcultarEstornadosState] = useState(false);

  // Modal Novo Lançamento na Conta
  const [modalNovo, setModalNovo] = useState(false);
  const [tipo, setTipo] = useState<"RECEITA" | "DESPESA" | "APLICACAO">(
    "RECEITA",
  );
  const [status, setStatus] = useState<"PAGO" | "AGENDADO" | "PENDENTE">(
    "PAGO",
  );
  const [descricao, setDescricao] = useState("");
  const [valorTxt, setValorTxt] = useState("");
  const [dataTxt, setDataTxt] = useState(isoParaBr(hojeIso()));
  const [obsTxt, setObsTxt] = useState("");

  // Modal Editar Lançamento
  const [itemEdicao, setItemEdicao] = useState<LancamentoDetalhado | null>(
    null,
  );
  const [edTipo, setEdTipo] = useState<"RECEITA" | "DESPESA" | "APLICACAO">(
    "DESPESA",
  );
  const [edStatus, setEdStatus] = useState<"PAGO" | "AGENDADO" | "PENDENTE">(
    "PENDENTE",
  );
  const [edDescricao, setEdDescricao] = useState("");
  const [edValorTxt, setEdValorTxt] = useState("");
  const [edDataTxt, setEdDataTxt] = useState("");
  const [edObsTxt, setEdObsTxt] = useState("");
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

  // Modal Transferência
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
    "PAGO",
  );

  // Modal Estorno
  const [itemEstorno, setItemEstorno] = useState<LancamentoDetalhado | null>(
    null,
  );

  const fechado = mesEstaFechado(comp);
  const podeEscrever = perfilSync !== "VISUALIZADOR";
  const podeEditarGeral = !fechado && podeEscrever;
  const podeEditarConta = podeEditarGeral && Boolean(extrato?.podeOperarConta);

  const contasOperaveis = useMemo(
    () => todasContas.filter((c) => c.pode_operar),
    [todasContas],
  );

  const carregar = useCallback(async () => {
    if (!contaUuid) return;
    const [ext, resBancos, prefOcultar, perfil] = await Promise.all([
      getExtratoConta(contaUuid, comp),
      getResumoBancos(comp),
      getOcultarEstornados(),
      getUsuarioSyncPerfil(),
    ]);
    setExtrato(ext);
    setTodasContas(resBancos.todasContas);
    setOcultarEstornadosState(prefOcultar);
    setPerfilSync(perfil);
  }, [contaUuid, comp]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  async function handleAlternarOcultarEstornados(valor: boolean) {
    setOcultarEstornadosState(valor);
    await setOcultarEstornados(valor);
  }

  function abrirNovo() {
    if (!podeEditarConta) return;
    setTipo("RECEITA");
    setStatus("PAGO");
    setDescricao("");
    setValorTxt("");
    setDataTxt(isoParaBr(hojeIso()));
    setObsTxt("");
    setModalNovo(true);
  }

  async function handleSalvarNovo() {
    try {
      const valor = parseMoedaInput(valorTxt, false);
      const dataIso = dataTxt.trim() ? brParaIso(dataTxt) : null;
      if (dataTxt.trim() && !dataIso) {
        avisar("Data inválida", "Informe a data no formato dd/mm/aaaa.");
        return;
      }
      await salvarLancamento({
        competencia: comp,
        tipo,
        descricao,
        valor,
        status,
        frequencia: "UNICO",
        qtd_meses: 1,
        data_agendamento: null,
        data_vencimento: dataIso,
        conta_sync_uuid: contaUuid,
        observacao: obsTxt,
      });
      setModalNovo(false);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar.");
    }
  }

  function abrirEdicao(item: LancamentoDetalhado) {
    if (!podeEditarGeral || !item.pode_operar) return;
    setItemEdicao(item);
    setEdTipo(item.tipo);
    setEdStatus(item.status);
    setEdDescricao(item.descricao);
    setEdValorTxt(numeroParaMoedaInput(item.valor, false));
    setEdDataTxt(isoParaBr(item.data_vencimento));
    setEdObsTxt(item.observacao ?? "");
    setEscopoEdicao("UNICO");
  }

  async function handleSalvarEdicao() {
    if (!itemEdicao) return;
    try {
      const valor = parseMoedaInput(edValorTxt, false);
      const dataIso = edDataTxt.trim() ? brParaIso(edDataTxt) : null;
      if (edDataTxt.trim() && !dataIso) {
        avisar("Data inválida", "Informe a data no formato dd/mm/aaaa.");
        return;
      }
      const qtd = await editarLancamento({
        sync_uuid: itemEdicao.sync_uuid,
        escopo: escopoEdicao,
        tipo: edTipo,
        descricao: edDescricao,
        valor,
        status: edStatus,
        data_agendamento: itemEdicao.data_agendamento,
        data_vencimento: dataIso,
        observacao: edObsTxt,
      });
      setItemEdicao(null);
      await carregar();
      if (qtd > 1) {
        avisar("Atualizado", `${qtd} lançamentos atualizados com sucesso.`);
      }
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível atualizar.");
    }
  }

  function abrirExclusao(item: LancamentoDetalhado) {
    if (!podeEditarGeral || !item.pode_operar) return;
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
      avisar("Erro", e?.message || "Não foi possível excluir.");
    }
  }

  function abrirTransferencia() {
    if (
      !podeEditarGeral ||
      todasContas.length < 2 ||
      contasOperaveis.length === 0
    ) {
      return;
    }
    const orig = extrato?.podeOperarConta
      ? contaUuid
      : contasOperaveis[0].sync_uuid;
    const dest = !extrato?.podeOperarConta
      ? contaUuid
      : (todasContas.find((c) => c.sync_uuid !== orig)?.sync_uuid ??
        todasContas[0].sync_uuid);
    setTrOrigemUuid(orig);
    setTrDestinoUuid(dest);
    setTrValorTxt("");
    setTrDataTxt(isoParaBr(hojeIso()));
    setTrObs("");
    setModalTransf(true);
  }

  async function handleConfirmarTransferencia() {
    try {
      const valor = parseMoedaInput(trValorTxt, false);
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
      avisar("Erro", e?.message || "Não foi possível transferir.");
    }
  }

  async function handleSalvarStatus() {
    if (!itemStatus) return;
    try {
      await alterarStatusLancamento({
        sync_uuid: itemStatus.sync_uuid,
        status: stStatus,
        data_agendamento: itemStatus.data_agendamento,
        data_vencimento: itemStatus.data_vencimento,
      });
      setItemStatus(null);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível atualizar.");
    }
  }

  async function handleConfirmarEstorno() {
    if (!itemEstorno) return;
    try {
      await estornarLancamento(itemEstorno.sync_uuid, "UNICO");
      setItemEstorno(null);
      await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível estornar.");
    }
  }

  const transfEstornadas = useMemo(
    () =>
      new Set(
        (extrato?.movimentos ?? [])
          .filter(
            (m) =>
              m.eh_transferencia === 1 && m.valor < 0 && m.transferencia_uuid,
          )
          .map((m) => m.transferencia_uuid as string),
      ),
    [extrato?.movimentos],
  );

  const comunsEstornados = useMemo(
    () => identificarLancamentosEstornados(extrato?.movimentos ?? []),
    [extrato?.movimentos],
  );

  const movimentosVisiveis = useMemo(() => {
    const movs = extrato?.movimentos ?? [];
    if (!ocultarEstornados) return movs;
    return movs.filter((m) => {
      if (m.valor < 0) return false;
      if (
        m.eh_transferencia === 1 &&
        m.transferencia_uuid &&
        transfEstornadas.has(m.transferencia_uuid)
      ) {
        return false;
      }
      if (m.eh_transferencia !== 1 && comunsEstornados.has(m.sync_uuid)) {
        return false;
      }
      return true;
    });
  }, [
    extrato?.movimentos,
    ocultarEstornados,
    transfEstornadas,
    comunsEstornados,
  ]);

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: extrato ? `🏦 ${extrato.conta.nome}` : "Extrato do Banco",
        }}
      />

      {/* Navegação de Mês */}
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
          {comp !== competenciaHoje() ? (
            <Pressable
              onPress={() => setComp(competenciaHoje())}
              {...webTooltip("Voltar para o mês atual")}
            >
              <Text style={styles.hojeLink}>Voltar para Hoje</Text>
            </Pressable>
          ) : null}
        </View>
        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, 1))}
          {...webTooltip("Próximo mês")}
        >
          <Text style={styles.navBtnText}>»</Text>
        </Pressable>
      </View>

      {!extrato ? (
        <View style={{ padding: 20, alignItems: "center" }}>
          <Text style={styles.muted}>Conta bancária não encontrada.</Text>
          <Pressable
            style={[styles.btnSec, { marginTop: 12 }]}
            onPress={() => router.back()}
          >
            <Text style={styles.btnSecText}>← Voltar</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Aviso de conta particular de outro usuário ou perfil Visualizador */}
          {!extrato.podeOperarConta ? (
            <View style={styles.bannerBloqueio}>
              <Text style={styles.bannerBloqueioText}>
                🔒 Banco particular de{" "}
                {extrato.conta.titular_nome || "outro usuário"} — somente
                visualização (você pode transferir saldo para esta conta usando
                um dos seus bancos).
              </Text>
            </View>
          ) : !podeEscrever ? (
            <View style={styles.bannerLeitura}>
              <Text style={styles.bannerLeituraText}>
                Perfil Visualizador — somente leitura.
              </Text>
            </View>
          ) : null}

          {/* Resumo da Conta */}
          <View style={styles.resumoGrid}>
            <View style={styles.resumoBox}>
              <Text style={styles.mutedSmall}>Saldo Anterior</Text>
              <Text
                style={[
                  styles.resumoVal,
                  extrato.saldoAnterior < 0 ? styles.neg : null,
                ]}
              >
                {brl(extrato.saldoAnterior)}
              </Text>
            </View>
            <View style={[styles.resumoBox, { borderColor: "#0d6efd" }]}>
              <Text style={[styles.mutedSmall, { color: "#0d6efd" }]}>
                Saldo Real (PG)
              </Text>
              <Text
                style={[
                  styles.resumoVal,
                  extrato.saldoReal < 0 ? styles.neg : { color: "#0d6efd" },
                ]}
              >
                {brl(extrato.saldoReal)}
              </Text>
            </View>
            <View style={styles.resumoBox}>
              <Text style={styles.mutedSmall}>Entradas / Saídas</Text>
              <Text style={styles.smallBold}>
                <Text style={styles.pos}>+{brl(extrato.entradasMes)}</Text> /{" "}
                <Text style={styles.neg}>-{brl(extrato.saidasMes)}</Text>
              </Text>
              {Math.abs(extrato.transfLiquido) > 0.001 ? (
                <Text style={{ fontSize: 10, color: "#0d6efd" }}>
                  Transf.: {extrato.transfLiquido >= 0 ? "+" : "-"}
                  {brl(Math.abs(extrato.transfLiquido))}
                </Text>
              ) : null}
            </View>
            <View style={styles.resumoBox}>
              <Text style={styles.mutedSmall}>Projetado</Text>
              <Text
                style={[
                  styles.resumoVal,
                  extrato.saldoProjetado < 0 ? styles.neg : styles.pos,
                ]}
              >
                {brl(extrato.saldoProjetado)}
              </Text>
            </View>
          </View>

          {/* Ações */}
          {podeEditarGeral &&
          (podeEditarConta ||
            (todasContas.length >= 2 && contasOperaveis.length > 0)) ? (
            <View style={styles.actionRow}>
              {podeEditarConta ? (
                <Pressable
                  style={[styles.btnAction, { backgroundColor: "#198754" }]}
                  onPress={abrirNovo}
                  {...webTooltip("Registrar nova entrada, saída ou aplicação")}
                >
                  <Text style={styles.btnActionText}>+ Novo Lançamento</Text>
                </Pressable>
              ) : null}
              {todasContas.length >= 2 && contasOperaveis.length > 0 ? (
                <Pressable
                  style={[styles.btnAction, { backgroundColor: "#0d6efd" }]}
                  onPress={abrirTransferencia}
                  {...webTooltip("Transferir saldo entre dois bancos")}
                >
                  <Text style={styles.btnActionText}>
                    {podeEditarConta
                      ? "⇄ Transferir"
                      : "⇄ Transferir para esta conta"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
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

          {/* Lista de Movimentações */}
          <View style={styles.card}>
            <View style={[styles.cardHeader, { backgroundColor: "#1f2937" }]}>
              <Text style={styles.cardHeaderWhite}>
                Movimentações ({movimentosVisiveis.length})
              </Text>
            </View>
            {movimentosVisiveis.length === 0 ? (
              <Text style={styles.emptyText}>
                Nenhuma movimentação neste mês.
              </Text>
            ) : (
              movimentosVisiveis.map((m) => {
                const ehTransf = m.eh_transferencia === 1;
                const ehEstorno = m.valor < 0;
                const jaEstornada =
                  !ehEstorno &&
                  ((ehTransf &&
                    !!m.transferencia_uuid &&
                    transfEstornadas.has(m.transferencia_uuid)) ||
                    (!ehTransf && comunsEstornados.has(m.sync_uuid)));
                const envolvidoEstorno = ehEstorno || jaEstornada;
                const itemPodeOperar = podeEditarGeral && m.pode_operar;
                const podeEditarExcluir =
                  itemPodeOperar &&
                  !ehTransf &&
                  podeEditarOuExcluirLancamento(m, comunsEstornados);
                const donoBloqueado =
                  m.conta_titular_nome ||
                  m.cartao_titular_nome ||
                  "outro usuário";
                const valSigned = m.tipo === "RECEITA" ? m.valor : -m.valor;
                const cor = COR_BADGE[m.status] ?? COR_BADGE.PENDENTE;
                const dataRef =
                  m.data_vencimento ?? (m.data_lancamento ?? "").slice(0, 10);

                const estiloLinha = envolvidoEstorno
                  ? styles.rowEstorno
                  : ehTransf
                    ? styles.rowTransferencia
                    : m.status === "PAGO"
                      ? styles.rowPago
                      : m.status === "AGENDADO"
                        ? styles.rowAgendado
                        : null;

                return (
                  <View key={m.sync_uuid} style={[styles.rowItem, estiloLinha]}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <View style={styles.descLinha}>
                        <Text
                          style={[
                            styles.itemDesc,
                            envolvidoEstorno && styles.textoEstorno,
                          ]}
                        >
                          {ehTransf ? "⇄ " : ""}
                          {m.descricao}
                        </Text>
                        {jaEstornada ? (
                          <View
                            style={styles.badgeEstornado}
                            {...webTooltip("Movimentação já estornada")}
                          >
                            <Text style={styles.badgeEstornadoText}>
                              {ehTransf ? "Estornada" : "Estornado"}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.metaText,
                          envolvidoEstorno && styles.metaEstorno,
                        ]}
                      >
                        {isoParaBr(dataRef)}
                        {m.observacao ? ` • Obs.: ${m.observacao}` : ""}
                      </Text>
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
                      <View style={styles.acoesRow}>
                        <Pressable
                          style={[styles.badge, { backgroundColor: cor.bg }]}
                          disabled={
                            !itemPodeOperar || ehTransf || envolvidoEstorno
                          }
                          onPress={() => {
                            if (
                              !itemPodeOperar ||
                              ehTransf ||
                              envolvidoEstorno
                            ) {
                              return;
                            }
                            setItemStatus(m);
                            setStStatus(m.status);
                          }}
                          {...webTooltip(
                            itemPodeOperar && !ehTransf && !envolvidoEstorno
                              ? "Clique para alterar status (Pendente / Agendado / Pago)"
                              : undefined,
                          )}
                        >
                          <Text style={[styles.badgeText, { color: cor.fg }]}>
                            {m.status}
                          </Text>
                        </Pressable>

                        {podeEditarExcluir ? (
                          <>
                            <Pressable
                              style={styles.btnEditar}
                              onPress={() => abrirEdicao(m)}
                              accessibilityLabel="Editar lançamento"
                              {...webTooltip("Editar lançamento")}
                            >
                              <Text style={styles.btnEditarText}>✎ Editar</Text>
                            </Pressable>
                            <Pressable
                              style={styles.btnExcluir}
                              onPress={() => abrirExclusao(m)}
                              accessibilityLabel="Excluir lançamento"
                              {...webTooltip("Excluir lançamento")}
                            >
                              <Text style={styles.btnExcluirText}>
                                ✕ Excluir
                              </Text>
                            </Pressable>
                          </>
                        ) : itemPodeOperar && !envolvidoEstorno ? (
                          <Pressable
                            style={styles.btnEstorno}
                            onPress={() => setItemEstorno(m)}
                            accessibilityLabel="Estornar lançamento"
                            {...webTooltip(
                              ehTransf
                                ? "Estornar transferência nos dois bancos"
                                : "Estornar lançamento (gera lançamento negativo)",
                            )}
                          >
                            <Text style={styles.btnEstornoText}>
                              ↩ Estornar
                            </Text>
                          </Pressable>
                        ) : podeEditarGeral &&
                          !m.pode_operar &&
                          !envolvidoEstorno ? (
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
              })
            )}
          </View>
        </ScrollView>
      )}

      {/* Modal Novo Lançamento na Conta */}
      <Modal visible={modalNovo} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>
                Novo Lançamento — {extrato?.conta.nome}
              </Text>

              <Text style={styles.label}>Tipo</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { k: "RECEITA", l: "Entrada" },
                    { k: "DESPESA", l: "Saída" },
                    { k: "APLICACAO", l: "Aplicação" },
                  ] as const
                ).map((op) => (
                  <Pressable
                    key={op.k}
                    style={[styles.chip, tipo === op.k && styles.chipAtivo]}
                    onPress={() => setTipo(op.k)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        tipo === op.k && styles.chipTextAtivo,
                      ]}
                    >
                      {op.l}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Status</Text>
              <View style={styles.chipRow}>
                {(["PAGO", "AGENDADO", "PENDENTE"] as const).map((s) => (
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

              <Text style={styles.label}>Descrição</Text>
              <TextInput
                style={styles.input}
                value={descricao}
                onChangeText={setDescricao}
                placeholder="Ex: Rendimento, PIX..."
                placeholderTextColor="#9ca3af"
              />

              <Text style={styles.label}>Valor</Text>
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

              <Text style={styles.label}>Data</Text>
              <CampoDataBr
                value={dataTxt}
                onChangeText={setDataTxt}
                placeholder="dd/mm/aaaa (vazio = hoje)"
              />

              <Text style={styles.label}>Observação (opcional)</Text>
              <TextInput
                style={styles.input}
                value={obsTxt}
                onChangeText={setObsTxt}
                placeholder="Detalhes adicionais"
                placeholderTextColor="#9ca3af"
              />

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

      {/* Modal Editar Lançamento */}
      <Modal visible={!!itemEdicao} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>
                Editar Lançamento — {extrato?.conta.nome}
              </Text>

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
                </>
              ) : null}

              <Text style={styles.label}>Tipo</Text>
              <View style={styles.chipRow}>
                {(
                  [
                    { k: "RECEITA", l: "Entrada" },
                    { k: "DESPESA", l: "Saída" },
                    { k: "APLICACAO", l: "Aplicação" },
                  ] as const
                ).map((op) => (
                  <Pressable
                    key={op.k}
                    style={[styles.chip, edTipo === op.k && styles.chipAtivo]}
                    onPress={() => setEdTipo(op.k)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        edTipo === op.k && styles.chipTextAtivo,
                      ]}
                    >
                      {op.l}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Status (deste mês)</Text>
              <View style={styles.chipRow}>
                {(["PAGO", "AGENDADO", "PENDENTE"] as const).map((s) => (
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

              <Text style={styles.label}>Data</Text>
              <CampoDataBr
                value={edDataTxt}
                onChangeText={setEdDataTxt}
                placeholder="dd/mm/aaaa (vazio = data do cadastro)"
              />

              <Text style={styles.label}>Observação (opcional)</Text>
              <TextInput
                style={styles.input}
                value={edObsTxt}
                onChangeText={setEdObsTxt}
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

      {/* Modal Excluir Lançamento */}
      <Modal visible={!!itemExclusao} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Excluir Lançamento</Text>
            <Text style={styles.bold}>{itemExclusao?.descricao}</Text>
            <Text style={[styles.bold, styles.neg, { marginVertical: 6 }]}>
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

      {/* Modal Transferência */}
      <Modal visible={modalTransf} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>
                ⇄ Transferência entre Bancos
              </Text>

              <Text style={styles.label}>Origem (Saída)</Text>
              <View style={styles.chipRow}>
                {todasContas.map((c) => {
                  const ativo = trOrigemUuid === c.sync_uuid;
                  const bloqueado = !c.pode_operar;
                  return (
                    <Pressable
                      key={`o-${c.sync_uuid}`}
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

              <Text style={styles.label}>Destino (Entrada)</Text>
              <View style={styles.chipRow}>
                {todasContas.map((c) => (
                  <Pressable
                    key={`d-${c.sync_uuid}`}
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
                placeholder="Ex: PIX para cobrir fatura"
                placeholderTextColor="#9ca3af"
              />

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

      {/* Modal Alterar Status */}
      <Modal visible={!!itemStatus} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Alterar Status</Text>
            <Text style={styles.muted}>{itemStatus?.descricao}</Text>
            <View style={[styles.chipRow, { marginTop: 10 }]}>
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

      {/* Modal Confirmar Estorno */}
      <Modal visible={!!itemEstorno} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirmar Estorno</Text>
            <Text style={styles.bold}>{itemEstorno?.descricao}</Text>
            <Text style={[styles.bold, styles.neg, { marginVertical: 6 }]}>
              {itemEstorno ? brl(itemEstorno.valor) : ""}
            </Text>
            {itemEstorno?.eh_transferencia === 1 ? (
              <View style={styles.avisoTransfBox}>
                <Text style={styles.avisoTransfText}>
                  ⇄ Transferência entre bancos: o estorno será aplicado
                  automaticamente na origem e no destino.
                </Text>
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
                <Text style={styles.btnPrimText}>Estornar</Text>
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
  navCenter: { alignItems: "center" },
  navTitle: { fontSize: 15, fontWeight: "700", color: "#111827" },
  hojeLink: { fontSize: 12, color: "#0d6efd", marginTop: 2 },
  scrollContent: { padding: 12, paddingBottom: 28 },
  bannerBloqueio: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  bannerBloqueioText: {
    fontSize: 12,
    color: "#475569",
    fontWeight: "600",
  },
  bannerLeitura: {
    backgroundColor: "#cff4fc",
    borderWidth: 1,
    borderColor: "#9eeaf9",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  bannerLeituraText: {
    fontSize: 12,
    color: "#055160",
    fontWeight: "700",
  },
  resumoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  resumoBox: {
    width: "48.5%",
    backgroundColor: "#fff",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 10,
  },
  mutedSmall: { fontSize: 11, color: "#6b7280", marginBottom: 2 },
  resumoVal: { fontSize: 15, fontWeight: "800", color: "#111827" },
  smallBold: { fontSize: 11, fontWeight: "700", color: "#111827" },
  actionRow: { flexDirection: "row", gap: 8, marginBottom: 8 },
  btnAction: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: "center",
  },
  btnActionText: { color: "#fff", fontWeight: "700", fontSize: 13 },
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
    marginBottom: 10,
  },
  filtroEstornoLabel: { fontSize: 12, fontWeight: "600", color: "#4b5563" },
  card: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    overflow: "hidden",
  },
  cardHeader: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: "#e5e7eb",
  },
  cardHeaderWhite: { fontWeight: "700", fontSize: 13, color: "#fff" },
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
  badgeBloqueado: {
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeBloqueadoText: { fontSize: 10, fontWeight: "600", color: "#6b7280" },
  metaText: { fontSize: 11, color: "#6b7280", marginTop: 2 },
  metaEstorno: { color: "#9b4b52" },
  rowRight: { alignItems: "flex-end", maxWidth: "56%" },
  itemValor: { fontSize: 13, fontWeight: "700", marginBottom: 4 },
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
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    fontSize: 12,
    padding: 16,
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
    marginVertical: 6,
  },
  avisoTransfText: { fontSize: 12, color: "#055160" },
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
