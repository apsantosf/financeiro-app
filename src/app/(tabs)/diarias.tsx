// src/app/(tabs)/diarias.tsx

import { useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CampoDataBr } from "../../components/CampoDataBr";
import { DespesaDiaria, getUsuarioSyncPerfil } from "../../database/db";
import {
  competenciaHoje,
  dataLimiteFechamentoBr,
  deslocarCompetencia,
  hojeIso,
  mesEstaFechado,
  tituloCompetencia,
} from "../../services/calendarioHelper";
import {
  ContaComSaldo,
  editarDiaria,
  excluirDiaria,
  getDadosMes,
  salvarDiaria,
} from "../../services/financeiroService";
import {
  brParaIso,
  formatarMoedaEntrada,
  isoParaBr,
  numeroParaMoedaInput,
  parseMoedaInput,
} from "../../utils/mascaras";
import { webTooltip } from "../../utils/tooltip";
import { avisar, brl, confirmar } from "../../utils/ui";

export default function TelaDiarias() {
  const [comp, setComp] = useState(competenciaHoje());
  const [todasContas, setTodasContas] = useState<ContaComSaldo[]>([]);
  const [contaPadrao, setContaPadrao] = useState<ContaComSaldo | null>(null);
  const [perfilSync, setPerfilSync] = useState("");
  const [lista, setLista] = useState<DespesaDiaria[]>([]);

  // "" = Todos os Bancos
  const [filtroContaUuid, setFiltroContaUuid] = useState("");

  // Formulário
  const [editUuid, setEditUuid] = useState<string | null>(null);
  const [contaFormUuid, setContaFormUuid] = useState("");
  const [dataTxt, setDataTxt] = useState(isoParaBr(hojeIso()));
  const [descricao, setDescricao] = useState("");
  const [valorTxt, setValorTxt] = useState("");

  const fechado = mesEstaFechado(comp);
  const podeEscrever = perfilSync !== "VISUALIZADOR";
  const podeEditar = !fechado && podeEscrever;

  const carregar = useCallback(async () => {
    const [res, perfil] = await Promise.all([
      getDadosMes(comp),
      getUsuarioSyncPerfil(),
    ]);
    const contas = res.resumoBancos.todasContas;
    const padrao = res.contaPadrao;

    setTodasContas(contas);
    setContaPadrao(padrao);
    setPerfilSync(perfil);
    setLista(res.diarias);

    setContaFormUuid((atual) => {
      const atualValida = contas.find(
        (c) => c.sync_uuid === atual && c.pode_operar,
      );
      if (atualValida) return atualValida.sync_uuid;
      if (padrao?.pode_operar) return padrao.sync_uuid;
      return contas.find((c) => c.pode_operar)?.sync_uuid ?? "";
    });
  }, [comp]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  const contasOperaveis = useMemo(
    () => todasContas.filter((c) => c.pode_operar),
    [todasContas],
  );

  const mapaContas = useMemo(
    () => new Map(todasContas.map((c) => [c.sync_uuid, c])),
    [todasContas],
  );

  const contaPadraoGlobal = useMemo(
    () => todasContas.find((c) => c.eh_padrao === 1) ?? todasContas[0] ?? null,
    [todasContas],
  );

  const resolverContaItem = useCallback(
    (item: DespesaDiaria): ContaComSaldo | null => {
      if (item.conta_sync_uuid) {
        return mapaContas.get(item.conta_sync_uuid) ?? null;
      }
      return contaPadraoGlobal;
    },
    [mapaContas, contaPadraoGlobal],
  );

  const listaFiltrada = useMemo(() => {
    if (!filtroContaUuid) return lista;
    return lista.filter((item) => {
      const contaItem = resolverContaItem(item);
      return contaItem?.sync_uuid === filtroContaUuid;
    });
  }, [lista, filtroContaUuid, resolverContaItem]);

  const totalExibido = useMemo(
    () =>
      Math.round(
        listaFiltrada.reduce((acc, item) => acc + Number(item.valor || 0), 0) *
          100,
      ) / 100,
    [listaFiltrada],
  );

  const contaEditando = useMemo(() => {
    if (!editUuid) return null;
    const item = lista.find((d) => d.sync_uuid === editUuid);
    return item ? resolverContaItem(item) : null;
  }, [editUuid, lista, resolverContaItem]);

  const contaFiltroAtual = filtroContaUuid
    ? (mapaContas.get(filtroContaUuid) ?? null)
    : null;

  function limparForm() {
    setEditUuid(null);
    setDataTxt(isoParaBr(hojeIso()));
    setDescricao("");
    setValorTxt("");
  }

  function selecionarFiltroConta(uuid: string) {
    setFiltroContaUuid(uuid);
    if (!editUuid && uuid) {
      const alvo = mapaContas.get(uuid);
      if (alvo?.pode_operar) {
        setContaFormUuid(alvo.sync_uuid);
      }
    }
  }

  async function handleSalvar() {
    if (!podeEditar) return;

    const dataIso = brParaIso(dataTxt);
    if (!dataIso) {
      avisar("Data inválida", "Informe uma data válida no formato dd/mm/aaaa.");
      return;
    }
    const valor = parseMoedaInput(valorTxt, true);
    if (!descricao.trim() || valor === 0) {
      avisar(
        "Campos obrigatórios",
        "Informe a descrição e um valor diferente de zero.",
      );
      return;
    }

    try {
      let compDestino = comp;
      if (editUuid) {
        compDestino = await editarDiaria({
          sync_uuid: editUuid,
          data_gasto: dataIso,
          descricao,
          valor,
        });
      } else {
        compDestino = await salvarDiaria({
          data_gasto: dataIso,
          descricao,
          valor,
          conta_sync_uuid: contaFormUuid || contaPadrao?.sync_uuid || null,
        });
      }
      limparForm();
      if (compDestino !== comp) setComp(compDestino);
      else await carregar();
    } catch (e: any) {
      avisar("Erro", e?.message || "Não foi possível salvar.");
    }
  }

  function iniciarEdicao(item: DespesaDiaria) {
    const contaItem = resolverContaItem(item);
    if (!podeEditar || (contaItem && !contaItem.pode_operar)) return;
    setEditUuid(item.sync_uuid);
    setDataTxt(isoParaBr(item.data_gasto));
    setDescricao(item.descricao);
    setValorTxt(numeroParaMoedaInput(item.valor, true));
  }

  function handleExcluir(item: DespesaDiaria) {
    const contaItem = resolverContaItem(item);
    if (!podeEditar || (contaItem && !contaItem.pode_operar)) return;
    confirmar(
      "Excluir gasto diário",
      `Deseja remover "${item.descricao}" (${brl(item.valor)})?`,
      async () => {
        try {
          await excluirDiaria(item.sync_uuid);
          if (editUuid === item.sync_uuid) limparForm();
          await carregar();
        } catch (e: any) {
          avisar("Erro", e?.message || "Não foi possível excluir.");
        }
      },
    );
  }

  const nomePadrao = contaPadrao?.nome ?? "Principal";

  return (
    <View style={styles.screen}>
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

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Status de trava / somente leitura */}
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
        ) : null}

        {/* Formulário de lançamento rápido */}
        {podeEditar && contasOperaveis.length > 0 ? (
          <View style={styles.card}>
            <View
              style={[
                styles.cardHeader,
                { backgroundColor: editUuid ? "#0d6efd" : "#198754" },
              ]}
            >
              <Text style={styles.cardHeaderWhite}>
                {editUuid
                  ? `Editar Gasto Diário${contaEditando ? ` (${contaEditando.nome})` : ""}`
                  : "Novo Gasto Diário"}
              </Text>
            </View>
            <View style={styles.cardBody}>
              {!editUuid && todasContas.length > 0 ? (
                <>
                  <Text style={styles.label}>Banco / Conta</Text>
                  <View style={styles.chipRow}>
                    {todasContas.map((c) => {
                      const ativo = contaFormUuid === c.sync_uuid;
                      const bloqueado = !c.pode_operar;
                      return (
                        <Pressable
                          key={`form-conta-${c.sync_uuid}`}
                          disabled={bloqueado}
                          style={[
                            styles.chip,
                            ativo && styles.chipAzulAtivo,
                            bloqueado && styles.chipDesabilitado,
                          ]}
                          onPress={() => setContaFormUuid(c.sync_uuid)}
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
                </>
              ) : null}

              <Text style={styles.label}>Data</Text>
              <CampoDataBr value={dataTxt} onChangeText={setDataTxt} />

              <Text style={styles.label}>Valor (aceita "-" para estorno)</Text>
              <TextInput
                style={styles.input}
                value={valorTxt}
                onChangeText={(txt) =>
                  setValorTxt(formatarMoedaEntrada(txt, true))
                }
                keyboardType="numbers-and-punctuation"
                placeholder="R$ 0,00"
                placeholderTextColor="#9ca3af"
              />

              <Text style={styles.label}>Descrição</Text>
              <TextInput
                style={styles.input}
                value={descricao}
                onChangeText={setDescricao}
                placeholder="Ex: Padaria, Mercado, Combustível..."
                placeholderTextColor="#9ca3af"
              />

              <View style={styles.btnRow}>
                {editUuid ? (
                  <Pressable style={styles.btnSec} onPress={limparForm}>
                    <Text style={styles.btnSecText}>Cancelar</Text>
                  </Pressable>
                ) : null}
                <Pressable style={styles.btnPrim} onPress={handleSalvar}>
                  <Text style={styles.btnPrimText}>
                    {editUuid ? "Salvar Alteração" : "+ Lançar Gasto"}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        ) : null}

        {/* Filtro de visualização por banco */}
        {todasContas.length > 1 ? (
          <View style={styles.filtroCard}>
            <Text style={styles.filtroTitulo}>Filtrar lista por banco:</Text>
            <View style={styles.chipRow}>
              <Pressable
                style={[
                  styles.chip,
                  filtroContaUuid === "" && styles.chipAtivo,
                ]}
                onPress={() => selecionarFiltroConta("")}
              >
                <Text
                  style={[
                    styles.chipText,
                    filtroContaUuid === "" && styles.chipTextAtivo,
                  ]}
                >
                  Todos ({lista.length})
                </Text>
              </Pressable>
              {todasContas.map((c) => {
                const ativo = filtroContaUuid === c.sync_uuid;
                return (
                  <Pressable
                    key={`filtro-${c.sync_uuid}`}
                    style={[styles.chip, ativo && styles.chipAtivo]}
                    onPress={() => selecionarFiltroConta(c.sync_uuid)}
                  >
                    <Text
                      style={[styles.chipText, ativo && styles.chipTextAtivo]}
                    >
                      {!c.pode_operar ? "🔒 " : ""}
                      {c.nome}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Total do mês */}
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>
            Total Diários —{" "}
            {contaFiltroAtual ? contaFiltroAtual.nome : "Todos os Bancos"} (
            {tituloCompetencia(comp)})
          </Text>
          <Text style={styles.totalValor}>{brl(totalExibido)}</Text>
        </View>

        {/* Lista */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardHeaderText}>
              Lançamentos ({listaFiltrada.length})
            </Text>
          </View>
          {listaFiltrada.length === 0 ? (
            <Text style={styles.emptyText}>Nenhum gasto diário neste mês.</Text>
          ) : (
            listaFiltrada.map((item) => {
              const contaItem = resolverContaItem(item);
              const itemPodeOperar =
                podeEditar && (!contaItem || contaItem.pode_operar);
              const donoBloqueado = contaItem?.titular_nome || "outro usuário";

              return (
                <View
                  key={item.sync_uuid}
                  style={[
                    styles.itemRow,
                    item.valor < 0 && styles.itemRowEstorno,
                  ]}
                >
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={styles.itemDesc}>{item.descricao}</Text>
                    <Text style={styles.itemMeta}>
                      {isoParaBr(item.data_gasto)}
                      {contaItem ? ` • Banco: ${contaItem.nome}` : ""}
                      {contaItem?.titular_nome
                        ? ` (${contaItem.titular_nome})`
                        : ""}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text
                      style={[
                        styles.itemValor,
                        item.valor < 0 && styles.itemValorPos,
                      ]}
                    >
                      {brl(item.valor)}
                    </Text>
                    {itemPodeOperar ? (
                      <View style={styles.itemActions}>
                        <Pressable onPress={() => iniciarEdicao(item)}>
                          <Text style={styles.linkEdit}>Editar</Text>
                        </Pressable>
                        <Pressable onPress={() => handleExcluir(item)}>
                          <Text style={styles.linkDel}>Excluir</Text>
                        </Pressable>
                      </View>
                    ) : podeEditar && contaItem && !contaItem.pode_operar ? (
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
              );
            })
          )}
        </View>
      </ScrollView>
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
  badgeFechado: {
    backgroundColor: "#6c757d",
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 10,
  },
  badgeFechadoText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  badgeSomenteLeitura: {
    backgroundColor: "#cff4fc",
    borderWidth: 1,
    borderColor: "#9eeaf9",
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: "center",
    marginBottom: 10,
  },
  badgeSomenteLeituraText: {
    color: "#055160",
    fontSize: 13,
    fontWeight: "700",
  },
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
  cardHeaderText: { fontWeight: "700", fontSize: 13, color: "#1f2937" },
  cardHeaderWhite: { fontWeight: "700", fontSize: 13, color: "#fff" },
  cardBody: { padding: 12 },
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
  chipDesabilitado: {
    backgroundColor: "#f3f4f6",
    borderColor: "#e5e7eb",
    opacity: 0.65,
  },
  chipText: { fontSize: 12, color: "#374151", fontWeight: "600" },
  chipTextAtivo: { color: "#fff" },
  chipTextDesabilitado: { color: "#9ca3af" },
  filtroCard: {
    backgroundColor: "#fff",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 10,
    marginBottom: 12,
  },
  filtroTitulo: {
    fontSize: 11,
    fontWeight: "700",
    color: "#4b5563",
    marginBottom: 6,
  },
  btnRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 12,
  },
  btnPrim: {
    flex: 1,
    backgroundColor: "#198754",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnPrimText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  btnSec: {
    backgroundColor: "#e5e7eb",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  btnSecText: { color: "#374151", fontWeight: "600", fontSize: 13 },
  totalCard: {
    backgroundColor: "#1f2937",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  totalLabel: { color: "#d1d5db", fontSize: 12, fontWeight: "600", flex: 1 },
  totalValor: { color: "#fff", fontSize: 16, fontWeight: "700" },
  itemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderColor: "#f3f4f6",
    backgroundColor: "#fff",
  },
  itemRowEstorno: {
    backgroundColor: "#eefaf1",
  },
  itemDesc: { fontSize: 13, fontWeight: "600", color: "#111827" },
  itemMeta: { fontSize: 11, color: "#6b7280", marginTop: 2 },
  itemValor: { fontSize: 13, fontWeight: "700", color: "#dc3545" },
  itemValorPos: { color: "#198754" },
  itemActions: { flexDirection: "row", gap: 12, marginTop: 4 },
  linkEdit: { fontSize: 12, color: "#0d6efd", fontWeight: "600" },
  linkDel: { fontSize: 12, color: "#dc3545", fontWeight: "600" },
  badgeBloqueado: {
    marginTop: 4,
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  badgeBloqueadoText: { fontSize: 10, fontWeight: "600", color: "#6b7280" },
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    fontSize: 12,
    padding: 14,
  },
});
