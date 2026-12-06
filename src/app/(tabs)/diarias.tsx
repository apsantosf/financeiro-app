// src/app/(tabs)/diarias.tsx

import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CampoDataBr } from "../../components/CampoDataBr";
import { DespesaDiaria } from "../../database/db";
import {
  competenciaHoje,
  deslocarCompetencia,
  hojeIso,
  mesEstaFechado,
  tituloCompetencia,
} from "../../services/calendarioHelper";
import {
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
import { avisar, brl, confirmar } from "../../utils/ui";

export default function TelaDiarias() {
  const [comp, setComp] = useState(competenciaHoje());
  const [contaNome, setContaNome] = useState("Principal");
  const [lista, setLista] = useState<DespesaDiaria[]>([]);
  const [total, setTotal] = useState(0);

  const [editUuid, setEditUuid] = useState<string | null>(null);
  const [dataTxt, setDataTxt] = useState(isoParaBr(hojeIso()));
  const [descricao, setDescricao] = useState("");
  const [valorTxt, setValorTxt] = useState("");

  const fechado = mesEstaFechado(comp);

  const carregar = useCallback(async () => {
    const res = await getDadosMes(comp);
    setContaNome(res.contaPadrao?.nome ?? "Principal");
    setLista(res.diarias);
    setTotal(res.totais.gastos_diversos);
  }, [comp]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  function limparForm() {
    setEditUuid(null);
    setDataTxt(isoParaBr(hojeIso()));
    setDescricao("");
    setValorTxt("");
  }

  async function handleSalvar() {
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
    setEditUuid(item.sync_uuid);
    setDataTxt(isoParaBr(item.data_gasto));
    setDescricao(item.descricao);
    setValorTxt(numeroParaMoedaInput(item.valor, true));
  }

  function handleExcluir(item: DespesaDiaria) {
    confirmar(
      "Excluir gasto diário",
      `Deseja remover "${item.descricao}" (${brl(item.valor)})?`,
      async () => {
        await excluirDiaria(item.sync_uuid);
        if (editUuid === item.sync_uuid) limparForm();
        await carregar();
      },
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.navBar}>
        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, -1))}
        >
          <Text style={styles.navBtnText}>«</Text>
        </Pressable>
        <Text style={styles.navTitle}>
          {tituloCompetencia(comp)} ({contaNome})
        </Text>
        <Pressable
          style={styles.navBtn}
          onPress={() => setComp(deslocarCompetencia(comp, 1))}
        >
          <Text style={styles.navBtnText}>»</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Formulário de lançamento rápido */}
        {!fechado ? (
          <View style={styles.card}>
            <View
              style={[
                styles.cardHeader,
                { backgroundColor: editUuid ? "#0d6efd" : "#198754" },
              ]}
            >
              <Text style={styles.cardHeaderWhite}>
                {editUuid
                  ? `Editar Gasto Diário (${contaNome})`
                  : `Novo Gasto Diário (${contaNome})`}
              </Text>
            </View>
            <View style={styles.cardBody}>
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

        {/* Total do mês */}
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>
            Total de Gastos Diários ({tituloCompetencia(comp)})
          </Text>
          <Text style={styles.totalValor}>{brl(total)}</Text>
        </View>

        {/* Lista */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardHeaderText}>
              Lançamentos ({lista.length})
            </Text>
          </View>
          {lista.length === 0 ? (
            <Text style={styles.emptyText}>Nenhum gasto diário neste mês.</Text>
          ) : (
            lista.map((item) => (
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
                  {!fechado ? (
                    <View style={styles.itemActions}>
                      <Pressable onPress={() => iniciarEdicao(item)}>
                        <Text style={styles.linkEdit}>Editar</Text>
                      </Pressable>
                      <Pressable onPress={() => handleExcluir(item)}>
                        <Text style={styles.linkDel}>Excluir</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              </View>
            ))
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
  navTitle: { fontSize: 15, fontWeight: "700", color: "#111827" },
  scrollContent: { padding: 12, paddingBottom: 28 },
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
  emptyText: {
    textAlign: "center",
    color: "#6b7280",
    fontSize: 12,
    padding: 14,
  },
});
